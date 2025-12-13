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
    order_id: string;
    current_status: string;
    current_status_code: string;
    delivered_date?: string;
    tracking_history?: Array<{
      date: string;
      status: string;
      location: string;
      remark: string;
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
    const currentStatus = trackingData.current_status;

    // Map ExpressFly status to our internal status
    const mappedStatus = mapExpressflyStatus(currentStatus);

    return {
      success: true,
      status: mappedStatus,
      data: {
        awb: trackingData.awb_number,
        orderId: trackingData.order_id,
        currentStatus: currentStatus,
        mappedStatus: mappedStatus,
        deliveredDate: trackingData.delivered_date,
        trackingHistory: trackingData.tracking_history,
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
  
  // Delivered statuses
  if (
    status.includes("delivered") ||
    status === "dlvd" ||
    status === "pod" ||
    status.includes("shipment delivered")
  ) {
    return "Delivered";
  }
  
  // RTO statuses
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
  
  // NDR (Non-Delivery Report) - treat as In Transit (still has chance)
  if (status.includes("ndr") || status.includes("attempted")) {
    return "In Transit";
  }
  
  // Default to In Transit for unknown statuses
  return "In Transit";
}

export async function syncOrdersWithExpressfly(
  token: string,
  orders: Array<{ id: number; trackingNumber: string | null; orderNumber: string | null }>
): Promise<{
  synced: number;
  failed: number;
  updates: Array<{ orderId: number; status: string; awb?: string }>;
  errors: string[];
}> {
  const results = {
    synced: 0,
    failed: 0,
    updates: [] as Array<{ orderId: number; status: string; awb?: string }>,
    errors: [] as string[],
  };

  for (const order of orders) {
    // Try tracking by AWB first
    if (order.trackingNumber) {
      const trackingResult = await getTrackingByAwb(token, order.trackingNumber);
      
      if (trackingResult.success && trackingResult.status) {
        results.synced++;
        results.updates.push({
          orderId: order.id,
          status: trackingResult.status,
          awb: trackingResult.data?.awb,
        });
        continue;
      }
    }
    
    // If no tracking number or tracking failed, skip
    results.failed++;
    if (!order.trackingNumber) {
      results.errors.push(`Order ${order.orderNumber}: No AWB number`);
    } else {
      results.errors.push(`Order ${order.orderNumber}: Tracking not found`);
    }
  }

  return results;
}
