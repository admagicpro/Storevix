import { mapCourierStatus } from "./status-mapper";

const SHIPROCKET_BASE_URL = "https://apiv2.shiprocket.in/v1/external";

interface ShiprocketAuthResponse {
  token: string;
  created_at: string;
  expires_at?: string;
}

interface ShiprocketTrackingResponse {
  tracking_data: {
    track_status: number;
    shipment_status: number;
    shipment_track: Array<{
      id: number;
      awb_code: string;
      courier_company_id: number;
      shipment_id: number;
      order_id: number;
      pickup_date: string;
      delivered_date: string;
      weight: string;
      packages: number;
      current_status: string;
      delivered_to: string;
      destination: string;
      consignee_name: string;
      origin: string;
      courier_agent_details: string;
      edd: string;
    }>;
    shipment_track_activities: Array<{
      date: string;
      status: string;
      activity: string;
      location: string;
    }>;
  };
}

export async function authenticateShiprocket(
  email: string,
  password: string
): Promise<{ success: boolean; token?: string; expiresAt?: Date; error?: string }> {
  try {
    const response = await fetch(`${SHIPROCKET_BASE_URL}/auth/login`, {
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

    const data: ShiprocketAuthResponse = await response.json();
    
    // Token is valid for 10 days (240 hours)
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 240);

    return {
      success: true,
      token: data.token,
      expiresAt,
    };
  } catch (error: any) {
    console.error("[shiprocket] Auth error:", error);
    return {
      success: false,
      error: error.message || "Failed to connect to Shiprocket",
    };
  }
}

export async function getTrackingByAwb(
  token: string,
  awbCode: string
): Promise<{ success: boolean; status?: string; data?: any; error?: string }> {
  try {
    const response = await fetch(
      `${SHIPROCKET_BASE_URL}/courier/track/awb/${awbCode}`,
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

    const data: ShiprocketTrackingResponse = await response.json();
    
    if (!data.tracking_data?.shipment_track?.[0]) {
      return { success: false, error: "No tracking data found" };
    }

    const shipment = data.tracking_data.shipment_track[0];
    const currentStatus = shipment.current_status;

    // Map Shiprocket status to our internal status
    const mappedStatus = mapCourierStatus(currentStatus, "shiprocket");

    return {
      success: true,
      status: mappedStatus,
      data: {
        awb: shipment.awb_code,
        currentStatus: currentStatus,
        mappedStatus: mappedStatus,
        deliveredDate: shipment.delivered_date,
        destination: shipment.destination,
        edd: shipment.edd,
        activities: data.tracking_data.shipment_track_activities,
      },
    };
  } catch (error: any) {
    console.error("[shiprocket] Tracking error:", error);
    return {
      success: false,
      error: error.message || "Failed to get tracking",
    };
  }
}

export async function getTrackingByOrderId(
  token: string,
  orderId: string
): Promise<{ success: boolean; status?: string; awb?: string; data?: any; error?: string }> {
  try {
    const response = await fetch(
      `${SHIPROCKET_BASE_URL}/courier/track?order_id=${orderId}`,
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

    const data = await response.json();
    
    if (!data[0]?.tracking_data?.shipment_track?.[0]) {
      return { success: false, error: "No tracking data found" };
    }

    const shipment = data[0].tracking_data.shipment_track[0];
    const currentStatus = shipment.current_status;
    const mappedStatus = mapCourierStatus(currentStatus, "shiprocket");

    return {
      success: true,
      status: mappedStatus,
      awb: shipment.awb_code,
      data: {
        awb: shipment.awb_code,
        currentStatus: currentStatus,
        mappedStatus: mappedStatus,
        deliveredDate: shipment.delivered_date,
        activities: data[0].tracking_data.shipment_track_activities,
      },
    };
  } catch (error: any) {
    console.error("[shiprocket] Order tracking error:", error);
    return {
      success: false,
      error: error.message || "Failed to get tracking",
    };
  }
}

function mapShiprocketStatus(shiprocketStatus: string): string {
  const status = shiprocketStatus?.toLowerCase() || "";
  
  // IMPORTANT: Check RTO FIRST before Delivered
  // "RTO Delivered" should map to RTO, not Delivered
  if (
    status.includes("rto") ||
    status.includes("return") ||
    status.includes("undelivered") ||
    status === "ndr" ||
    status.includes("failed") ||
    status.includes("cancelled") ||
    status.includes("lost")
  ) {
    return "RTO";
  }
  
  // Delivered statuses (check after RTO to avoid "RTO Delivered" matching here)
  if (
    status.includes("delivered") ||
    status === "dlvd" ||
    status === "pod"
  ) {
    return "Delivered";
  }
  
  // In Transit statuses
  if (
    status.includes("transit") ||
    status.includes("pickup") ||
    status.includes("shipped") ||
    status.includes("out for delivery") ||
    status.includes("ofd") ||
    status.includes("dispatched") ||
    status.includes("pending")
  ) {
    return "In Transit";
  }
  
  // NDR (Non-Delivery Report) - attempted but not delivered yet (still has chance)
  if (
    status.includes("attempt") ||
    status.includes("hold") ||
    status.includes("exception")
  ) {
    return "In Transit";
  }

  // Default to In Transit for unknown statuses
  console.log(`[shiprocket] Unknown status: "${shiprocketStatus}", defaulting to In Transit`);
  return "In Transit";
}

export async function syncOrdersWithShiprocket(
  token: string,
  orders: Array<{ id: number; trackingNumber: string | null; orderNumber: string }>
): Promise<{
  synced: number;
  failed: number;
  updates: Array<{ orderId: number; status: string; awb?: string }>;
  errors: string[];
}> {
  const updates: Array<{ orderId: number; status: string; awb?: string }> = [];
  const errors: string[] = [];
  let synced = 0;
  let failed = 0;

  for (const order of orders) {
    try {
      let result;

      // Try by AWB first if available
      if (order.trackingNumber) {
        result = await getTrackingByAwb(token, order.trackingNumber);
      } else {
        // Try by order number
        result = await getTrackingByOrderId(token, order.orderNumber);
      }

      if (result.success && result.status) {
        updates.push({
          orderId: order.id,
          status: result.status,
          awb: result.data?.awb,
        });
        synced++;
      } else {
        failed++;
        if (result.error) {
          errors.push(`Order ${order.orderNumber}: ${result.error}`);
        }
      }

      // Rate limiting - Shiprocket has rate limits
      await new Promise((resolve) => setTimeout(resolve, 200));
    } catch (error: any) {
      failed++;
      errors.push(`Order ${order.orderNumber}: ${error.message}`);
    }
  }

  return { synced, failed, updates, errors };
}
