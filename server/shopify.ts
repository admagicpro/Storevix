const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Validate Shopify credentials by making a simple API call
 * Returns { valid: boolean, error?: string }
 */
export async function validateShopifyCredentials(storeUrl: string, accessToken: string): Promise<{ valid: boolean; error?: string; shopName?: string }> {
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
      const data = await response.json();
      const shopName = data.shop?.name || null;
      return { valid: true, shopName };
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

/**
 * Fetch shop info (name, etc) from Shopify API
 */
export async function fetchShopifyShopInfo(storeUrl: string, accessToken: string): Promise<{ name: string | null; domain: string | null }> {
  try {
    const cleanUrl = normalizeStoreUrl(storeUrl);
    const response = await fetch(`https://${cleanUrl}/admin/api/2024-10/shop.json`, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      const data = await response.json();
      return {
        name: data.shop?.name || null,
        domain: data.shop?.domain || null
      };
    }
    return { name: null, domain: null };
  } catch (error) {
    console.error("Error fetching Shopify shop info:", error);
    return { name: null, domain: null };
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

// REST API method for fetching orders - works with manual access tokens
// This is the original method that was working before GraphQL migration
export async function fetchShopifyOrdersREST(storeUrl: string, accessToken: string) {
  let allOrders: any[] = [];
  let pageCount = 0;
  
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  
  // Fetch orders from the last 5 years to get full history
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const createdAtMin = fiveYearsAgo.toISOString();
  
  try {
    let pageInfo: string | null = null;
    let hasNextPage = true;
    
    while (hasNextPage) {
      let url = `https://${cleanStoreUrl}/admin/api/2024-10/orders.json?status=any&limit=250&created_at_min=${createdAtMin}`;
      
      if (pageInfo) {
        url = pageInfo;
      }
      
      const response = await fetchWithRateLimit(url, {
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
      
      // Log progress every 10 pages
      if (pageCount % 10 === 0) {
        console.log(`[shopify] REST: Fetched ${allOrders.length} orders so far (${pageCount} pages)...`);
      }
      
      // Check for next page using Link header
      const linkHeader = response.headers.get('Link');
      if (linkHeader) {
        const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
        if (nextMatch) {
          pageInfo = nextMatch[1];
        } else {
          hasNextPage = false;
        }
      } else {
        hasNextPage = false;
      }
      
      if (hasNextPage) {
        await delay(200);
      }
    }

    console.log(`[shopify] REST: Completed: fetched ${allOrders.length} total orders in ${pageCount} pages`);
    return allOrders;
  } catch (error) {
    console.error("Failed to fetch orders from Shopify REST API:", error);
    throw error;
  }
}

// Streaming REST API method - processes orders page by page to avoid memory exhaustion
// This is the memory-efficient version that processes each page immediately
// Orders are fetched NEWEST FIRST for faster revenue visibility
// Supports incremental sync via updatedAtMin option
export async function fetchShopifyOrdersRESTStreaming(
  storeUrl: string, 
  accessToken: string,
  onPageFetched: (orders: any[], pageNum: number, totalSoFar: number) => Promise<void>,
  options?: { newestFirst?: boolean; daysLimit?: number; updatedAtMin?: Date }
): Promise<{ totalOrders: number; totalPages: number }> {
  let totalOrders = 0;
  let pageCount = 0;
  
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  
  // Default: fetch last 5 years of history, newest first for faster revenue visibility
  const newestFirst = options?.newestFirst !== false; // Default true
  const daysLimit = options?.daysLimit;
  const updatedAtMin = options?.updatedAtMin;
  
  let dateFilter = '';
  
  // Flag to track if we're doing incremental sync
  let isIncrementalSync = false;
  
  // INCREMENTAL SYNC: If updatedAtMin provided and valid, only fetch orders updated since then
  // This dramatically reduces data transfer on subsequent syncs
  // Note: updatedAtMin is already validated in caller, just check it exists
  if (updatedAtMin && !isNaN(updatedAtMin.getTime())) {
    // Use updated_at_min to get orders that changed since last sync
    // Add 5 minute buffer to catch orders that arrive during sync window
    // (1 second was too short - orders arriving during sync were being missed)
    const bufferDate = new Date(updatedAtMin.getTime() - 5 * 60 * 1000);
    dateFilter = `&updated_at_min=${bufferDate.toISOString()}`;
    isIncrementalSync = true;
    console.log(`[shopify] Incremental sync: fetching orders updated since ${bufferDate.toISOString()} (5-min buffer)`);
  } else if (daysLimit) {
    const limitDate = new Date();
    limitDate.setDate(limitDate.getDate() - daysLimit);
    dateFilter = `&created_at_min=${limitDate.toISOString()}`;
  } else {
    const fiveYearsAgo = new Date();
    fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
    dateFilter = `&created_at_min=${fiveYearsAgo.toISOString()}`;
  }
  
  // Order parameter: use updated_at for incremental sync, created_at for full sync
  // This ensures consistent pagination with the filter used
  const orderParam = isIncrementalSync 
    ? '&order=updated_at desc' 
    : (newestFirst ? '&order=created_at desc' : '&order=created_at asc');
  
  try {
    let pageInfo: string | null = null;
    let hasNextPage = true;
    
    while (hasNextPage) {
      let url = `https://${cleanStoreUrl}/admin/api/2024-10/orders.json?status=any&limit=250${dateFilter}${orderParam}`;
      
      if (pageInfo) {
        url = pageInfo;
      }
      
      const response = await fetchWithRateLimit(url, {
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
      totalOrders += orders.length;
      pageCount++;
      
      // Process this page immediately - memory efficient
      await onPageFetched(orders, pageCount, totalOrders);
      
      // Log progress every 10 pages
      if (pageCount % 10 === 0) {
        console.log(`[shopify] REST Streaming: Processed ${totalOrders} orders (${pageCount} pages)...`);
      }
      
      // Check for next page using Link header
      const linkHeader = response.headers.get('Link');
      if (linkHeader) {
        const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
        if (nextMatch) {
          pageInfo = nextMatch[1];
        } else {
          hasNextPage = false;
        }
      } else {
        hasNextPage = false;
      }
      
      if (hasNextPage) {
        await delay(200);
      }
    }

    console.log(`[shopify] REST Streaming: Completed: processed ${totalOrders} total orders in ${pageCount} pages`);
    return { totalOrders, totalPages: pageCount };
  } catch (error) {
    console.error("Failed to fetch orders from Shopify REST API (streaming):", error);
    throw error;
  }
}

// GraphQL API method for fetching orders - required for Shopify app approval
// Use this only for OAuth-connected stores that require GraphQL
export async function fetchShopifyOrdersGraphQL(storeUrl: string, accessToken: string) {
  let allOrders: any[] = [];
  let pageCount = 0;
  
  // Normalize the store URL to avoid double protocol issues
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  const graphqlUrl = `https://${cleanStoreUrl}/admin/api/2024-10/graphql.json`;
  
  // Fetch orders from the last 5 years to get full history
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const createdAtMin = fiveYearsAgo.toISOString();
  
  // GraphQL query for orders - NO protected customer data (customer, shippingAddress, billingAddress)
  // Customer/address data will be fetched from courier shipping gateways instead
  const ordersQuery = `
    query GetOrders($first: Int!, $after: String, $query: String) {
      orders(first: $first, after: $after, query: $query) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            name
            createdAt
            processedAt
            cancelledAt
            cancelReason
            displayFinancialStatus
            displayFulfillmentStatus
            note
            tags
            totalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            subtotalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            totalShippingPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            totalDiscountsSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            totalTaxSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            currentTotalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            totalRefundedSet {
              shopMoney {
                amount
                currencyCode
              }
            }
            lineItems(first: 50) {
              edges {
                node {
                  id
                  title
                  quantity
                  sku
                  variantTitle
                  originalUnitPriceSet {
                    shopMoney {
                      amount
                    }
                  }
                  discountedUnitPriceSet {
                    shopMoney {
                      amount
                    }
                  }
                  product {
                    id
                  }
                  variant {
                    id
                  }
                  image {
                    url
                  }
                }
              }
            }
            fulfillments {
              id
              status
              createdAt
              updatedAt
              trackingInfo {
                number
                url
                company
              }
              fulfillmentLineItems(first: 50) {
                edges {
                  node {
                    lineItem {
                      id
                    }
                    quantity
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
    let hasNextPage = true;
    let cursor: string | null = null;
    
    while (hasNextPage) {
      const variables: any = { 
        first: 100,
        query: `created_at:>='${createdAtMin}'`
      };
      if (cursor) {
        variables.after = cursor;
      }
      
      const response = await fetchWithRateLimit(graphqlUrl, {
        method: 'POST',
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: ordersQuery, variables }),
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
        const errorMessage = result.errors[0]?.message || 'Unknown error';
        // Check for protected customer data access error
        if (errorMessage.includes('not approved to access') || errorMessage.includes('protected-customer-data')) {
          throw new Error(`Protected customer data access required. Please enable "Protected customer data" in your Shopify Partner Dashboard app settings, then click "Reconnect" in Integrations to refresh permissions.`);
        }
        throw new Error(`Shopify GraphQL error: ${errorMessage}`);
      }
      
      const ordersData = result.data?.orders;
      if (!ordersData) {
        break;
      }
      
      // Transform GraphQL response to match REST format for compatibility
      const orders = ordersData.edges.map((edge: any) => {
        const node = edge.node;
        // Extract numeric ID from GraphQL global ID (gid://shopify/Order/123456)
        const orderId = node.id.replace('gid://shopify/Order/', '');
        
        return {
          id: orderId,
          name: node.name,
          // Customer data now fetched from courier shipping gateways, not Shopify
          email: null,
          phone: null,
          created_at: node.createdAt,
          processed_at: node.processedAt,
          cancelled_at: node.cancelledAt,
          cancel_reason: node.cancelReason,
          financial_status: node.displayFinancialStatus?.toLowerCase(),
          fulfillment_status: node.displayFulfillmentStatus?.toLowerCase(),
          note: node.note,
          tags: node.tags?.join(', '),
          total_price: node.totalPriceSet?.shopMoney?.amount,
          subtotal_price: node.subtotalPriceSet?.shopMoney?.amount,
          total_shipping_price_set: {
            shop_money: {
              amount: node.totalShippingPriceSet?.shopMoney?.amount,
              currency_code: node.totalShippingPriceSet?.shopMoney?.currencyCode
            }
          },
          total_discounts: node.totalDiscountsSet?.shopMoney?.amount,
          total_tax: node.totalTaxSet?.shopMoney?.amount,
          current_total_price: node.currentTotalPriceSet?.shopMoney?.amount,
          total_refunded: node.totalRefundedSet?.shopMoney?.amount,
          currency: node.totalPriceSet?.shopMoney?.currencyCode,
          // Customer and address data now fetched from courier shipping gateways
          customer: null,
          shipping_address: null,
          billing_address: null,
          line_items: node.lineItems.edges.map((itemEdge: any) => {
            const item = itemEdge.node;
            return {
              id: item.id.replace('gid://shopify/LineItem/', ''),
              title: item.title,
              quantity: item.quantity,
              sku: item.sku,
              variant_title: item.variantTitle,
              price: item.originalUnitPriceSet?.shopMoney?.amount,
              product_id: item.product?.id?.replace('gid://shopify/Product/', ''),
              variant_id: item.variant?.id?.replace('gid://shopify/ProductVariant/', ''),
              image: item.image ? { src: item.image.url } : null
            };
          }),
          fulfillments: node.fulfillments.map((f: any) => ({
            id: f.id.replace('gid://shopify/Fulfillment/', ''),
            status: f.status?.toLowerCase(),
            created_at: f.createdAt,
            updated_at: f.updatedAt,
            tracking_number: f.trackingInfo?.[0]?.number,
            tracking_url: f.trackingInfo?.[0]?.url,
            tracking_company: f.trackingInfo?.[0]?.company,
            line_items: f.fulfillmentLineItems.edges.map((fli: any) => ({
              id: fli.node.lineItem.id.replace('gid://shopify/LineItem/', ''),
              quantity: fli.node.quantity
            }))
          }))
        };
      });
      
      allOrders = allOrders.concat(orders);
      pageCount++;
      
      // Log progress every 10 pages (1000 orders)
      if (pageCount % 10 === 0) {
        console.log(`[shopify] Fetched ${allOrders.length} orders so far (${pageCount} pages)...`);
      }
      
      hasNextPage = ordersData.pageInfo.hasNextPage;
      cursor = ordersData.pageInfo.endCursor;
      
      if (hasNextPage) {
        // Small delay to avoid rate limiting
        await delay(200);
      }
    }

    console.log(`[shopify] Completed: fetched ${allOrders.length} total orders via GraphQL in ${pageCount} pages`);
    return allOrders;
  } catch (error) {
    console.error("Failed to fetch from Shopify:", error);
    throw error;
  }
}

// Main function - uses REST API by default (works with manual tokens)
// Use useGraphQL=true only for OAuth-connected stores that require GraphQL for app approval
export async function fetchShopifyOrders(storeUrl: string, accessToken: string, useGraphQL: boolean = false) {
  if (useGraphQL) {
    console.log("[shopify] Using GraphQL API for orders fetch");
    return fetchShopifyOrdersGraphQL(storeUrl, accessToken);
  }
  console.log("[shopify] Using REST API for orders fetch");
  return fetchShopifyOrdersREST(storeUrl, accessToken);
}

// Fetch specific orders by order number (name) - used for gap filling
// Shopify REST API supports searching by order name (e.g., "#1001")
export async function fetchShopifyOrderByNumber(
  storeUrl: string,
  accessToken: string,
  orderNumber: number
): Promise<any | null> {
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  
  try {
    // Shopify's name field includes the order prefix (e.g., "#1001")
    // URL-encode the # symbol as %23 for the API request
    const orderName = encodeURIComponent(`#${orderNumber}`);
    const url = `https://${cleanStoreUrl}/admin/api/2024-10/orders.json?status=any&name=${orderName}&limit=5`;
    
    const response = await fetchWithRateLimit(url, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      console.log(`[shopify] Failed to fetch order #${orderNumber}: ${response.statusText}`);
      return null;
    }

    const data = await response.json();
    const orders = data.orders || [];
    
    // Find the exact match (order name might be "#1001" or just "1001")
    const matchingOrder = orders.find((o: any) => {
      const orderName = o.name || o.order_number?.toString() || '';
      const numericPart = orderName.replace(/[^0-9]/g, '');
      return parseInt(numericPart, 10) === orderNumber;
    });
    
    return matchingOrder || null;
  } catch (error) {
    console.log(`[shopify] Error fetching order #${orderNumber}:`, error);
    return null;
  }
}

// Fetch multiple orders by order numbers (batch gap filling)
export async function fetchShopifyOrdersByNumbers(
  storeUrl: string,
  accessToken: string,
  orderNumbers: number[],
  onOrderFetched?: (order: any, orderNum: number, index: number, total: number) => Promise<void>
): Promise<{ fetched: number; notFound: number }> {
  let fetched = 0;
  let notFound = 0;
  
  console.log(`[shopify] Gap fill: Fetching ${orderNumbers.length} missing orders...`);
  
  for (let i = 0; i < orderNumbers.length; i++) {
    const orderNum = orderNumbers[i];
    const order = await fetchShopifyOrderByNumber(storeUrl, accessToken, orderNum);
    
    if (order) {
      fetched++;
      if (onOrderFetched) {
        await onOrderFetched(order, orderNum, i, orderNumbers.length);
      }
    } else {
      notFound++;
      // Order might not exist (deleted, draft, etc.) - this is normal
    }
    
    // Rate limit: small delay between requests
    if (i < orderNumbers.length - 1) {
      await delay(100);
    }
  }
  
  console.log(`[shopify] Gap fill complete: ${fetched} fetched, ${notFound} not found`);
  return { fetched, notFound };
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
                  price
                  compareAtPrice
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
            price: varEdge.node.price || "0",
            compare_at_price: varEdge.node.compareAtPrice || null,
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
  status: string | any,
  sellingPrice: number,
  cogs: number,
  shippingCost: number,
  adCost: number
): number {
  // Defensive check: ensure status is a string before calling toLowerCase
  const statusStr = typeof status === 'string' ? status : 'pending';
  const statusLower = statusStr.toLowerCase();
  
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
  status: string | any,
  shippingCost: number,
  adCost: number
): number {
  // Defensive check: ensure status is a string before calling toLowerCase
  const statusStr = typeof status === 'string' ? status : 'pending';
  const statusLower = statusStr.toLowerCase();
  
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
  
  // Calculate total refunds using multiple methods for accuracy
  let totalRefunds = 0;
  
  // Method 1: Use totalRefundedSet from GraphQL (most reliable - direct from Shopify)
  const totalRefundedFromApi = parseFloat(order.total_refunded || "0");
  if (totalRefundedFromApi > 0) {
    totalRefunds = totalRefundedFromApi;
    console.log(`[shopify:refund] Order ${order.name}: Refund from totalRefundedSet: ₹${totalRefunds}`);
  }
  
  // Method 2: Calculate from total_price - current_total_price (fallback)
  if (totalRefunds === 0) {
    const currentTotalPrice = parseFloat(order.current_total_price || "0");
    const totalPrice = parseFloat(order.total_price || "0");
    if (currentTotalPrice > 0 && totalPrice > currentTotalPrice) {
      totalRefunds = totalPrice - currentTotalPrice;
      console.log(`[shopify:refund] Order ${order.name}: Refund via price diff: ₹${totalPrice} - ₹${currentTotalPrice} = ₹${totalRefunds}`);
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
    // When the order was cancelled/refunded (for returns calculation by date)
    cancelledAt: order.cancelled_at ? new Date(order.cancelled_at) : null,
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
  // Order & Fulfillment webhooks for real-time sync
  // GDPR compliance webhooks (mandatory for Shopify App Store)
  const webhookTopics = [
    // Order webhooks
    { topic: "orders/create", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/create` },
    { topic: "orders/updated", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/updated` },
    { topic: "orders/cancelled", address: `${webhookBaseUrl}/api/webhooks/shopify/orders/cancelled` },
    // Fulfillment webhooks
    { topic: "fulfillments/create", address: `${webhookBaseUrl}/api/webhooks/shopify/fulfillments` },
    { topic: "fulfillments/update", address: `${webhookBaseUrl}/api/webhooks/shopify/fulfillments` },
    // Mandatory GDPR compliance webhooks (required for Shopify App Store)
    { topic: "customers/data_request", address: `${webhookBaseUrl}/api/webhooks/shopify/gdpr` },
    { topic: "customers/redact", address: `${webhookBaseUrl}/api/webhooks/shopify/gdpr` },
    { topic: "shop/redact", address: `${webhookBaseUrl}/api/webhooks/shopify/gdpr` },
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

/**
 * Backfill cancelled_at dates for historical cancelled orders
 * This fetches cancelled orders from Shopify and updates only the cancelled_at field
 * for orders that are missing this information in our database
 */
export async function backfillCancelledAtDates(
  storeUrl: string,
  accessToken: string,
  onProgress?: (processed: number, updated: number, total: number) => void
): Promise<{ processed: number; updated: number; errors: number }> {
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  const graphqlUrl = `https://${cleanStoreUrl}/admin/api/2024-10/graphql.json`;
  
  // Simple query to fetch only cancelled orders with minimal data
  const cancelledOrdersQuery = `
    query GetCancelledOrders($first: Int!, $after: String) {
      orders(first: $first, after: $after, query: "status:cancelled") {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            name
            cancelledAt
          }
        }
      }
    }
  `;
  
  let cancelledOrders: Array<{ shopifyOrderId: string; orderNumber: string; cancelledAt: string }> = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  let pageCount = 0;
  
  console.log(`[backfill] Starting cancelled_at backfill for store: ${cleanStoreUrl}`);
  
  try {
    // Fetch all cancelled orders from Shopify
    while (hasNextPage) {
      const response = await fetchWithRateLimit(graphqlUrl, {
        method: "POST",
        headers: {
          "X-Shopify-Access-Token": accessToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: cancelledOrdersQuery,
          variables: {
            first: 100,
            after: cursor
          }
        }),
      });

      if (!response.ok) {
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const data = await response.json();
      
      if (data.errors) {
        console.error("[backfill] GraphQL errors:", data.errors);
        throw new Error(`GraphQL error: ${data.errors[0]?.message || 'Unknown error'}`);
      }

      const ordersData = data.data?.orders;
      if (!ordersData) {
        throw new Error("No orders data in response");
      }

      const orders = ordersData.edges.map((edge: any) => {
        const node = edge.node;
        // Extract numeric order ID from gid://shopify/Order/123456
        const shopifyOrderId = node.id.replace('gid://shopify/Order/', '');
        return {
          shopifyOrderId,
          orderNumber: node.name,
          cancelledAt: node.cancelledAt
        };
      }).filter((o: any) => o.cancelledAt); // Only include orders with cancelledAt set

      cancelledOrders = cancelledOrders.concat(orders);
      pageCount++;
      
      if (pageCount % 10 === 0) {
        console.log(`[backfill] Fetched ${cancelledOrders.length} cancelled orders so far (${pageCount} pages)...`);
      }
      
      hasNextPage = ordersData.pageInfo.hasNextPage;
      cursor = ordersData.pageInfo.endCursor;
      
      if (hasNextPage) {
        await delay(200); // Rate limiting
      }
    }

    console.log(`[backfill] Fetched ${cancelledOrders.length} total cancelled orders from Shopify`);
    
    return {
      processed: cancelledOrders.length,
      updated: 0, // Will be updated by the route handler after DB updates
      errors: 0
    };
  } catch (error) {
    console.error("[backfill] Error fetching cancelled orders:", error);
    throw error;
  }
}

/**
 * Fetch cancelled orders with their cancelledAt dates from Shopify
 * Returns an array of { shopifyOrderId, cancelledAt } for database update
 */
export async function fetchCancelledOrderDates(
  storeUrl: string,
  accessToken: string
): Promise<Array<{ shopifyOrderId: string; cancelledAt: string }>> {
  const cleanStoreUrl = normalizeStoreUrl(storeUrl);
  const graphqlUrl = `https://${cleanStoreUrl}/admin/api/2024-10/graphql.json`;
  
  const cancelledOrdersQuery = `
    query GetCancelledOrders($first: Int!, $after: String) {
      orders(first: $first, after: $after, query: "status:cancelled") {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            cancelledAt
          }
        }
      }
    }
  `;
  
  let cancelledOrders: Array<{ shopifyOrderId: string; cancelledAt: string }> = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  let pageCount = 0;
  
  console.log(`[backfill] Fetching cancelled order dates from Shopify: ${cleanStoreUrl}`);
  
  while (hasNextPage) {
    const response = await fetchWithRateLimit(graphqlUrl, {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: cancelledOrdersQuery,
        variables: { first: 100, after: cursor }
      }),
    });

    if (!response.ok) {
      throw new Error(`Shopify API error: ${response.statusText}`);
    }

    const data = await response.json();
    
    if (data.errors) {
      throw new Error(`GraphQL error: ${data.errors[0]?.message || 'Unknown error'}`);
    }

    const ordersData = data.data?.orders;
    if (!ordersData) break;

    const orders = ordersData.edges
      .map((edge: any) => ({
        shopifyOrderId: edge.node.id.replace('gid://shopify/Order/', ''),
        cancelledAt: edge.node.cancelledAt
      }))
      .filter((o: any) => o.cancelledAt);

    cancelledOrders = cancelledOrders.concat(orders);
    pageCount++;
    
    if (pageCount % 10 === 0) {
      console.log(`[backfill] Fetched ${cancelledOrders.length} cancelled orders (${pageCount} pages)...`);
    }
    
    hasNextPage = ordersData.pageInfo.hasNextPage;
    cursor = ordersData.pageInfo.endCursor;
    
    if (hasNextPage) await delay(200);
  }

  console.log(`[backfill] Total cancelled orders with dates: ${cancelledOrders.length}`);
  return cancelledOrders;
}
