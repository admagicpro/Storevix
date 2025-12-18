import { mapCourierStatus } from "./status-mapper";

const DELHIVERY_BASE_URL = "https://track.delhivery.com";

interface DelhiveryTrackingResponse {
  ShipmentData: Array<{
    Shipment: {
      AWB: string;
      Status: {
        Status: string;
        StatusCode: string;
        StatusLocation: string;
        StatusDateTime: string;
        Instructions: string;
      };
      OrderType: string;
      Destination: string;
      Origin: string;
      PickedupDate?: string;
      DeliveredDate?: string;
      ReferenceNo?: string;
    };
    Scans?: Array<{
      ScanDetail: {
        ScanDateTime: string;
        ScanType: string;
        Scan: string;
        ScannedLocation: string;
        Instructions: string;
      };
    }>;
  }>;
  Error?: string;
}

export async function getTrackingByAwb(
  apiToken: string,
  awbCode: string
): Promise<{ success: boolean; status?: string; data?: any; error?: string }> {
  try {
    const url = `${DELHIVERY_BASE_URL}/api/v1/packages/json/?token=${apiToken}&waybill=${awbCode}&verbose=2`;
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return { success: false, error: "Invalid API token" };
      }
      return { success: false, error: `Tracking failed: ${response.status}` };
    }

    const data: DelhiveryTrackingResponse = await response.json();
    
    if (data.Error) {
      return { success: false, error: data.Error };
    }

    if (!data.ShipmentData || data.ShipmentData.length === 0) {
      return { success: false, error: "No tracking data found" };
    }

    const shipment = data.ShipmentData[0].Shipment;
    const scans = data.ShipmentData[0].Scans;
    const currentStatus = shipment.Status?.Status || "";

    const mappedStatus = mapCourierStatus(currentStatus, "delhivery");

    return {
      success: true,
      status: mappedStatus,
      data: {
        awb: shipment.AWB,
        orderId: shipment.ReferenceNo,
        currentStatus: currentStatus,
        mappedStatus: mappedStatus,
        deliveredDate: shipment.DeliveredDate,
        destination: shipment.Destination,
        origin: shipment.Origin,
        trackingHistory: scans?.map(s => ({
          date: s.ScanDetail.ScanDateTime,
          status: s.ScanDetail.ScanType,
          location: s.ScanDetail.ScannedLocation,
          remark: s.ScanDetail.Instructions,
        })),
      },
    };
  } catch (error: any) {
    console.error("[delhivery] Tracking error:", error);
    return {
      success: false,
      error: error.message || "Failed to get tracking",
    };
  }
}

function mapDelhiveryStatus(delhiveryStatus: string): string {
  const status = delhiveryStatus?.toLowerCase() || "";
  
  // IMPORTANT: Check RTO FIRST before Delivered
  // "RTO Delivered" should map to RTO, not Delivered
  if (
    status.includes("rto") ||
    status.includes("return") ||
    status.includes("undelivered") ||
    status.includes("lost") ||
    status.includes("rejected") ||
    status.includes("cancelled") ||
    status.includes("not delivered")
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
  
  // In Transit statuses
  if (
    status.includes("transit") ||
    status.includes("pickup") ||
    status.includes("picked") ||
    status.includes("shipped") ||
    status.includes("out for delivery") ||
    status.includes("ofd") ||
    status.includes("dispatched") ||
    status.includes("pending") ||
    status.includes("manifested") ||
    status.includes("in hub") ||
    status.includes("received") ||
    status.includes("bagged") ||
    status.includes("forwarded")
  ) {
    return "In Transit";
  }
  
  // NDR (Non-Delivery Report) - treat as In Transit (still has chance)
  if (
    status.includes("ndr") ||
    status.includes("attempted") ||
    status.includes("exception") ||
    status.includes("failed attempt")
  ) {
    return "In Transit";
  }
  
  // Default to In Transit for unknown statuses
  console.log(`[delhivery] Unknown status: "${delhiveryStatus}", defaulting to In Transit`);
  return "In Transit";
}

export async function validateApiToken(
  apiToken: string
): Promise<{ valid: boolean; error?: string }> {
  try {
    // Try to fetch tracking with a dummy waybill to validate the token
    // Delhivery will return "No record found" for valid tokens with invalid waybills
    // But will return 401/403 for invalid tokens
    const url = `${DELHIVERY_BASE_URL}/api/v1/packages/json/?token=${apiToken}&waybill=TEST123`;
    
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.status === 401 || response.status === 403) {
      return { valid: false, error: "Invalid API token" };
    }

    // If we get any other response (including 200 with no data), token is valid
    return { valid: true };
  } catch (error: any) {
    console.error("[delhivery] Token validation error:", error);
    return { valid: false, error: error.message || "Failed to validate token" };
  }
}

export async function syncOrdersWithDelhivery(
  apiToken: string,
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
    if (order.trackingNumber) {
      const trackingResult = await getTrackingByAwb(apiToken, order.trackingNumber);
      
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
    
    results.failed++;
    if (!order.trackingNumber) {
      results.errors.push(`Order ${order.orderNumber}: No AWB number`);
    } else {
      results.errors.push(`Order ${order.orderNumber}: Tracking not found`);
    }
  }

  return results;
}
