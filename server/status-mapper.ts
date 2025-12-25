// Centralized Status Mapper
// All courier status mappings in one place for easy maintenance

export type InternalStatus = "Delivered" | "RTO" | "In Transit" | "NDR" | "Cancelled" | "Manifested" | "Created" | "Lost";

// Map any courier status string to our internal status
export function mapCourierStatus(rawStatus: string, courier?: string): InternalStatus {
  const status = (rawStatus || "").toLowerCase().trim();
  
  // IMPORTANT: Check RTO/Return statuses FIRST before Delivered
  // This ensures "RTO Delivered", "Return in transit", etc. map to RTO, not Delivered
  if (
    status.includes("rto") ||
    status.includes("return") ||
    status.includes("undelivered") ||
    status.includes("refused") ||
    status.includes("rejected") ||
    status.includes("failed delivery") ||
    status.includes("failed_delivery") ||
    status.includes("failure") ||
    status === "ndr closed" ||
    status.includes("customer not available") ||
    status.includes("wrong address") ||
    status.includes("address issue")
  ) {
    return "RTO";
  }
  
  // Lost statuses
  if (
    status.includes("lost") ||
    status.includes("missing") ||
    status.includes("damaged") ||
    status.includes("destroyed")
  ) {
    return "Lost";
  }
  
  // Delivered statuses (check after RTO to avoid "RTO Delivered" matching here)
  if (
    status.includes("delivered") ||
    status === "dlvd" ||
    status === "pod" ||
    status.includes("shipment delivered") ||
    status === "dl" ||
    status === "delivered to consignee"
  ) {
    return "Delivered";
  }
  
  // Cancelled statuses
  if (
    status.includes("cancel") ||
    status === "cn" ||
    status.includes("void")
  ) {
    return "Cancelled";
  }
  
  // NDR (Non-Delivery Report) - still has chance to deliver
  if (
    status.includes("ndr") ||
    status.includes("attempted") ||
    status.includes("out for delivery failed") ||
    status.includes("hold") ||
    status.includes("pending delivery")
  ) {
    return "NDR";
  }
  
  // Manifested statuses
  if (
    status.includes("manifest") ||
    status.includes("booked") ||
    status.includes("picked up") ||
    status === "pp" ||
    status === "pk"
  ) {
    return "Manifested";
  }
  
  // Created statuses
  if (
    status.includes("created") ||
    status.includes("order placed") ||
    status.includes("new order") ||
    status === "new"
  ) {
    return "Created";
  }
  
  // In Transit statuses (default for shipping-related)
  if (
    status.includes("transit") ||
    status.includes("shipped") ||
    status.includes("dispatched") ||
    status.includes("out for delivery") ||
    status.includes("ofd") ||
    status.includes("in hub") ||
    status.includes("at hub") ||
    status.includes("reached") ||
    status.includes("arrived") ||
    status.includes("departed") ||
    status.includes("forwarded") ||
    status.includes("pending") ||
    status.includes("processing") ||
    status.includes("on the way") ||
    status.includes("in movement")
  ) {
    return "In Transit";
  }
  
  // Default to In Transit for unknown statuses (shipment is moving)
  console.log(`[status-mapper] Unknown status: "${rawStatus}" from ${courier || 'unknown'}, defaulting to In Transit`);
  return "In Transit";
}

// Check if a status is final (no more updates needed)
export function isFinalStatus(status: string): boolean {
  const normalizedStatus = status.toLowerCase().trim();
  return ["delivered", "rto", "cancelled", "lost"].includes(normalizedStatus);
}

// Check if we should sync an order based on status and source
export function shouldSyncOrder(status: string, statusSource: string | null | undefined): boolean {
  const normalizedStatus = status.toLowerCase().trim();
  const source = (statusSource || "shopify").toLowerCase();
  
  // Always sync if status source is "shopify" - we need courier/CSV data
  if (source === "shopify") {
    return true;
  }
  
  // Always sync if status source is "auto_aged" - these were auto-finalized due to age
  // and can be updated by courier APIs or CSV
  if (source === "auto_aged") {
    return true;
  }
  
  // Don't sync if final status came from a reliable source (courier API or CSV)
  if (isFinalStatus(normalizedStatus)) {
    const reliableSources = ["shiprocket", "delhivery", "expressfly", "ithinklogistics", "csv_import", "csv", "webhook", "shipping_api"];
    if (reliableSources.includes(source)) {
      return false; // Already have final status from reliable source
    }
  }
  
  // Sync all non-final orders
  return !isFinalStatus(normalizedStatus);
}

// Status source priority (higher = more authoritative)
// auto_aged = automatically finalized due to age (60+ days), can be overridden by CSV/shipping
export const STATUS_SOURCE_PRIORITY: Record<string, number> = {
  "shiprocket": 100,
  "delhivery": 100,
  "expressfly": 100,
  "ithinklogistics": 100,
  "shipping_api": 100,
  "webhook": 100,
  "csv_import": 80,
  "csv": 80,
  "true": 80,
  "auto_aged": 20,
  "shopify": 10,
};

// Check if a new source can override existing source
export function canOverrideStatus(existingSource: string | null | undefined, newSource: string): boolean {
  const existingPriority = STATUS_SOURCE_PRIORITY[existingSource || "shopify"] || 0;
  const newPriority = STATUS_SOURCE_PRIORITY[newSource] || 0;
  return newPriority >= existingPriority;
}
