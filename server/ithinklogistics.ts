import { mapCourierStatus } from "./status-mapper";

const ITHINK_BASE_URL = "https://api.ithinklogistics.com";

interface IThinkTrackingResponse {
  status_code: number;
  data: {
    [awb: string]: {
      message: string;
      awb_no: string;
      logistic: string;
      order_type: string;
      current_status: string;
      current_status_code: string;
      expected_delivery_date?: string;
      last_scan_details?: {
        status: string;
        status_code: string;
        status_date_time: string;
        scan_location: string;
        remark: string;
      };
      order_date_time?: {
        delivery_date?: string;
        rto_delivered_date?: string;
      };
      scan_details?: Array<{
        status: string;
        status_code: string;
        scan_location: string;
        remark: string;
        scan_date_time: string;
      }>;
    };
  };
}

export async function getTrackingByAwb(
  accessToken: string,
  secretKey: string,
  awbNumbers: string[]
): Promise<{ success: boolean; results?: Map<string, { status: string; data: any }>; error?: string }> {
  try {
    const response = await fetch(`${ITHINK_BASE_URL}/api_v3/order/track.json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: {
          awb_number_list: awbNumbers.join(","),
          access_token: accessToken,
          secret_key: secretKey,
        },
      }),
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return { success: false, error: "Invalid credentials" };
      }
      return { success: false, error: `Tracking failed: ${response.status}` };
    }

    const data: IThinkTrackingResponse = await response.json();
    
    if (data.status_code !== 200) {
      return { success: false, error: "Tracking request failed" };
    }

    const results = new Map<string, { status: string; data: any }>();
    
    for (const [awb, trackingData] of Object.entries(data.data)) {
      if (trackingData.message === "success") {
        const mappedStatus = mapCourierStatus(trackingData.current_status, "ithinklogistics");
        results.set(awb, {
          status: mappedStatus,
          data: {
            awb: trackingData.awb_no,
            currentStatus: trackingData.current_status,
            statusCode: trackingData.current_status_code,
            logistic: trackingData.logistic,
            deliveryDate: trackingData.order_date_time?.delivery_date,
            lastScan: trackingData.last_scan_details,
          },
        });
      }
    }

    return { success: true, results };
  } catch (error: any) {
    console.error("[ithinklogistics] Tracking error:", error);
    return {
      success: false,
      error: error.message || "Failed to get tracking",
    };
  }
}

function mapIThinkStatus(status: string, statusCode: string): string {
  const code = statusCode?.toUpperCase() || "";
  const statusLower = status?.toLowerCase() || "";
  
  // Delivered statuses (DL code)
  if (code === "DL" || statusLower.includes("delivered")) {
    return "Delivered";
  }
  
  // RTO statuses (RT code)
  if (code === "RT" || statusLower.includes("rto")) {
    return "RTO";
  }
  
  // Cancelled statuses (CN code)
  if (code === "CN" || statusLower.includes("cancelled") || statusLower.includes("canceled")) {
    return "Cancelled";
  }
  
  // Lost/Shortage
  if (code === "LOST" || statusLower.includes("lost") || statusLower.includes("shortage")) {
    return "RTO";
  }
  
  // Everything else is In Transit (UD code typically)
  return "In Transit";
}

export async function validateCredentials(
  accessToken: string,
  secretKey: string
): Promise<{ valid: boolean; error?: string }> {
  try {
    // Try to track a dummy AWB to validate credentials
    const response = await fetch(`${ITHINK_BASE_URL}/api_v3/order/track.json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: {
          awb_number_list: "TEST123456789",
          access_token: accessToken,
          secret_key: secretKey,
        },
      }),
    });

    if (response.status === 401 || response.status === 403) {
      return { valid: false, error: "Invalid credentials" };
    }

    const data = await response.json();
    
    // If we get a response (even with "no data" for the test AWB), credentials are valid
    if (data.status_code === 200 || data.status_code === 400) {
      return { valid: true };
    }
    
    // Check for auth error messages
    if (data.message?.toLowerCase().includes("invalid") || data.message?.toLowerCase().includes("unauthorized")) {
      return { valid: false, error: data.message };
    }

    return { valid: true };
  } catch (error: any) {
    console.error("[ithinklogistics] Validation error:", error);
    return { valid: false, error: error.message || "Failed to validate credentials" };
  }
}

export async function syncOrdersWithIThink(
  accessToken: string,
  secretKey: string,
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

  // Filter orders with tracking numbers
  const ordersWithTracking = orders.filter(o => o.trackingNumber);
  
  if (ordersWithTracking.length === 0) {
    return results;
  }

  // iThinkLogistics supports up to 10 AWBs per request, batch accordingly
  const batchSize = 10;
  
  for (let i = 0; i < ordersWithTracking.length; i += batchSize) {
    const batch = ordersWithTracking.slice(i, i + batchSize);
    const awbNumbers = batch.map(o => o.trackingNumber!);
    
    const trackingResult = await getTrackingByAwb(accessToken, secretKey, awbNumbers);
    
    if (trackingResult.success && trackingResult.results) {
      for (const order of batch) {
        const tracking = trackingResult.results.get(order.trackingNumber!);
        if (tracking) {
          results.synced++;
          results.updates.push({
            orderId: order.id,
            status: tracking.status,
            awb: tracking.data?.awb,
          });
        } else {
          results.failed++;
          results.errors.push(`Order ${order.orderNumber}: Tracking not found`);
        }
      }
    } else {
      // Batch failed
      for (const order of batch) {
        results.failed++;
        results.errors.push(`Order ${order.orderNumber}: ${trackingResult.error || 'Tracking failed'}`);
      }
    }
  }

  return results;
}
