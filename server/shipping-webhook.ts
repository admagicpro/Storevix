import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { webhookConfigs, webhookLogs, orders } from "@shared/schema";
import { eq, or, and, desc } from "drizzle-orm";
import crypto from "crypto";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql);

export interface WebhookConfig {
  id: number;
  storeId: number;
  secretKey: string;
  isEnabled: boolean;
  fieldMappings: {
    orderNumber?: string;
    awb?: string;
    status?: string;
  } | null;
  statusMappings: Record<string, string> | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookLog {
  id: number;
  storeId: number;
  source: string | null;
  requestBody: any;
  orderNumber: string | null;
  awb: string | null;
  statusReceived: string | null;
  statusMapped: string | null;
  success: boolean;
  errorMessage: string | null;
  createdAt: Date;
}

const STATUS_MAPPINGS: Record<string, string> = {
  "delivered": "Delivered",
  "dlvd": "Delivered",
  "del": "Delivered",
  "delivery done": "Delivered",
  "shipment delivered": "Delivered",
  "delivered to consignee": "Delivered",
  "delivery successful": "Delivered",
  "completed": "Delivered",
  "rto": "RTO",
  "rto delivered": "RTO",
  "returned": "RTO",
  "return to origin": "RTO",
  "rto-delivered": "RTO",
  "rto initiated": "RTO",
  "returned to shipper": "RTO",
  "rto intransit": "RTO",
  "rto in transit": "RTO",
  "failed delivery": "RTO",
  "undelivered": "RTO",
  "delivery failed": "RTO",
  "in transit": "In Transit",
  "intransit": "In Transit",
  "in-transit": "In Transit",
  "out for delivery": "In Transit",
  "ofd": "In Transit",
  "dispatched": "In Transit",
  "shipped": "In Transit",
  "picked up": "In Transit",
  "pickup done": "In Transit",
  "in_transit": "In Transit",
  "shipment in transit": "In Transit",
  "manifested": "In Transit",
  "manifest": "In Transit",
  "ndr": "NDR",
  "not delivered": "NDR",
  "attempted delivery": "NDR",
  "delivery attempt failed": "NDR",
  "consignee not available": "NDR",
  "address issue": "NDR",
  "wrong address": "NDR",
  "contact customer": "NDR",
  "cancelled": "Cancelled",
  "canceled": "Cancelled",
  "order cancelled": "Cancelled",
  "shipment cancelled": "Cancelled",
  "created": "Created",
  "order placed": "Created",
  "pending": "Created",
  "processing": "Created",
  "booked": "Created",
};

export function normalizeStatus(rawStatus: string, customMappings?: Record<string, string>): string {
  const normalized = rawStatus.toLowerCase().trim();
  if (customMappings && customMappings[normalized]) {
    return customMappings[normalized];
  }
  if (customMappings && customMappings[rawStatus]) {
    return customMappings[rawStatus];
  }
  if (STATUS_MAPPINGS[normalized]) {
    return STATUS_MAPPINGS[normalized];
  }
  for (const [pattern, status] of Object.entries(STATUS_MAPPINGS)) {
    if (normalized.includes(pattern)) {
      return status;
    }
  }
  console.log(`[shipping-webhook] Unknown status: "${rawStatus}", keeping as-is`);
  return rawStatus;
}

export function generateSecretKey(): string {
  return crypto.randomBytes(24).toString("hex");
}

export function extractFieldValue(obj: any, fieldPath: string): string | null {
  if (!fieldPath) return null;
  const parts = fieldPath.split(".");
  let value = obj;
  for (const part of parts) {
    if (value === null || value === undefined) return null;
    value = value[part];
  }
  return value ? String(value) : null;
}

export function autoDetectFields(payload: any): { orderNumber?: string; awb?: string; status?: string } {
  const orderFields = ["order_number", "order_id", "orderId", "orderNumber", "order_no", "reference_number", "ref_no", "reference"];
  const awbFields = ["awb", "awb_number", "tracking_number", "trackingNumber", "waybill", "shipment_id", "tracking_id", "courier_awb"];
  const statusFields = ["status", "delivery_status", "shipment_status", "current_status", "tracking_status", "order_status"];
  const findField = (fields: string[], obj: any): string | undefined => {
    for (const field of fields) {
      if (obj[field] !== undefined && obj[field] !== null && obj[field] !== "") {
        return field;
      }
      const lowerField = field.toLowerCase();
      for (const key of Object.keys(obj)) {
        if (key.toLowerCase() === lowerField) {
          return key;
        }
      }
    }
    return undefined;
  };
  return {
    orderNumber: findField(orderFields, payload),
    awb: findField(awbFields, payload),
    status: findField(statusFields, payload),
  };
}

export async function getWebhookConfig(storeId: number): Promise<WebhookConfig | null> {
  const [config] = await db.select().from(webhookConfigs).where(eq(webhookConfigs.storeId, storeId)).limit(1);
  return config as WebhookConfig | null;
}

export async function createOrUpdateWebhookConfig(storeId: number, updates?: Partial<WebhookConfig>): Promise<WebhookConfig> {
  const existing = await getWebhookConfig(storeId);
  if (existing) {
    const [updated] = await db.update(webhookConfigs)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(webhookConfigs.storeId, storeId))
      .returning();
    return updated as WebhookConfig;
  }
  const [created] = await db.insert(webhookConfigs).values({
    storeId,
    secretKey: generateSecretKey(),
    isEnabled: true,
    ...updates,
  }).returning();
  return created as WebhookConfig;
}

export async function regenerateSecretKey(storeId: number): Promise<string> {
  const newKey = generateSecretKey();
  await db.update(webhookConfigs)
    .set({ secretKey: newKey, updatedAt: new Date() })
    .where(eq(webhookConfigs.storeId, storeId));
  return newKey;
}

export async function logWebhookRequest(
  storeId: number,
  data: {
    source?: string;
    requestBody: any;
    orderNumber?: string;
    awb?: string;
    statusReceived?: string;
    statusMapped?: string;
    success: boolean;
    errorMessage?: string;
  }
): Promise<void> {
  await db.insert(webhookLogs).values({
    storeId,
    source: data.source || null,
    requestBody: data.requestBody,
    orderNumber: data.orderNumber || null,
    awb: data.awb || null,
    statusReceived: data.statusReceived || null,
    statusMapped: data.statusMapped || null,
    success: data.success,
    errorMessage: data.errorMessage || null,
  });
}

export async function getWebhookLogs(storeId: number, limit: number = 50): Promise<WebhookLog[]> {
  const logs = await db.select()
    .from(webhookLogs)
    .where(eq(webhookLogs.storeId, storeId))
    .orderBy(desc(webhookLogs.createdAt))
    .limit(limit);
  return logs as WebhookLog[];
}

export async function findOrderByAwbOrNumber(
  storeId: number,
  awb?: string | null,
  orderNumber?: string | null
): Promise<any | null> {
  if (!awb && !orderNumber) return null;
  const conditions = [];
  if (awb) {
    conditions.push(eq(orders.trackingNumber, awb));
  }
  if (orderNumber) {
    conditions.push(eq(orders.orderNumber, orderNumber));
    conditions.push(eq(orders.orderId, orderNumber));
  }
  if (conditions.length === 0) return null;
  const [order] = await db.select()
    .from(orders)
    .where(and(eq(orders.storeId, storeId), or(...conditions)))
    .limit(1);
  return order || null;
}

export async function processWebhookPayload(
  storeId: number,
  config: WebhookConfig,
  payload: any,
  source?: string
): Promise<{ success: boolean; message: string; orderUpdated?: string }> {
  try {
    const detectedFields = autoDetectFields(payload);
    const fieldMappings = config.fieldMappings || {};
    const orderNumberField = fieldMappings.orderNumber || detectedFields.orderNumber;
    const awbField = fieldMappings.awb || detectedFields.awb;
    const statusField = fieldMappings.status || detectedFields.status;
    if (!statusField) {
      const error = "Could not detect status field in payload";
      await logWebhookRequest(storeId, {
        source,
        requestBody: payload,
        success: false,
        errorMessage: error,
      });
      return { success: false, message: error };
    }
    const rawStatus = extractFieldValue(payload, statusField);
    if (!rawStatus) {
      const error = `Status field "${statusField}" is empty or missing`;
      await logWebhookRequest(storeId, {
        source,
        requestBody: payload,
        statusReceived: rawStatus || undefined,
        success: false,
        errorMessage: error,
      });
      return { success: false, message: error };
    }
    const orderNumber = orderNumberField ? extractFieldValue(payload, orderNumberField) : null;
    const awb = awbField ? extractFieldValue(payload, awbField) : null;
    if (!orderNumber && !awb) {
      const error = "Neither order_number nor AWB found in payload";
      await logWebhookRequest(storeId, {
        source,
        requestBody: payload,
        statusReceived: rawStatus,
        success: false,
        errorMessage: error,
      });
      return { success: false, message: error };
    }
    const order = await findOrderByAwbOrNumber(storeId, awb, orderNumber);
    if (!order) {
      const identifier = orderNumber || awb;
      const error = `Order not found: ${identifier}`;
      await logWebhookRequest(storeId, {
        source,
        requestBody: payload,
        orderNumber: orderNumber || undefined,
        awb: awb || undefined,
        statusReceived: rawStatus,
        success: false,
        errorMessage: error,
      });
      return { success: false, message: error };
    }
    const normalizedStatus = normalizeStatus(rawStatus, config.statusMappings || undefined);
    
    // Check priority - webhook can override shopify but not CSV or other shipping integrations
    const existingSource = (order as any).statusSource || (order as any).statusFromCsv || "shopify";
    const webhookPriority = 80; // Same as shipping integrations
    const existingPriority = existingSource === "csv_import" || existingSource === "true" ? 100 : 
                             ["shiprocket", "delhivery", "expressfly", "ithinklogistics", "webhook"].includes(existingSource) ? 80 : 10;
    
    if (webhookPriority >= existingPriority) {
      await db.update(orders)
        .set({
          status: normalizedStatus,
          statusFromCsv: "webhook",
          statusSource: "webhook",
          statusUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));
    }
    await logWebhookRequest(storeId, {
      source,
      requestBody: payload,
      orderNumber: order.orderNumber,
      awb: order.trackingNumber || awb || undefined,
      statusReceived: rawStatus,
      statusMapped: normalizedStatus,
      success: true,
    });
    return {
      success: true,
      message: `Updated order ${order.orderNumber} to ${normalizedStatus}`,
      orderUpdated: order.orderNumber,
    };
  } catch (error: any) {
    const errorMessage = error.message || "Unknown error";
    await logWebhookRequest(storeId, {
      source,
      requestBody: payload,
      success: false,
      errorMessage,
    });
    return { success: false, message: errorMessage };
  }
}

export async function processBatchWebhook(
  storeId: number,
  config: WebhookConfig,
  payloads: any[],
  source?: string
): Promise<{ success: number; failed: number; errors: string[] }> {
  let success = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const payload of payloads) {
    const result = await processWebhookPayload(storeId, config, payload, source);
    if (result.success) {
      success++;
    } else {
      failed++;
      errors.push(result.message);
    }
  }
  return { success, failed, errors };
}
