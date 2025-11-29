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
  
  // Map Shopify fulfillment status to our status
  // Shopify tracking mapping:
  // - delivered → Delivered
  // - failed_delivery → RTO
  // - attempted_delivery → NDR (Not Delivered Ready - still has chance to deliver)
  // - blank/no delivery status → Created (new order, no tracking added yet)
  // - tracking added → In Transit
  let status = "In Transit";
  
  // Check for cancelled orders first
  if (order.cancelled_at) {
    status = "Cancelled";
  } else {
    // Check fulfillments for delivery status
    const fulfillments = order.fulfillments || [];
    let hasFailedDelivery = false;
    let hasAttemptedDelivery = false;
    let hasDelivered = false;
    let hasAnyDeliveryStatus = false;
    
    for (const fulfillment of fulfillments) {
      const shipmentStatus = (fulfillment.shipment_status || "").toLowerCase().trim();
      const displayStatus = (fulfillment.display_fulfillment_status || "").toLowerCase().trim();
      const trackingStatus = (fulfillment.tracking_status || "").toLowerCase().trim();
      
      // Check if any delivery status exists (non-blank)
      if (shipmentStatus || displayStatus || trackingStatus) {
        hasAnyDeliveryStatus = true;
      }
      
      // Failed delivery = RTO
      if (shipmentStatus === "failure" ||
          shipmentStatus === "failed_delivery" ||
          shipmentStatus.includes("failed") ||
          displayStatus.includes("failed")) {
        hasFailedDelivery = true;
      }
      
      // Attempted delivery = NDR (Not Delivered Ready - still in transit, may be redelivered)
      if (shipmentStatus === "attempted_delivery" ||
          shipmentStatus.includes("attempted") ||
          trackingStatus === "attempted_delivery" ||
          trackingStatus.includes("attempted") ||
          displayStatus.includes("attempted")) {
        hasAttemptedDelivery = true;
      }
      
      // Delivered status from Shopify
      if (shipmentStatus === "delivered" || displayStatus === "delivered") {
        hasDelivered = true;
      }
    }
    
    if (hasFailedDelivery) {
      status = "RTO";  // Failed delivery = Return to Origin
    } else if (hasDelivered) {
      status = "Delivered";
    } else if (hasAttemptedDelivery) {
      status = "NDR";  // Attempted delivery = NDR (Not Delivered Ready)
    } else if (order.fulfillment_status === "fulfilled" && !hasAnyDeliveryStatus) {
      // Fulfilled but no delivery status = Created (new order, no tracking yet)
      status = "Created";
    } else if (order.fulfillment_status === "fulfilled") {
      // Fulfilled with tracking = In Transit
      status = "In Transit";
    } else {
      // Not fulfilled yet = Created (new order)
      status = "Created";
    }
  }
  
  // Calculate profit using the new logic (includes COGS deduction)
  const cogsValue = parseFloat(cogs);
  const profit = calculateOrderProfit(status, sellingPrice, cogsValue, shippingCost, adCost);

  const paymentMethod = order.gateway || order.payment_gateway_names?.[0] || "Unknown";
  const isCOD = paymentMethod.toLowerCase().includes("cod") || 
                paymentMethod.toLowerCase().includes("cash") ||
                order.financial_status === "pending";

  return {
    storeId,
    orderId: order.id.toString(),
    orderNumber: order.name,
    customer: order.customer?.first_name ? `${order.customer.first_name} ${order.customer.last_name}` : "Guest",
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
