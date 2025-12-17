const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Validate Shopify credentials by making a simple API call
 * Returns { valid: boolean, error?: string }
 */
export async function validateShopifyCredentials(storeUrl: string, accessToken: string): Promise<{ valid: boolean; error?: string }> {
  try {
    // Clean up store URL - remove https://, trailing slashes
    let cleanUrl = storeUrl.trim();
    cleanUrl = cleanUrl.replace(/^https?:\/\//, '');
    cleanUrl = cleanUrl.replace(/\/$/, '');
    
    // Test with a simple shop.json call which requires minimal permissions
    const response = await fetch(`https://${cleanUrl}/admin/api/2024-10/shop.json`, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      return { valid: true };
    }

    if (response.status === 401) {
      return { valid: false, error: "Invalid access token. Please check your Admin API access token." };
    }
    
    if (response.status === 403) {
      return { valid: false, error: "Access forbidden. Your access token may not have the required permissions (read_orders, read_products)." };
    }
    
    if (response.status === 404) {
      return { valid: false, error: "Store not found. Please verify your store URL (e.g., yourstore.myshopify.com)." };
    }

    return { valid: false, error: `Shopify API error: ${response.statusText}` };
  } catch (error) {
    console.error("Shopify credential validation error:", error);
    return { valid: false, error: "Could not connect to Shopify. Please check your store URL format." };
  }
}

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

// Helper to normalize store URL - remove protocol and trailing slashes
function normalizeStoreUrl(storeUrl: string): string {
  let cleanUrl = storeUrl.trim();
  cleanUrl = cleanUrl.replace(/^https?:\/\//, '');
  cleanUrl = cleanUrl.replace(/\/$/, '');
  return cleanUrl;
}

export async function fetchShopifyOrders(storeUrl: string, accessToken: string) {
  let allOrders: any[] = [];
  let pageInfo: string | null = null;
  let pageCount = 0;
  
  // Normalize the store URL to avoid double protocol issues
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  
  // Fetch orders from the last 5 years to get full history (extended from 2 years)
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const createdAtMin = fiveYearsAgo.toISOString();
  
  try {
    while (true) {
      let shopifyApiUrl = `https://${cleanStoreUrl}/admin/api/2024-10/orders.json?limit=250&status=any&created_at_min=${createdAtMin}`;
      if (pageInfo) {
        shopifyApiUrl = `https://${cleanStoreUrl}/admin/api/2024-10/orders.json?limit=250&page_info=${pageInfo}`;
      }
      
      const response = await fetchWithRateLimit(shopifyApiUrl, {
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(`Shopify API: Access denied - please check your access token has the required permissions (read_orders, read_products)`);
        }
        if (response.status === 404) {
          throw new Error(`Shopify API: Store not found - please verify your store URL is correct`);
        }
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const data = await response.json();
      const orders = data.orders || [];
      allOrders = allOrders.concat(orders);
      pageCount++;
      
      // Log progress every 10 pages (2500 orders)
      if (pageCount % 10 === 0) {
        console.log(`[shopify] Fetched ${allOrders.length} orders so far (${pageCount} pages)...`);
      }

      const linkHeader = response.headers.get("link");
      if (!linkHeader || !linkHeader.includes('rel="next"')) {
        break;
      }

      const nextMatch = linkHeader.match(/<[^>]+page_info=([^&>]+)[^>]*>;\s*rel="next"/);
      if (nextMatch) {
        pageInfo = nextMatch[1];
        // 500ms delay ensures we stay under Shopify's 2 requests/second limit
        await delay(500);
      } else {
        break;
      }
    }

    console.log(`[shopify] Completed: fetched ${allOrders.length} total orders in ${pageCount} pages`);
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
    const cleanStoreUrl = normalizeStoreUrl(storeUrl);
    const url = `https://${cleanStoreUrl}/admin/api/2024-10/orders/${orderId}/fulfillments/${fulfillmentId}/events.json`;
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
  let cursor: string | null = null;
  
  // Normalize the store URL to avoid double protocol issues
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  const graphqlUrl = `https://${cleanStoreUrl}/admin/api/2024-10/graphql.json`;
  
  // GraphQL query for products (migrated from deprecated REST /products.json)
  const productsQuery = `
    query GetProducts($first: Int!, $after: String) {
      products(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            handle
            status
            images(first: 10) {
              edges {
                node {
                  id
                  src: url
                }
              }
            }
            variants(first: 50) {
              edges {
                node {
                  id
                  title
                  sku
                  priceV2: price {
                    amount
                    currencyCode
                  }
                  compareAtPriceV2: compareAtPrice {
                    amount
                    currencyCode
                  }
                  image {
                    id
                    src: url
                  }
                }
              }
            }
          }
        }
      }
    }
  `;
  
  try {
    while (true) {
      const response = await fetchWithRateLimit(graphqlUrl, {
        method: "POST",
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: productsQuery,
          variables: {
            first: 50,
            after: cursor,
          },
        }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(`Shopify API: Access denied - please check your access token has the required permissions (read_orders, read_products)`);
        }
        if (response.status === 404) {
          throw new Error(`Shopify API: Store not found - please verify your store URL is correct`);
        }
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (result.errors) {
        console.error("GraphQL errors:", result.errors);
        throw new Error(`Shopify GraphQL error: ${result.errors[0]?.message || 'Unknown error'}`);
      }
      
      const productsData = result.data?.products;
      if (!productsData) {
        break;
      }
      
      // Transform GraphQL response to match REST format for compatibility
      const products = productsData.edges.map((edge: any) => {
        const node = edge.node;
        // Extract numeric ID from GraphQL global ID (gid://shopify/Product/123456)
        const productId = node.id.replace('gid://shopify/Product/', '');
        
        return {
          id: productId,
          title: node.title,
          handle: node.handle,
          status: node.status,
          images: node.images.edges.map((imgEdge: any) => ({
            id: imgEdge.node.id.replace('gid://shopify/ProductImage/', ''),
            src: imgEdge.node.src,
          })),
          image: node.images.edges[0] ? {
            src: node.images.edges[0].node.src
          } : null,
          variants: node.variants.edges.map((varEdge: any) => ({
            id: varEdge.node.id.replace('gid://shopify/ProductVariant/', ''),
            title: varEdge.node.title,
            sku: varEdge.node.sku,
            price: varEdge.node.priceV2?.amount || "0",
            compare_at_price: varEdge.node.compareAtPriceV2?.amount || null,
            image_id: varEdge.node.image?.id?.replace('gid://shopify/ProductImage/', '') || null,
          })),
        };
      });
      
      allProducts = allProducts.concat(products);

      if (!productsData.pageInfo.hasNextPage) {
        break;
      }
      
      cursor = productsData.pageInfo.endCursor;
      await delay(500);
    }

    console.log(`[shopify] Fetched ${allProducts.length} products via GraphQL API`);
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

  const sellingPrice = parseFloat(order.total_price || "0");
  const shippingCost = parseFloat(order.shipping_lines?.[0]?.price || "0");
  const adCost = 0;
  const cogs = (sellingPrice * 0.3).toFixed(2);
  
  // Shopify Financial Fields for Accurate Analytics
  // subtotal_price = line items total AFTER discounts (what customer pays for items)
  const subtotalPrice = parseFloat(order.subtotal_price || "0");
  
  // total_discounts = total discount amount applied
  const totalDiscounts = parseFloat(order.total_discounts || "0");
  
  // total_tax = total tax amount
  const totalTax = parseFloat(order.total_tax || "0");
  
  // total_shipping_price = shipping cost (from shipping_lines or shipping_price_set)
  const totalShippingPrice = order.shipping_lines?.reduce((sum: number, line: any) => 
    sum + parseFloat(line.price || "0"), 0) || 0;
  
  // Calculate total refunds from refunds array
  let totalRefunds = 0;
  if (order.refunds && Array.isArray(order.refunds)) {
    for (const refund of order.refunds) {
      if (refund.transactions && Array.isArray(refund.transactions)) {
        for (const transaction of refund.transactions) {
          if (transaction.kind === "refund") {
            totalRefunds += parseFloat(transaction.amount || "0");
          }
        }
      }
    }
  }
  
  // Extract tracking information from all fulfillments
  // Collects all tracking numbers, companies, and URLs from multiple fulfillments
  const trackingNumbers: string[] = [];
  const trackingCompanies: string[] = [];
  const trackingUrls: string[] = [];
  
  const fulfillments = order.fulfillments || [];
  for (const fulfillment of fulfillments) {
    // Handle single tracking_number
    if (fulfillment.tracking_number) {
      trackingNumbers.push(fulfillment.tracking_number);
      if (fulfillment.tracking_company) trackingCompanies.push(fulfillment.tracking_company);
      if (fulfillment.tracking_url) trackingUrls.push(fulfillment.tracking_url);
    }
    // Handle tracking_numbers array (some shipping apps use this)
    if (fulfillment.tracking_numbers && Array.isArray(fulfillment.tracking_numbers)) {
      for (let i = 0; i < fulfillment.tracking_numbers.length; i++) {
        trackingNumbers.push(fulfillment.tracking_numbers[i]);
        if (fulfillment.tracking_companies?.[i]) trackingCompanies.push(fulfillment.tracking_companies[i]);
        if (fulfillment.tracking_urls?.[i]) trackingUrls.push(fulfillment.tracking_urls[i]);
      }
    }
  }
  
  // Join multiple values with comma, use first URL for tracking link
  const trackingNumber = trackingNumbers.length > 0 ? Array.from(new Set(trackingNumbers)).join(', ') : null;
  const trackingCompany = trackingCompanies.length > 0 ? Array.from(new Set(trackingCompanies)).join(', ') : null;
  const trackingUrl = trackingUrls.length > 0 ? trackingUrls[0] : null;
  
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

  // Extract customer state from shipping address
  // Shopify may redact customer data if access token lacks read_customers scope
  const shippingAddress = order.shipping_address || order.billing_address || {};
  let customerState = shippingAddress.province || shippingAddress.province_code || "";
  
  // State code/name mapping for Indian states
  const stateMapping: Record<string, string> = {
    "MH": "Maharashtra", "MAHARASHTRA": "Maharashtra",
    "DL": "Delhi", "DELHI": "Delhi", "NEW DELHI": "Delhi",
    "KA": "Karnataka", "KARNATAKA": "Karnataka",
    "TN": "Tamil Nadu", "TAMIL NADU": "Tamil Nadu", "TAMILNADU": "Tamil Nadu",
    "UP": "Uttar Pradesh", "UTTAR PRADESH": "Uttar Pradesh",
    "GJ": "Gujarat", "GUJARAT": "Gujarat",
    "RJ": "Rajasthan", "RAJASTHAN": "Rajasthan",
    "WB": "West Bengal", "WEST BENGAL": "West Bengal",
    "AP": "Andhra Pradesh", "ANDHRA PRADESH": "Andhra Pradesh",
    "TS": "Telangana", "TELANGANA": "Telangana",
    "KL": "Kerala", "KERALA": "Kerala",
    "MP": "Madhya Pradesh", "MADHYA PRADESH": "Madhya Pradesh",
    "PB": "Punjab", "PUNJAB": "Punjab",
    "HR": "Haryana", "HARYANA": "Haryana",
    "BR": "Bihar", "BIHAR": "Bihar",
    "OR": "Odisha", "ODISHA": "Odisha", "ORISSA": "Odisha",
    "JH": "Jharkhand", "JHARKHAND": "Jharkhand",
    "AS": "Assam", "ASSAM": "Assam",
    "CG": "Chhattisgarh", "CHHATTISGARH": "Chhattisgarh", "CHATTISGARH": "Chhattisgarh",
    "UK": "Uttarakhand", "UTTARAKHAND": "Uttarakhand", "UTTARANCHAL": "Uttarakhand",
    "HP": "Himachal Pradesh", "HIMACHAL PRADESH": "Himachal Pradesh",
    "JK": "Jammu and Kashmir", "JAMMU AND KASHMIR": "Jammu and Kashmir", "J&K": "Jammu and Kashmir",
    "GA": "Goa", "GOA": "Goa",
    "CT": "Chhattisgarh",
    "CH": "Chandigarh", "CHANDIGARH": "Chandigarh",
    "PY": "Puducherry", "PUDUCHERRY": "Puducherry", "PONDICHERRY": "Puducherry",
    "SK": "Sikkim", "SIKKIM": "Sikkim",
    "TR": "Tripura", "TRIPURA": "Tripura",
    "MN": "Manipur", "MANIPUR": "Manipur",
    "MZ": "Mizoram", "MIZORAM": "Mizoram",
    "NL": "Nagaland", "NAGALAND": "Nagaland",
    "AR": "Arunachal Pradesh", "ARUNACHAL PRADESH": "Arunachal Pradesh",
    "ML": "Meghalaya", "MEGHALAYA": "Meghalaya",
    "AN": "Andaman and Nicobar", "ANDAMAN AND NICOBAR": "Andaman and Nicobar",
    "LD": "Lakshadweep", "LAKSHADWEEP": "Lakshadweep",
    "DN": "Dadra and Nagar Haveli", "DADRA AND NAGAR HAVELI": "Dadra and Nagar Haveli",
    "DD": "Daman and Diu", "DAMAN AND DIU": "Daman and Diu",
    "LA": "Ladakh", "LADAKH": "Ladakh",
  };
  
  // If province is empty, try to extract from customer's default address
  if (!customerState) {
    const customerAddress = order.customer?.default_address || {};
    customerState = customerAddress.province || customerAddress.province_code || "";
  }
  
  // Normalize state names for Indian states
  if (customerState) {
    customerState = customerState.trim();
    customerState = stateMapping[customerState.toUpperCase()] || customerState;
  }

  return {
    storeId,
    orderId: order.id.toString(),
    orderNumber: order.name,
    orderDate: new Date(order.created_at),
    status,
    customerState: customerState || null,
    items,
    sellingPrice: sellingPrice.toString(),
    cogs,
    shippingCost: shippingCost.toString(),
    adCost: adCost.toString(),
    profit: profit.toFixed(2),
    paymentMethod: isCOD ? "Cash on Delivery (COD)" : paymentMethod,
    statusFromCsv: "false",
    // Shopify Financial Fields (for accurate analytics matching Shopify dashboard)
    subtotalPrice: subtotalPrice.toString(),
    totalDiscounts: totalDiscounts.toString(),
    totalTax: totalTax.toString(),
    totalShippingPrice: totalShippingPrice.toString(),
    totalRefunds: totalRefunds.toString(),
    // Tracking/AWB fields from fulfillment data
    trackingNumber,
    trackingCompany,
    trackingUrl,
  };
}

/**
 * Register webhooks with Shopify for real-time order updates
 * Topics: orders/create, orders/updated, orders/cancelled, fulfillments/create, fulfillments/update
 */
export async function registerShopifyWebhooks(
  storeUrl: string, 
  accessToken: string,
  webhookBaseUrl: string
): Promise<{ success: boolean; registered: string[]; errors: string[] }> {
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  const registered: string[] = [];
  const errors: string[] = [];
  
  // Webhook topics we want to register
  const webhookTopics = [
    { topic: "orders/create", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/create` },
    { topic: "orders/updated", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/updated` },
    { topic: "orders/cancelled", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/cancelled` },
    { topic: "fulfillments/create", address: `${webhookBaseUrl}/api/webhooks/shopify/fulfillments` },
    { topic: "fulfillments/update", address: `${webhookBaseUrl}/api/webhooks/shopify/fulfillments` },
  ];
  
  // First, get existing webhooks
  try {
    const existingResponse = await fetch(
      `https://${cleanStoreUrl}/admin/api/2024-10/webhooks.json`,
      {
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
      }
    );
    
    if (existingResponse.ok) {
      const existingData = await existingResponse.json();
      const existingWebhooks = existingData.webhooks || [];
      
      // Delete existing webhooks for our topics (to avoid duplicates)
      for (const existing of existingWebhooks) {
        if (webhookTopics.some(w => w.topic === existing.topic && existing.address.includes("/api/webhooks/shopify/"))) {
          await fetch(
            `https://${cleanStoreUrl}/admin/api/2024-10/webhooks/${existing.id}.json`,
            {
              method: "DELETE",
              headers: {
                "X-Shopify-Access-Token": accessToken,
              },
            }
          );
          console.log(`[shopify] Deleted existing webhook: ${existing.topic}`);
        }
      }
    }
  } catch (error) {
    console.error("[shopify] Error fetching existing webhooks:", error);
  }
  
  // Register each webhook
  for (const webhook of webhookTopics) {
    try {
      const response = await fetch(
        `https://${cleanStoreUrl}/admin/api/2024-10/webhooks.json`,
        {
          method: "POST",
          headers: {
            "X-Shopify-Access-Token": accessToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            webhook: {
              topic: webhook.topic,
              address: webhook.address,
              format: "json",
            },
          }),
        }
      );
      
      if (response.ok) {
        registered.push(webhook.topic);
        console.log(`[shopify] Registered webhook: ${webhook.topic} -> ${webhook.address}`);
      } else {
        const errorData = await response.json();
        const errorMessage = `${webhook.topic}: ${JSON.stringify(errorData.errors || errorData)}`;
        errors.push(errorMessage);
        console.error(`[shopify] Failed to register webhook ${webhook.topic}:`, errorData);
      }
    } catch (error) {
      const errorMessage = `${webhook.topic}: ${error instanceof Error ? error.message : "Unknown error"}`;
      errors.push(errorMessage);
      console.error(`[shopify] Error registering webhook ${webhook.topic}:`, error);
    }
  }
  
  return {
    success: errors.length === 0,
    registered,
    errors,
  };
}

/**
 * Get list of registered webhooks for a store
 */
export async function getShopifyWebhooks(
  storeUrl: string, 
  accessToken: string
): Promise<any[]> {
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  
  try {
    const response = await fetch(
      `https://${cleanStoreUrl}/admin/api/2024-10/webhooks.json`,
      {
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
      }
    );
    
    if (response.ok) {
      const data = await response.json();
      return data.webhooks || [];
    }
    
    return [];
  } catch (error) {
    console.error("[shopify] Error fetching webhooks:", error);
    return [];
  }
}
