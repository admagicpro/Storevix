const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchWithRateLimit(url: string, options: RequestInit, retries = 3): Promise<Response> {
  for (let attempt = 0; attempt < retries; attempt++) {
    const response = await fetch(url, options);
    
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : 2000 * (attempt + 1);
      console.log(`Rate limited, waiting ${waitTime}ms before retry ${attempt + 1}/${retries}`);
      await delay(waitTime);
      continue;
    }
    
    return response;
  }
  
  throw new Error('Max retries exceeded for Shopify API');
}

export async function fetchShopifyOrders(storeUrl: string, accessToken: string) {
  let allOrders: any[] = [];
  let pageInfo: string | null = null;
  
  // Fetch orders from the last 2 years to get full history
  const twoYearsAgo = new Date();
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
  const createdAtMin = twoYearsAgo.toISOString();
  
  try {
    while (true) {
      let shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/orders.json?limit=250&status=any&created_at_min=${createdAtMin}`;
      if (pageInfo) {
        shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/orders.json?limit=250&page_info=${pageInfo}`;
      }
      
      const response = await fetchWithRateLimit(shopifyApiUrl, {
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const data = await response.json();
      const orders = data.orders || [];
      allOrders = allOrders.concat(orders);

      const linkHeader = response.headers.get("link");
      if (!linkHeader || !linkHeader.includes('rel="next"')) {
        break;
      }

      const nextMatch = linkHeader.match(/<[^>]+page_info=([^&>]+)[^>]*>;\s*rel="next"/);
      if (nextMatch) {
        pageInfo = nextMatch[1];
        await delay(500);
      } else {
        break;
      }
    }

    return allOrders;
  } catch (error) {
    console.error("Failed to fetch from Shopify:", error);
    throw error;
  }
}

/**
 * Fetch fulfillment events for an order to get accurate delivery status
 * This provides more detailed tracking info than the basic order API
 * Shopify Fulfillment Events API: https://shopify.dev/docs/api/admin-rest/2024-10/resources/fulfillmentevent
 */
export async function fetchFulfillmentEvents(
  storeUrl: string, 
  accessToken: string, 
  orderId: string, 
  fulfillmentId: string
): Promise<any[]> {
  try {
    const url = `https://${storeUrl}/admin/api/2024-10/orders/${orderId}/fulfillments/${fulfillmentId}/events.json`;
    const response = await fetchWithRateLimit(url, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      console.log(`Could not fetch fulfillment events for order ${orderId}: ${response.statusText}`);
      return [];
    }

    const data = await response.json();
    return data.fulfillment_events || [];
  } catch (error) {
    console.log(`Failed to fetch fulfillment events for order ${orderId}:`, error);
    return [];
  }
}

/**
 * Determine delivery status from fulfillment events
 * Priority: Most recent event determines status
 * Event statuses from Shopify:
 * - "delivered" → Delivered
 * - "out_for_delivery" → In Transit
 * - "in_transit" → In Transit
 * - "attempted_delivery" → NDR
 * - "failure" → RTO
 * - "picked_up" → In Transit
 * - "ready_for_pickup" → In Transit
 * - "confirmed" → In Transit
 * If no events but fulfilled: → Manifested (tracking added, no carrier events yet)
 */
export function getStatusFromFulfillmentEvents(events: any[]): string | null {
  if (!events || events.length === 0) {
    // No events means tracking was added but no carrier events yet = Manifested
    return "Manifested";
  }

  // Sort events by happened_at descending (most recent first)
  const sortedEvents = [...events].sort((a, b) => 
    new Date(b.happened_at).getTime() - new Date(a.happened_at).getTime()
  );

  const latestEvent = sortedEvents[0];
  const eventStatus = (latestEvent.status || "").toLowerCase();

  // Map Shopify fulfillment event statuses to our statuses
  if (eventStatus === "delivered") {
    return "Delivered";
  }
  if (eventStatus === "failure" || eventStatus === "failed") {
    return "RTO";
  }
  if (eventStatus === "attempted_delivery") {
    return "NDR";
  }
  if (["in_transit", "out_for_delivery", "picked_up", "ready_for_pickup", "confirmed"].includes(eventStatus)) {
    return "In Transit";
  }

  return null;
}

export async function fetchShopifyProducts(storeUrl: string, accessToken: string) {
  let allProducts: any[] = [];
  let pageInfo: string | null = null;
  
  try {
    while (true) {
      let shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/products.json?limit=50`;
      if (pageInfo) {
        shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/products.json?limit=50&page_info=${pageInfo}`;
      }
      
      const response = await fetchWithRateLimit(shopifyApiUrl, {
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const data = await response.json();
      const products = data.products || [];
      allProducts = allProducts.concat(products);

      const linkHeader = response.headers.get("link");
      if (!linkHeader || !linkHeader.includes('rel="next"')) {
        break;
      }

      const nextMatch = linkHeader.match(/<[^>]+page_info=([^&>]+)[^>]*>;\s*rel="next"/);
      if (nextMatch) {
        pageInfo = nextMatch[1];
        await delay(500);
      } else {
        break;
      }
    }

    return allProducts;
  } catch (error) {
    console.error("Failed to fetch products from Shopify:", error);
    throw error;
  }
}

export function transformShopifyProduct(product: any, storeId: number) {
  const firstVariant = product.variants?.[0];
  const firstImage = product.images?.[0];

  return {
    storeId,
    productId: product.id.toString(),
    variantId: firstVariant?.id?.toString() || null,
    title: product.title,
    sku: firstVariant?.sku || "",
    price: (firstVariant?.price || product.variants?.[0]?.price || "0").toString(),
    cogs: null,
    imageUrl: firstImage?.src || product.image?.src || "",
  };
}

export function buildProductImageMap(products: any[]): Map<string, string> {
  const imageMap = new Map<string, string>();
  
  for (const product of products) {
    const productId = product.id.toString();
    const imageUrl = product.images?.[0]?.src || product.image?.src || "";
    
    if (imageUrl) {
      imageMap.set(productId, imageUrl);
    }
    
    if (product.variants) {
      for (const variant of product.variants) {
        const variantImageId = variant.image_id;
        if (variantImageId) {
          const variantImage = product.images?.find((img: any) => img.id === variantImageId);
          if (variantImage?.src) {
            imageMap.set(variant.id.toString(), variantImage.src);
          }
        }
      }
    }
  }
  
  return imageMap;
}

/**
 * Calculate profit based on order status
 * - Delivered: profit = selling_price - cogs - shipping_cost - ad_cost
 * - RTO: profit = 0 (loss is tracked separately as shipping_cost + ad_cost)
 * - Other statuses: profit = 0 (excluded from all metrics)
 */
export function calculateOrderProfit(
  status: string,
  sellingPrice: number,
  cogs: number,
  shippingCost: number,
  adCost: number
): number {
  const statusLower = status.toLowerCase();
  
  if (statusLower === "delivered") {
    return sellingPrice - cogs - shippingCost - adCost;
  }
  
  // RTO, Cancelled, In Transit, and all other statuses have 0 profit
  return 0;
}

/**
 * Calculate loss based on order status
 * - RTO: loss = shipping_cost + ad_cost (product returned)
 * - Cancelled: loss = ad_cost (ads spent but order cancelled before shipping)
 * - Other statuses: loss = 0
 */
export function calculateOrderLoss(
  status: string,
  shippingCost: number,
  adCost: number
): number {
  const statusLower = status.toLowerCase();
  
  if (statusLower === "rto") {
    return shippingCost + adCost;
  }
  
  if (statusLower === "cancelled") {
    return adCost;
  }
  
  return 0;
}

/**
 * Verify Shopify webhook signature using HMAC-SHA256
 * Shopify sends X-Shopify-Hmac-SHA256 header with HMAC of raw request body
 */
export function verifyShopifyWebhookSignature(
  rawBody: Buffer | string,
  hmacHeader: string,
  secret: string
): boolean {
  const crypto = require("crypto");
  const body = typeof rawBody === "string" ? Buffer.from(rawBody) : rawBody;
  const message = body.toString("utf8");
  
  const hash = crypto
    .createHmac("sha256", secret)
    .update(message, "utf8")
    .digest("base64");
  
  return hash === hmacHeader;
}

export function transformShopifyOrder(order: any, storeId: number, productImageMap?: Map<string, string>) {
  const items = order.line_items.map((item: any) => {
    const productId = item.product_id?.toString() || "";
    let image = "";
    
    if (productImageMap) {
      image = productImageMap.get(item.variant_id?.toString()) || 
              productImageMap.get(productId) || 
              "";
    }
    
    return {
      productId,
      name: item.title,
      variant: item.variant_title || "Default",
      quantity: item.quantity,
      image,
      sku: item.sku || "",
    };
  });

  const sellingPrice = parseFloat(order.total_price);
  const shippingCost = parseFloat(order.shipping_lines?.[0]?.price || "0");
  const adCost = 0;
  const cogs = (sellingPrice * 0.3).toFixed(2);
  
  // Extract customer info from multiple sources
  // Priority: shipping_address > billing_address > customer object
  const shippingAddress = order.shipping_address || {};
  const billingAddress = order.billing_address || {};
  const customer = order.customer || {};
  
  // Get customer name from best available source
  // Note: Shopify API may return redacted data if access token is missing 'read_customers' scope
  let customerName = "Guest";
  
  // Priority 1: Full name from addresses
  if (shippingAddress.first_name && shippingAddress.last_name) {
    customerName = `${shippingAddress.first_name} ${shippingAddress.last_name}`;
  } else if (shippingAddress.name) {
    customerName = shippingAddress.name;
  } else if (billingAddress.first_name && billingAddress.last_name) {
    customerName = `${billingAddress.first_name} ${billingAddress.last_name}`;
  } else if (billingAddress.name) {
    customerName = billingAddress.name;
  } else if (customer.first_name && customer.last_name) {
    customerName = `${customer.first_name} ${customer.last_name}`;
  } 
  // Priority 2: First name only
  else if (shippingAddress.first_name) {
    customerName = shippingAddress.first_name;
  } else if (billingAddress.first_name) {
    customerName = billingAddress.first_name;
  } else if (customer.first_name) {
    customerName = customer.first_name;
  }
  // Priority 3: Email-based name (order.email or customer.email)
  else if (order.email) {
    customerName = order.email.split('@')[0];
  } else if (order.contact_email) {
    customerName = order.contact_email.split('@')[0];
  } else if (customer.email) {
    customerName = customer.email.split('@')[0];
  }
  // Priority 4: Customer default_address name
  else if (customer.default_address?.first_name && customer.default_address?.last_name) {
    customerName = `${customer.default_address.first_name} ${customer.default_address.last_name}`;
  } else if (customer.default_address?.first_name) {
    customerName = customer.default_address.first_name;
  }
  // Priority 5: Phone number as last resort
  else if (shippingAddress.phone || billingAddress.phone || customer.phone) {
    customerName = shippingAddress.phone || billingAddress.phone || customer.phone;
  }
  
  // Get phone number from best available source
  const customerPhone = shippingAddress.phone || billingAddress.phone || customer.phone || "";
  
  // Get location from shipping address
  const customerState = shippingAddress.province || shippingAddress.province_code || "";
  const customerCity = shippingAddress.city || "";
  
  // Map Shopify fulfillment status to our status
  // Shopify tracking mapping:
  // - Unfulfilled/No fulfillments → Created (new order, not picked yet)
  // - Fulfilled with no shipment_status → In Transit (picked/packed but no tracking provider info)
  // - shipment_status: delivered → Delivered
  // - shipment_status: failed_delivery/failure → RTO
  // - shipment_status: attempted_delivery → NDR (attempted delivery - may be redelivered)
  // NOTE: NDR typically comes from CSV imports for third-party shipping apps
  let status = "In Transit";
  
  if (order.cancelled_at) {
    status = "Cancelled";
  } else {
    const fulfillments = order.fulfillments || [];
    
    // If no fulfillments at all = new order
    if (fulfillments.length === 0) {
      status = "Created";
    } else {
      let hasDelivered = false;
      let hasFailedDelivery = false;
      let hasAttemptedDelivery = false;
      let hasAnyShipmentStatus = false;
      
      for (const fulfillment of fulfillments) {
        const shipmentStatus = (fulfillment.shipment_status || "").toLowerCase().trim();
        const displayStatus = (fulfillment.display_fulfillment_status || "").toLowerCase().trim();
        
        // Only count REAL transit/delivery statuses as hasAnyShipmentStatus
        // Exclude label_printed, confirmed, etc. which just mean tracking was added
        const realTransitStatuses = [
          "delivered", "in_transit", "out_for_delivery", "in_delivery",
          "failure", "failed_delivery", "attempted_delivery", "picked_up",
          "ready_for_pickup", "returned"
        ];
        
        // Delivered
        if (shipmentStatus === "delivered" || displayStatus === "delivered") {
          hasDelivered = true;
          hasAnyShipmentStatus = true;
        }
        
        // Failed/RTO
        if (shipmentStatus === "failure" ||
            shipmentStatus === "failed_delivery" ||
            shipmentStatus.includes("failed")) {
          hasFailedDelivery = true;
          hasAnyShipmentStatus = true;
        }
        
        // Attempted delivery = NDR
        if (shipmentStatus === "attempted_delivery" ||
            shipmentStatus.includes("attempted")) {
          hasAttemptedDelivery = true;
          hasAnyShipmentStatus = true;
        }
        
        // Other real transit statuses
        if (realTransitStatuses.includes(shipmentStatus)) {
          hasAnyShipmentStatus = true;
        }
      }
      
      // Determine status based on what we found
      if (hasDelivered) {
        status = "Delivered";
      } else if (hasFailedDelivery) {
        status = "RTO";
      } else if (hasAttemptedDelivery) {
        status = "NDR";
      } else if (order.fulfillment_status === "unconfirmed" || order.fulfillment_status === null) {
        // Unconfirmed or no fulfillment status = Created (brand new order)
        status = "Created";
      } else if (order.fulfillment_status === "unfulfilled") {
        // Unfulfilled = Created (not picked yet)
        status = "Created";
      } else if (order.fulfillment_status === "fulfilled" && !hasAnyShipmentStatus) {
        // Fulfilled with tracking added but NO carrier events = Manifested (tracking added, awaiting carrier updates)
        status = "Manifested";
      } else if (order.fulfillment_status === "fulfilled" && hasAnyShipmentStatus) {
        // Has fulfillment status and some shipment status = In Transit
        status = "In Transit";
      } else {
        // Default for partial fulfillment or other statuses
        status = "In Transit";
      }
    }
  }
  
  // Calculate profit using the new logic (includes COGS deduction)
  const cogsValue = parseFloat(cogs);
  const profit = calculateOrderProfit(status, sellingPrice, cogsValue, shippingCost, adCost);

  const paymentMethod = order.gateway || order.payment_gateway_names?.[0] || "Unknown";
  const isCOD = paymentMethod.toLowerCase().includes("cod") || 
                paymentMethod.toLowerCase().includes("cash") ||
                order.financial_status === "pending";

  // Extract tracking information from fulfillments
  let trackingNumber = "";
  let trackingUrl = "";
  const fulfillments = order.fulfillments || [];
  if (fulfillments.length > 0) {
    const firstFulfillment = fulfillments[0];
    trackingNumber = firstFulfillment.tracking_number || firstFulfillment.tracking_numbers?.[0] || "";
    trackingUrl = firstFulfillment.tracking_url || firstFulfillment.tracking_urls?.[0] || "";
  }

  return {
    storeId,
    orderId: order.id.toString(),
    orderNumber: order.name,
    customer: customerName,
    customerPhone,
    customerState,
    customerCity,
    trackingNumber,
    trackingUrl,
    orderDate: new Date(order.created_at),
    status,
    items,
    sellingPrice: sellingPrice.toString(),
    cogs,
    shippingCost: shippingCost.toString(),
    adCost: adCost.toString(),
    profit: profit.toFixed(2),
    paymentMethod: isCOD ? "Cash on Delivery (COD)" : paymentMethod,
    statusFromCsv: "false",
  };
}
