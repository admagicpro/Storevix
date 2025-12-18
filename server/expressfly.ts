import { mapCourierStatus } from "./status-mapper";

const EXPRESSFLY_BASE_URL = "https://cp.expressfly.in/2.1";

interface ExpressflyAuthResponse {
  message: string;
  response: number;
  success: boolean;
  data: {
    token: string;
  };
}

interface ExpressflyTrackingResponse {
  message: string;
  response: number;
  success: boolean;
  data: {
    awb_number: string;
    order_no: string;
    status_name: string;
    delivery_date?: string;
    tracking_detail?: Array<{
      ef_status_name: string;
      scan_date_time: string;
      scan: string;
      location: string;
      remark: string | null;
    }>;
  };
}

export async function authenticateExpressfly(
  email: string,
  password: string
): Promise<{ success: boolean; token?: string; expiresAt?: Date; error?: string }> {
  try {
    const response = await fetch(`${EXPRESSFLY_BASE_URL}/api-login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        error: errorData.message || `Authentication failed: ${response.status}`,
      };
    }

    const data: ExpressflyAuthResponse = await response.json();
    
    if (!data.success || !data.data?.token) {
      return {
        success: false,
        error: data.message || "Authentication failed",
      };
    }
    
    // JWT tokens typically last 24 hours, set expiry to 23 hours for safety
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 23);

    return {
      success: true,
      token: data.data.token,
      expiresAt,
    };
  } catch (error: any) {
    console.error("[expressfly] Auth error:", error);
    return {
      success: false,
      error: error.message || "Failed to connect to ExpressFly",
    };
  }
}

export async function getTrackingByAwb(
  token: string,
  awbCode: string
): Promise<{ success: boolean; status?: string; data?: any; error?: string }> {
  try {
    const response = await fetch(
      `${EXPRESSFLY_BASE_URL}/api-tracking-details/${awbCode}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!response.ok) {
      if (response.status === 401) {
        return { success: false, error: "Token expired" };
      }
      return { success: false, error: `Tracking failed: ${response.status}` };
    }

    const data: ExpressflyTrackingResponse = await response.json();
    
    if (!data.success || !data.data) {
      return { success: false, error: data.message || "No tracking data found" };
    }

    const trackingData = data.data;
    const currentStatus = trackingData.status_name;

    // Log raw status for debugging
    console.log(`[expressfly] AWB ${awbCode}: raw_status="${currentStatus}"`);

    // Use centralized status mapper
    const mappedStatus = mapCourierStatus(currentStatus, "expressfly");

    return {
      success: true,
      status: mappedStatus,
      data: {
        awb: trackingData.awb_number,
        orderId: trackingData.order_no,
        currentStatus: currentStatus,
        mappedStatus: mappedStatus,
        deliveredDate: trackingData.delivery_date,
        trackingHistory: trackingData.tracking_detail,
      },
    };
  } catch (error: any) {
    console.error("[expressfly] Tracking error:", error);
    return {
      success: false,
      error: error.message || "Failed to get tracking",
    };
  }
}

function mapExpressflyStatus(expressflyStatus: string): string {
  const status = expressflyStatus?.toLowerCase() || "";
  
  // IMPORTANT: Check RTO FIRST before Delivered
  // "RTO Delivered" should map to RTO, not Delivered
  if (
    status.includes("rto") ||
    status.includes("return") ||
    status.includes("undelivered") ||
    status.includes("failed") ||
    status.includes("cancelled") ||
    status.includes("lost") ||
    status.includes("rejected")
  ) {
    return "RTO";
  }
  
  // Delivered statuses (check after RTO to avoid "RTO Delivered" matching here)
  if (
    status.includes("delivered") ||
    status === "dlvd" ||
    status === "pod" ||
    status.includes("shipment delivered")
  ) {
    return "Delivered";
  }
  
  // Cancelled statuses
  if (
    status.includes("cancel") ||
    status === "cn"
  ) {
    return "Cancelled";
  }
  
  // In Transit statuses
  if (
    status.includes("transit") ||
    status.includes("pickup") ||
    status.includes("shipped") ||
    status.includes("out for delivery") ||
    status.includes("ofd") ||
    status.includes("dispatched") ||
    status.includes("pending") ||
    status.includes("created") ||
    status.includes("manifested") ||
    status.includes("in hub") ||
    status.includes("booked")
  ) {
    return "In Transit";
  }
  
  // NDR (Non-Delivery Report) - still has chance to deliver but needs attention
  if (status.includes("ndr") || status.includes("attempted")) {
    return "NDR";
  }
  
  // Default to In Transit for unknown statuses
  console.log(`[expressfly] Unknown status: "${expressflyStatus}", defaulting to In Transit`);
  return "In Transit";
}

// Fetch all shipments from Express Fly API
export async function fetchAllShipments(
  token: string,
  fromDate?: string,
  toDate?: string
): Promise<{ success: boolean; shipments?: any[]; error?: string }> {
  try {
    // Try common endpoints for shipment listing
    const endpoints = [
      '/api-shipments',
      '/api-orders',
      '/api-shipment-list',
      '/api-all-orders',
      '/api-order-list',
    ];
    
    for (const endpoint of endpoints) {
      try {
        const url = new URL(`${EXPRESSFLY_BASE_URL}${endpoint}`);
        if (fromDate) url.searchParams.set('from_date', fromDate);
        if (toDate) url.searchParams.set('to_date', toDate);
        url.searchParams.set('limit', '5000');
        
        console.log(`[expressfly] Trying endpoint: ${url.toString()}`);
        
        const response = await fetch(url.toString(), {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        });
        
        if (response.ok) {
          const data = await response.json();
          console.log(`[expressfly] ${endpoint} response:`, JSON.stringify(data).substring(0, 500));
          
          if (data.success && data.data) {
            // Handle different response formats
            const shipments = Array.isArray(data.data) ? data.data : 
                              data.data.shipments || data.data.orders || [];
            
            if (shipments.length > 0) {
              console.log(`[expressfly] Found ${shipments.length} shipments from ${endpoint}`);
              return { success: true, shipments };
            }
          }
        }
      } catch (e) {
        // Try next endpoint
        continue;
      }
    }
    
    // If no listing endpoint works, try POST endpoints
    const postEndpoints = ['/api-shipments', '/api-order-search', '/api-fetch-orders'];
    for (const endpoint of postEndpoints) {
      try {
        const response = await fetch(`${EXPRESSFLY_BASE_URL}${endpoint}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            from_date: fromDate || new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            to_date: toDate || new Date().toISOString().split('T')[0],
            limit: 5000,
          }),
        });
        
        if (response.ok) {
          const data = await response.json();
          console.log(`[expressfly] POST ${endpoint} response:`, JSON.stringify(data).substring(0, 500));
          
          if (data.success && data.data) {
            const shipments = Array.isArray(data.data) ? data.data : 
                              data.data.shipments || data.data.orders || [];
            
            if (shipments.length > 0) {
              console.log(`[expressfly] Found ${shipments.length} shipments from POST ${endpoint}`);
              return { success: true, shipments };
            }
          }
        }
      } catch (e) {
        continue;
      }
    }
    
    return { 
      success: false, 
      error: "No shipment listing endpoint found. ExpressFly API may not support bulk shipment listing." 
    };
  } catch (error: any) {
    console.error("[expressfly] Fetch shipments error:", error);
    return {
      success: false,
      error: error.message || "Failed to fetch shipments",
    };
  }
}

// Match ExpressFly shipments to orders and sync tracking numbers
export async function discoverAndSyncAWBs(
  token: string,
  orders: Array<{ id: number; orderNumber: string | null; trackingNumber: string | null }>
): Promise<{
  discovered: number;
  synced: number;
  failed: number;
  updates: Array<{ orderId: number; awb: string; status: string; orderNumber: string }>;
  errors: string[];
}> {
  const results = {
    discovered: 0,
    synced: 0,
    failed: 0,
    updates: [] as Array<{ orderId: number; awb: string; status: string; orderNumber: string }>,
    errors: [] as string[],
  };
  
  // First, try to fetch all shipments from ExpressFly
  console.log(`[expressfly] Starting AWB discovery for ${orders.length} orders...`);
  const shipmentsResult = await fetchAllShipments(token);
  
  if (shipmentsResult.success && shipmentsResult.shipments && shipmentsResult.shipments.length > 0) {
    console.log(`[expressfly] Got ${shipmentsResult.shipments.length} shipments to match`);
    
    // Build a map of order numbers to shipments
    const shipmentMap = new Map<string, any>();
    for (const shipment of shipmentsResult.shipments) {
      // Try different field names for order ID
      const orderId = shipment.order_id || shipment.orderId || shipment.reference_id || 
                     shipment.reference || shipment.client_order_id || shipment.external_order_id;
      const awb = shipment.awb_number || shipment.awb || shipment.tracking_number || shipment.waybill;
      
      if (orderId && awb) {
        // Normalize order ID - remove #, SH prefix, etc.
        const normalizedOrderId = orderId.toString()
          .replace(/^#/, '')
          .replace(/^SH/i, '')
          .replace(/^Shopify#/i, '')
          .trim();
        
        shipmentMap.set(normalizedOrderId, { awb, shipment });
        // Also store with original format
        shipmentMap.set(orderId.toString(), { awb, shipment });
      }
    }
    
    console.log(`[expressfly] Built shipment map with ${shipmentMap.size} entries`);
    
    // Match orders to shipments
    for (const order of orders) {
      if (!order.orderNumber) continue;
      
      // Normalize our order number too
      const normalizedOrderNumber = order.orderNumber
        .replace(/^#/, '')
        .replace(/^SH/i, '')
        .replace(/^Shopify#/i, '')
        .trim();
      
      // Try to find matching shipment
      const match = shipmentMap.get(normalizedOrderNumber) || 
                    shipmentMap.get(order.orderNumber) ||
                    shipmentMap.get(`#${normalizedOrderNumber}`) ||
                    shipmentMap.get(`SH${normalizedOrderNumber}`);
      
      if (match) {
        // Found a match! Get tracking status
        const trackingResult = await getTrackingByAwb(token, match.awb);
        
        if (trackingResult.success && trackingResult.status) {
          results.discovered++;
          results.synced++;
          results.updates.push({
            orderId: order.id,
            awb: match.awb,
            status: trackingResult.status,
            orderNumber: order.orderNumber,
          });
        } else {
          // AWB found but tracking failed
          results.discovered++;
          results.failed++;
          results.errors.push(`Order ${order.orderNumber}: AWB ${match.awb} found but tracking failed`);
        }
      }
    }
  } else {
    // Fallback: If no bulk listing, try individual order lookup if available
    console.log(`[expressfly] No bulk listing available, falling back to order-by-order sync`);
    results.errors.push("ExpressFly API doesn't support bulk shipment listing. AWBs must be imported via CSV.");
  }
  
  console.log(`[expressfly] AWB discovery complete: ${results.discovered} discovered, ${results.synced} synced`);
  return results;
}

export async function syncOrdersWithExpressfly(
  token: string,
  orders: Array<{ id: number; trackingNumber: string | null; orderNumber: string | null }>
): Promise<{
  synced: number;
  failed: number;
  discovered: number;
  updates: Array<{ orderId: number; status: string; awb?: string }>;
  errors: string[];
}> {
  const results = {
    synced: 0,
    failed: 0,
    discovered: 0,
    updates: [] as Array<{ orderId: number; status: string; awb?: string }>,
    errors: [] as string[],
  };

  console.log(`[expressfly] Syncing ${orders.length} orders using order ID directly...`);
  
  // ExpressFly API accepts Shopify order ID directly in the tracking endpoint
  // No need for AWB discovery - just call /api-tracking-details/{orderNumber}
  for (const order of orders) {
    // Use order number if available, otherwise use tracking number
    const lookupId = order.orderNumber || order.trackingNumber;
    if (!lookupId) continue;
    
    // Remove # prefix from Shopify order numbers (e.g., #SH3605 → SH3605)
    const cleanOrderId = lookupId.replace(/^#/, '').trim();
    
    try {
      const trackingResult = await getTrackingByAwb(token, cleanOrderId);
      
      if (trackingResult.success && trackingResult.status) {
        results.synced++;
        // If we got an AWB back and the order didn't have one, count as discovered
        if (!order.trackingNumber && trackingResult.data?.awb) {
          results.discovered++;
        }
        results.updates.push({
          orderId: order.id,
          status: trackingResult.status,
          awb: trackingResult.data?.awb,
        });
      } else {
        results.failed++;
        if (trackingResult.error && !trackingResult.error.includes("No tracking data found")) {
          results.errors.push(`Order ${order.orderNumber}: ${trackingResult.error}`);
        }
      }
    } catch (error: any) {
      results.failed++;
      results.errors.push(`Order ${order.orderNumber}: ${error.message}`);
    }
  }

  console.log(`[expressfly] Sync complete: ${results.synced} synced, ${results.discovered} AWBs discovered, ${results.failed} failed`);
  return results;
}
