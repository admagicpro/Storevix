import { storage } from "./storage";
import { fetchShopifyOrders, fetchShopifyOrdersRESTStreaming, fetchShopifyProducts, transformShopifyOrder, transformShopifyProduct, buildProductImageMap, fetchFulfillmentEvents, getStatusFromFulfillmentEvents, registerShopifyWebhooks, getShopifyWebhooks, fetchShopifyOrdersByNumbers } from "./shopify";
import { getDailyAdSpend } from "./meta-ads";
import { syncOrdersWithShiprocket } from "./shiprocket";
import { syncOrdersWithDelhivery } from "./delhivery";
import { syncOrdersWithExpressfly } from "./expressfly";
import { syncOrdersWithIThink } from "./ithinklogistics";
import { shouldSyncOrder, isFinalStatus, STATUS_SOURCE_PRIORITY, canOverrideStatus } from "./status-mapper";
import { broadcastNotification } from "./routes";

// Separate sync intervals for different data sources
const SHOPIFY_SYNC_INTERVAL = 15 * 60 * 1000; // 15 minutes (fallback, webhooks are primary)
const META_SYNC_INTERVAL = 30 * 60 * 1000; // 30 minutes (as per user requirements)
const COURIER_CHECK_INTERVAL = 60 * 1000; // Check every minute for 9 AM IST
const COURIER_SYNC_HOUR_IST = 9; // 9 AM IST
const MAX_CONCURRENT_STORES = 5; // Limit parallel store syncs to prevent DB connection exhaustion

// Simple concurrency limiter - processes items in batches to prevent overwhelming resources
async function runWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  processor: (item: T) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = [];
  
  // Process in batches of 'limit' size
  for (let i = 0; i < items.length; i += limit) {
    const batch = items.slice(i, i + limit);
    const batchResults = await Promise.allSettled(batch.map(processor));
    results.push(...batchResults);
  }
  
  return results;
}

export interface SyncProgress {
  storeId: number;
  phase: 'shopify' | 'courier' | 'meta' | 'complete';
  courier?: string;
  current: number;
  total: number;
  percentage: number;
  message: string;
}

function broadcastSyncProgress(progress: SyncProgress) {
  broadcastNotification('sync_progress', progress);
}

// Check if Shopify can override the existing status source
function canShopifyOverrideStatus(existingSource: string | null | undefined): boolean {
  return canOverrideStatus(existingSource, "shopify");
}
const FULL_HISTORY_MONTHS = 37; // Meta API allows up to 37 months of historical data

let syncInProgress = false;

// Sync Meta ad spend for a single ad account with specified date range
async function syncMetaAccountSpend(
  storeId: number, 
  accessToken: string, 
  adAccountId: string,
  startDateStr: string,
  endDateStr: string
): Promise<{ days: number; spend: number }> {
  const dailySpend = await getDailyAdSpend(
    accessToken,
    adAccountId,
    startDateStr,
    endDateStr
  );
  
  let totalSpend = 0;
  for (const day of dailySpend) {
    if (day.spend > 0) {
      await storage.upsertAdSpend({
        storeId,
        date: new Date(day.date),
        spend: day.spend.toString(),
        source: "meta",
        adAccountId: adAccountId,
      });
      totalSpend += day.spend;
    }
  }
  
  return { days: dailySpend.length, spend: totalSpend };
}

// Full historical sync for a specific ad account (37 months = Meta API limit)
// Called when user first connects or manually triggers full sync
export async function syncFullMetaHistory(
  storeId: number, 
  adAccountId?: string
): Promise<{ totalDays: number; totalSpend: number }> {
  console.log(`[sync] Starting FULL historical Meta sync for store ${storeId}${adAccountId ? ` account ${adAccountId}` : ' (all accounts)'}`);
  
  const connections = await storage.getMetaConnections(storeId);
  
  if (connections.length === 0) {
    console.log("[sync] No Meta connections found");
    return { totalDays: 0, totalSpend: 0 };
  }

  // Date range: 37 months back (Meta API limit) to today
  const endDate = new Date();
  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - FULL_HISTORY_MONTHS);
  
  const startDateStr = startDate.toISOString().split('T')[0];
  const endDateStr = endDate.toISOString().split('T')[0];
  
  console.log(`[sync] Full history date range: ${startDateStr} to ${endDateStr} (${FULL_HISTORY_MONTHS} months)`);
  
  let totalDays = 0;
  let totalSpend = 0;
  
  // Filter to specific account if provided
  const accountsToSync = adAccountId 
    ? connections.filter(c => c.adAccountId === adAccountId)
    : connections;
  
  for (const connection of accountsToSync) {
    if (!connection.accessToken || !connection.adAccountId) {
      continue;
    }
    
    try {
      // Update status to syncing
      await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
        status: "syncing",
      });
      
      const result = await syncMetaAccountSpend(
        storeId,
        connection.accessToken,
        connection.adAccountId,
        startDateStr,
        endDateStr
      );
      
      totalDays += result.days;
      totalSpend += result.spend;
      
      // Update connection with success status
      await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
        lastSyncedAt: new Date(),
        status: "connected",
      });
      
      console.log(`[sync] Full history: Synced ${result.days} days, ₹${result.spend.toFixed(2)} from account ${connection.adAccountId}`);
    } catch (error) {
      console.error(`[sync] Error in full history sync for account ${connection.adAccountId}:`, error);
      // Keep status as active - sync can be retried, connection is still valid
      await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
        status: "active",
        lastSyncedAt: new Date(),
      });
    }
  }
  
  // Compute monthly aggregations
  await storage.computeMonthlyAdSpend(storeId);
  
  // Recalculate ad attribution for orders in the synced date range
  console.log(`[sync] Recalculating ad attribution for orders...`);
  const attributionResult = await storage.recalculateDailyAdAttribution(storeId, startDate, endDate);
  console.log(`[sync] Ad attribution updated: ${attributionResult.ordersUpdated} orders across ${attributionResult.datesProcessed} days`);
  
  console.log(`[sync] Full history sync complete: ${totalDays} total days, ₹${totalSpend.toFixed(2)} total spend`);
  
  return { totalDays, totalSpend };
}

// Helper to apply courier updates to database with statusSource
// STATUS LOCKING: When status is Delivered/RTO from shipping_api, order is finalized forever
async function applyCourierUpdates(
  updates: Array<{ orderId: number; status: string; awb?: string }>,
  source: string
): Promise<number> {
  let applied = 0;
  for (const update of updates) {
    try {
      const statusLower = update.status.toLowerCase();
      const isFinalStatus = statusLower === "delivered" || statusLower === "rto";
      
      const updateData: any = {
        status: update.status,
        statusSource: "shipping_api", // Normalize all courier sources to shipping_api
        trackingNumber: update.awb || undefined,
        lastSyncedAt: new Date(),
      };
      
      // Lock order when reaching final status from shipping provider
      if (isFinalStatus) {
        updateData.isFinal = true;
        updateData.finalStatusSource = "shipping_api";
      }
      
      await storage.updateOrder(update.orderId, updateData);
      applied++;
    } catch (error) {
      console.error(`[sync] Failed to apply update for order ${update.orderId}:`, error);
    }
  }
  return applied;
}

// Sync courier delivery statuses for a store (Shiprocket, Delhivery, ExpressFly, iThink)
// Exported so it can be called from routes after integration connects
// OPTIMIZATION: Skip finalized orders (is_final=true) - they never need courier updates
export async function syncCourierStatuses(store: any): Promise<void> {
  try {
    // Get orders with tracking numbers that need status updates
    const ordersWithTracking = await storage.getOrdersWithTrackingNumber(store.id);
    
    // Smart sync: Only sync orders that need updates
    // - Skip finalized orders (is_final=true) - already have final status
    // - EXCEPTION: auto_aged orders can be updated by courier APIs (they were auto-finalized due to age)
    // - Skip orders with final status (Delivered/RTO) from courier/CSV sources
    // - Always sync orders with Shopify-only status (need courier verification)
    const ordersToSync = ordersWithTracking.filter(o => {
      // OPTIMIZATION: Skip finalized orders first (fastest check)
      // EXCEPTION: Allow auto_aged orders to be updated (they were auto-finalized due to age)
      const isFinal = (o as any).isFinal === true;
      const finalSource = ((o as any).finalStatusSource || "").toLowerCase();
      const isAutoAged = finalSource === "auto_aged";
      
      if (isFinal && !isAutoAged) return false;
      return shouldSyncOrder(o.status || "", o.statusSource);
    });
    
    const orderData = ordersToSync.map(o => ({
      id: o.id,
      trackingNumber: o.trackingNumber,
      orderNumber: o.orderNumber,
    }));
    
    // Count connected couriers for progress tracking
    const connectedCouriers: string[] = [];
    if (store.shiprocketToken && !(store.shiprocketTokenExpiresAt && new Date(store.shiprocketTokenExpiresAt) < new Date())) {
      connectedCouriers.push('Shiprocket');
    }
    if (store.delhiveryApiToken) connectedCouriers.push('Delhivery');
    if (store.expressflyToken && !(store.expressflyTokenExpiresAt && new Date(store.expressflyTokenExpiresAt) < new Date())) {
      connectedCouriers.push('ExpressFly');
    }
    if (store.ithinkAccessToken && store.ithinkSecretKey) connectedCouriers.push('iThink');
    
    let courierIndex = 0;
    const totalCouriers = connectedCouriers.length;
    
    // Sync with Shiprocket if connected (only orders with tracking numbers)
    if (store.shiprocketToken && orderData.length > 0) {
      const tokenExpired = store.shiprocketTokenExpiresAt && new Date(store.shiprocketTokenExpiresAt) < new Date();
      if (!tokenExpired) {
        courierIndex++;
        broadcastSyncProgress({
          storeId: store.id,
          phase: 'courier',
          courier: 'Shiprocket',
          current: courierIndex,
          total: totalCouriers,
          percentage: Math.round((courierIndex / totalCouriers) * 100),
          message: `Syncing Shiprocket (${courierIndex}/${totalCouriers})`,
        });
        
        try {
          const result = await syncOrdersWithShiprocket(store.shiprocketToken, orderData);
          if (result.updates.length > 0) {
            const applied = await applyCourierUpdates(result.updates, "shiprocket");
            console.log(`[sync] Shiprocket: Applied ${applied} status updates for store ${store.id}`);
          }
        } catch (error) {
          console.error(`[sync] Shiprocket sync error for store ${store.id}:`, error);
        }
      }
    }
    
    // Sync with Delhivery if connected (only orders with tracking numbers)
    if (store.delhiveryApiToken && orderData.length > 0) {
      courierIndex++;
      broadcastSyncProgress({
        storeId: store.id,
        phase: 'courier',
        courier: 'Delhivery',
        current: courierIndex,
        total: totalCouriers,
        percentage: Math.round((courierIndex / totalCouriers) * 100),
        message: `Syncing Delhivery (${courierIndex}/${totalCouriers})`,
      });
      
      try {
        const result = await syncOrdersWithDelhivery(store.delhiveryApiToken, orderData);
        if (result.updates.length > 0) {
          const applied = await applyCourierUpdates(result.updates, "delhivery");
          console.log(`[sync] Delhivery: Applied ${applied} status updates for store ${store.id}`);
        }
      } catch (error) {
        console.error(`[sync] Delhivery sync error for store ${store.id}:`, error);
      }
    }
    
    // Sync with ExpressFly if connected
    // ExpressFly needs ALL orders (including those without tracking) to discover AWBs by order number
    if (store.expressflyToken) {
      const tokenExpired = store.expressflyTokenExpiresAt && new Date(store.expressflyTokenExpiresAt) < new Date();
      if (!tokenExpired) {
        courierIndex++;
        broadcastSyncProgress({
          storeId: store.id,
          phase: 'courier',
          courier: 'ExpressFly',
          current: courierIndex,
          total: totalCouriers,
          percentage: Math.round((courierIndex / totalCouriers) * 100),
          message: `Syncing ExpressFly (${courierIndex}/${totalCouriers})`,
        });
        
        try {
          // Get ALL orders for this store (not just ones with tracking) for AWB discovery
          const allOrders = await storage.getOrders(store.id);
          const ordersForExpressFly = allOrders
            .filter(o => {
              // Smart sync: Only sync orders that need updates
              return shouldSyncOrder(o.status || "", o.statusSource);
            })
            .map(o => ({
              id: o.id,
              trackingNumber: o.trackingNumber,
              orderNumber: o.orderNumber,
            }));
          
          console.log(`[sync] ExpressFly: Syncing ${ordersForExpressFly.length} orders (${ordersForExpressFly.filter(o => o.trackingNumber).length} with AWB, ${ordersForExpressFly.filter(o => !o.trackingNumber).length} for discovery)`);
          
          if (ordersForExpressFly.length > 0) {
            const result = await syncOrdersWithExpressfly(store.expressflyToken, ordersForExpressFly);
            console.log(`[sync] ExpressFly result: synced=${result.synced}, discovered=${result.discovered}, failed=${result.failed}`);
            if (result.updates.length > 0) {
              const applied = await applyCourierUpdates(result.updates, "expressfly");
              console.log(`[sync] ExpressFly: Applied ${applied} status updates for store ${store.id}`);
            }
            if (result.errors.length > 0) {
              console.log(`[sync] ExpressFly errors: ${result.errors.slice(0, 3).join(', ')}${result.errors.length > 3 ? '...' : ''}`);
            }
          }
        } catch (error) {
          console.error(`[sync] ExpressFly sync error for store ${store.id}:`, error);
        }
      } else {
        console.log(`[sync] ExpressFly token expired for store ${store.id}`);
      }
    }
    
    // Sync with iThink if connected (only orders with tracking numbers)
    if (store.ithinkAccessToken && store.ithinkSecretKey && orderData.length > 0) {
      courierIndex++;
      broadcastSyncProgress({
        storeId: store.id,
        phase: 'courier',
        courier: 'iThink',
        current: courierIndex,
        total: totalCouriers,
        percentage: Math.round((courierIndex / totalCouriers) * 100),
        message: `Syncing iThink (${courierIndex}/${totalCouriers})`,
      });
      
      try {
        const result = await syncOrdersWithIThink(store.ithinkAccessToken, store.ithinkSecretKey, orderData);
        if (result.updates.length > 0) {
          const applied = await applyCourierUpdates(result.updates, "ithinklogistics");
          console.log(`[sync] iThink: Applied ${applied} status updates for store ${store.id}`);
        }
      } catch (error) {
        console.error(`[sync] iThink sync error for store ${store.id}:`, error);
      }
    }
    
    // Broadcast completion
    if (totalCouriers > 0) {
      broadcastSyncProgress({
        storeId: store.id,
        phase: 'complete',
        current: totalCouriers,
        total: totalCouriers,
        percentage: 100,
        message: 'Courier sync complete',
      });
    }
  } catch (error) {
    console.error(`[sync] Error syncing courier statuses for store ${store.id}:`, error);
  }
}

// Sync Shopify Fulfillment Events for orders without courier API data
// This is the fallback when no courier API has delivery status
// Optimized: Only processes max 50 orders per sync cycle to respect API limits
export async function syncShopifyFulfillmentEvents(store: any): Promise<{ updated: number; checked: number }> {
  let updated = 0;
  let checked = 0;
  
  const MAX_ORDERS_PER_SYNC = 50; // Limit to avoid API quota exhaustion
  const DELAY_BETWEEN_ORDERS_MS = 200; // Rate limiting
  
  try {
    if (!store.shopifyUrl || !store.shopifyAccessToken) {
      return { updated: 0, checked: 0 };
    }
    
    // Get orders that:
    // 1. Have "shopify" as status source (not updated by courier API or CSV)
    // 2. Haven't reached terminal status (Delivered, RTO, Cancelled)
    // 3. Have tracking number (fulfilled orders only)
    // 4. Are "In Transit" or "Pending" (orders needing status updates)
    const allOrders = await storage.getOrders(store.id);
    const ordersToCheck = allOrders.filter(o => {
      const status = o.status?.toLowerCase() || "";
      const source = o.statusSource || "shopify";
      const hasTracking = !!o.trackingNumber;
      
      // Only check:
      // - Orders with shopify source (not updated by courier API)
      // - Not in terminal status (Delivered, RTO, Cancelled)
      // - Have tracking (fulfilled)
      // - Status needs update (In Transit, Pending, Manifested, or unknown)
      const terminalStatuses = ["delivered", "rto", "cancelled"];
      const isNotTerminal = !terminalStatuses.includes(status);
      return source === "shopify" && isNotTerminal && hasTracking;
    });
    
    if (ordersToCheck.length === 0) {
      return { updated: 0, checked: 0 };
    }
    
    // Limit to max orders per sync to avoid API quota issues
    const ordersToProcess = ordersToCheck.slice(0, MAX_ORDERS_PER_SYNC);
    const remaining = ordersToCheck.length - ordersToProcess.length;
    
    console.log(`[sync] Shopify fulfillment events: Checking ${ordersToProcess.length}/${ordersToCheck.length} orders (${remaining} deferred)`);
    
    for (const order of ordersToProcess) {
      checked++;
      
      try {
        const orderId = order.orderId;
        
        // Fetch fulfillments for the order to get fulfillment IDs
        const fulfillmentsUrl = `https://${store.shopifyUrl}/admin/api/2024-10/orders/${orderId}/fulfillments.json`;
        const response = await fetch(fulfillmentsUrl, {
          headers: {
            "X-Shopify-Access-Token": store.shopifyAccessToken,
            "Content-Type": "application/json",
          },
        });
        
        if (!response.ok) {
          continue;
        }
        
        const data = await response.json();
        const fulfillments = data.fulfillments || [];
        
        if (fulfillments.length === 0) {
          continue;
        }
        
        // Check only the most recent fulfillment for events (optimization)
        const latestFulfillment = fulfillments[fulfillments.length - 1];
        const events = await fetchFulfillmentEvents(
          store.shopifyUrl,
          store.shopifyAccessToken,
          orderId,
          latestFulfillment.id.toString()
        );
        
        const newStatus = getStatusFromFulfillmentEvents(events);
        
        if (newStatus && newStatus.toLowerCase() !== order.status.toLowerCase()) {
          await storage.updateOrder(order.id, {
            status: newStatus,
            statusSource: "shopify",
            statusUpdatedAt: new Date(),
          });
          updated++;
          console.log(`[sync] Fulfillment event: Order ${order.orderNumber} ${order.status} -> ${newStatus}`);
        }
        
        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_ORDERS_MS));
        
      } catch (error) {
        // Continue on individual order errors
        continue;
      }
    }
    
    if (updated > 0 || checked > 10) {
      console.log(`[sync] Shopify fulfillment events: ${updated} updates from ${checked} checked for store ${store.id}`);
    }
    
    return { updated, checked };
  } catch (error) {
    console.error(`[sync] Error syncing Shopify fulfillment events for store ${store.id}:`, error);
    return { updated, checked };
  }
}

// Incremental sync for regular background updates (last 90 days)
async function syncMetaAdSpend(storeId: number): Promise<void> {
  try {
    const connections = await storage.getMetaConnections(storeId);
    
    if (connections.length === 0) {
      return;
    }

    console.log(`[sync] Incremental Meta sync for ${connections.length} connected accounts`);
    
    // Get date range: last 90 days for incremental sync
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 90);
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];
    
    let totalSpendImported = 0;
    
    for (const connection of connections) {
      if (!connection.accessToken || !connection.adAccountId) {
        continue;
      }
      
      try {
        const result = await syncMetaAccountSpend(
          storeId,
          connection.accessToken,
          connection.adAccountId,
          startDateStr,
          endDateStr
        );
        
        totalSpendImported += result.spend;
        
        // Update last synced timestamp
        await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
          lastSyncedAt: new Date(),
        });
        
        console.log(`[sync] Synced ${result.days} days of ad spend from account ${connection.adAccountId}`);
      } catch (error) {
        console.error(`[sync] Error syncing Meta account ${connection.adAccountId}:`, error);
        // Don't change status - connection is still valid, just sync failed temporarily
      }
    }
    
    // Compute monthly aggregations
    await storage.computeMonthlyAdSpend(storeId);
    console.log(`[sync] Computed monthly ad spend aggregations. Total imported: ₹${totalSpendImported.toFixed(2)}`);
    
  } catch (error) {
    console.error("[sync] Error syncing Meta ad spend:", error);
  }
}

// Sync a single store - used when an integration is first connected
// This does a full sync: Shopify orders + products, courier statuses, and Meta ads
export async function syncSingleStore(storeId: number): Promise<void> {
  const store = await storage.getStore(storeId);
  if (!store) {
    console.log(`[sync] Store ${storeId} not found`);
    return;
  }
  
  console.log(`[sync] Starting single store sync for: ${store.name} (ID: ${storeId})`);
  
  try {
    // If Shopify is connected, sync orders and products
    if (store.shopifyAccessToken && store.shopifyUrl) {
      // Clean up demo data if it exists
      const demoOrdersDeleted = await storage.deleteDemoOrders(storeId);
      const demoProductsDeleted = await storage.deleteDemoProducts(storeId);
      if (demoOrdersDeleted > 0 || demoProductsDeleted > 0) {
        console.log(`[sync] Cleaned up ${demoOrdersDeleted} demo orders and ${demoProductsDeleted} demo products`);
      }

      // Fetch products for image mapping and sync products to database
      const shopifyProducts = await fetchShopifyProducts(store.shopifyUrl, store.shopifyAccessToken);
      const imageMap = buildProductImageMap(shopifyProducts);
      console.log(`[sync] Built image map with ${imageMap.size} product images`);
      
      // Sync products to database with image URLs
      let productSyncedCount = 0;
      let productUpdatedCount = 0;
      for (const shopifyProduct of shopifyProducts) {
        const transformedProduct = transformShopifyProduct(shopifyProduct, storeId);
        const existingProduct = await storage.getProductByProductId(storeId, transformedProduct.productId);
        if (existingProduct) {
          // Update product but preserve existing COGS
          await storage.updateProduct(existingProduct.id, { 
            ...transformedProduct, 
            cogs: existingProduct.cogs 
          });
          productUpdatedCount++;
        } else {
          await storage.createProduct(transformedProduct as any);
          productSyncedCount++;
        }
      }
      console.log(`[sync] Products: ${productSyncedCount} new, ${productUpdatedCount} updated`);

      // Fetch orders
      const shopifyOrders = await fetchShopifyOrders(store.shopifyUrl, store.shopifyAccessToken);
      console.log(`[sync] Fetched ${shopifyOrders.length} orders from Shopify`);

      // Get cost settings
      const costSettings = await storage.getCostSettings(storeId);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(costSettings?.fixedShippingCost || "0");
      const manualAdSpend = parseFloat(costSettings?.manualAdSpend || "0");

      let syncedCount = 0;
      let updatedCount = 0;

      for (const shopifyOrder of shopifyOrders) {
        const existingOrder = await storage.getOrderByOrderId(storeId, shopifyOrder.id.toString());
        const transformedOrder = transformShopifyOrder(shopifyOrder, storeId, imageMap);
        
        const sellingPrice = parseFloat(transformedOrder.sellingPrice);
        const calculatedCogs = fallbackCogsType === "fixed" 
          ? fallbackCogs 
          : (sellingPrice * (fallbackCogs / 100));
        transformedOrder.cogs = calculatedCogs.toFixed(2);
        
        const shippingCost = fixedShippingCost > 0 
          ? fixedShippingCost 
          : parseFloat(transformedOrder.shippingCost || "0");
        transformedOrder.shippingCost = shippingCost.toFixed(2);
        
        const orderDate = new Date(transformedOrder.orderDate);
        const adSpendPerOrder = await storage.getAdCostForOrderDate(storeId, orderDate, manualAdSpend);
        transformedOrder.adCost = adSpendPerOrder.toFixed(2);
        
        const cogsValue = parseFloat(transformedOrder.cogs || "0");

        if (!existingOrder) {
          const status = transformedOrder.status.toLowerCase();
          if (status === "delivered") {
            transformedOrder.profit = (sellingPrice - cogsValue - shippingCost - adSpendPerOrder).toFixed(2);
          } else {
            transformedOrder.profit = "0";
          }
          await storage.createOrder(transformedOrder as any);
          syncedCount++;
        } else {
          const existingSource = existingOrder.statusSource || (existingOrder.statusFromCsv ? "csv_import" : "shopify");
          const canOverride = canShopifyOverrideStatus(existingSource);
          const existingStatus = existingOrder.status.toLowerCase();
          const isManualStatus = ["rto", "cancelled"].includes(existingStatus);
          
          if (!canOverride || isManualStatus) {
            await storage.updateOrder(existingOrder.id, { items: transformedOrder.items });
          } else {
            let finalStatus = existingStatus;
            const shopifyStatus = transformedOrder.status.toLowerCase();
            
            if (shopifyStatus === "rto") finalStatus = "rto";
            else if (shopifyStatus === "cancelled") finalStatus = "cancelled";
            else if (shopifyStatus === "delivered") finalStatus = "delivered";
            
            const orderProfit = finalStatus === "delivered" 
              ? (sellingPrice - cogsValue - shippingCost - adSpendPerOrder).toFixed(2)
              : "0";
            
            await storage.updateOrder(existingOrder.id, {
              items: transformedOrder.items,
              shippingCost: transformedOrder.shippingCost,
              adCost: transformedOrder.adCost,
              cogs: transformedOrder.cogs,
              status: finalStatus.charAt(0).toUpperCase() + finalStatus.slice(1),
              profit: orderProfit,
              statusSource: "shopify",
            });
          }
          updatedCount++;
        }
      }
      console.log(`[sync] Store ${store.name}: Synced ${syncedCount} new, updated ${updatedCount} existing orders`);
      
      // Update last synced timestamp for Shopify
      await storage.updateStore(storeId, { shopifyLastSyncedAt: new Date() } as any);
    }
    
    // Sync courier statuses
    await syncCourierStatuses(store);
    
    // Fallback: Sync Shopify fulfillment events for orders without courier data
    await syncShopifyFulfillmentEvents(store);
    
    // Sync Meta ad spend
    await syncMetaAdSpend(storeId);
    
    console.log(`[sync] Single store sync complete for: ${store.name}`);
  } catch (error) {
    console.error(`[sync] Error in single store sync for ${store.name}:`, error);
  }
}

export async function syncAllStores() {
  if (syncInProgress) {
    console.log("[sync] Sync already in progress, skipping...");
    return;
  }

  syncInProgress = true;
  console.log("[sync] Starting automatic order sync for all stores...");

  try {
    const stores = await storage.getStores();
    
    for (const store of stores) {
      if (!store.shopifyAccessToken || !store.shopifyUrl) {
        continue;
      }

      try {
        console.log(`[sync] Syncing orders for store: ${store.name} (ID: ${store.id})`);
        
        // First, clean up demo data if it exists
        const demoOrdersDeleted = await storage.deleteDemoOrders(store.id);
        const demoProductsDeleted = await storage.deleteDemoProducts(store.id);
        if (demoOrdersDeleted > 0 || demoProductsDeleted > 0) {
          console.log(`[sync] Cleaned up ${demoOrdersDeleted} demo orders and ${demoProductsDeleted} demo products`);
        }

        // Fetch products for image mapping and sync products to database
        const shopifyProducts = await fetchShopifyProducts(store.shopifyUrl, store.shopifyAccessToken);
        const imageMap = buildProductImageMap(shopifyProducts);
        console.log(`[sync] Built image map with ${imageMap.size} product images`);
        
        // Sync products to database with image URLs
        let productUpdatedCount = 0;
        for (const shopifyProduct of shopifyProducts) {
          const transformedProduct = transformShopifyProduct(shopifyProduct, store.id);
          const existingProduct = await storage.getProductByProductId(store.id, transformedProduct.productId);
          if (existingProduct) {
            // Update product but preserve existing COGS
            await storage.updateProduct(existingProduct.id, { 
              ...transformedProduct, 
              cogs: existingProduct.cogs 
            });
            productUpdatedCount++;
          } else {
            await storage.createProduct(transformedProduct as any);
            productUpdatedCount++;
          }
        }
        console.log(`[sync] Updated ${productUpdatedCount} products with images`);

        // Fetch orders
        const shopifyOrders = await fetchShopifyOrders(store.shopifyUrl, store.shopifyAccessToken);
        console.log(`[sync] Fetched ${shopifyOrders.length} orders from Shopify`);

        // Get cost settings for shipping, COGS fallback, and ad spend per order
        const costSettings = await storage.getCostSettings(store.id);
        const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
        const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
        const fixedShippingCost = parseFloat(costSettings?.fixedShippingCost || "0");
        const manualAdSpend = parseFloat(costSettings?.manualAdSpend || "0");

        let syncedCount = 0;
        let updatedCount = 0;

        for (const shopifyOrder of shopifyOrders) {
          const existingOrder = await storage.getOrderByOrderId(store.id, shopifyOrder.id.toString());
          const transformedOrder = transformShopifyOrder(shopifyOrder, store.id, imageMap);
          
          // Apply fallback COGS from cost settings
          // "fixed" = direct amount, "percentage" = percentage of selling price
          const sellingPrice = parseFloat(transformedOrder.sellingPrice);
          const calculatedCogs = fallbackCogsType === "fixed" 
            ? fallbackCogs 
            : (sellingPrice * (fallbackCogs / 100));
          transformedOrder.cogs = calculatedCogs.toFixed(2);
          
          // Use fixed shipping cost from settings if configured, otherwise keep Shopify's shipping
          const shippingCost = fixedShippingCost > 0 
            ? fixedShippingCost 
            : parseFloat(transformedOrder.shippingCost || "0");
          transformedOrder.shippingCost = shippingCost.toFixed(2);
          
          // Get ad cost: use monthly average from Meta if available, otherwise use manual fallback
          const orderDate = new Date(transformedOrder.orderDate);
          const adSpendPerOrder = await storage.getAdCostForOrderDate(store.id, orderDate, manualAdSpend);
          transformedOrder.adCost = adSpendPerOrder.toFixed(2);
          
          // COGS value from fallback calculation
          const cogsValue = parseFloat(transformedOrder.cogs || "0");

          if (!existingOrder) {
            // Calculate profit for new orders (includes COGS deduction)
            const status = transformedOrder.status.toLowerCase();
            if (status === "delivered") {
              transformedOrder.profit = (sellingPrice - cogsValue - shippingCost - adSpendPerOrder).toFixed(2);
            } else {
              transformedOrder.profit = "0";
            }
            await storage.createOrder(transformedOrder as any);
            syncedCount++;
          } else {
            // Smart status handling:
            // - PRIORITY: Check if existing order has status from a higher priority source
            // - Courier APIs (Shiprocket, Delhivery) > CSV Import > Shopify
            // - If higher priority source exists, only update images - preserve status and costs
            const existingStatus = existingOrder.status.toLowerCase();
            const newStatus = transformedOrder.status;
            
            // Check status source priority - if from integration or CSV, don't let Shopify override
            const existingSource = existingOrder.statusSource || (existingOrder.statusFromCsv ? "csv_import" : "shopify");
            const canOverride = canShopifyOverrideStatus(existingSource);
            
            // Manual statuses that should be preserved (from CSV imports)
            const manualStatuses = ["rto", "cancelled"];
            const isManualStatus = manualStatuses.includes(existingStatus);
            
            if (!canOverride || isManualStatus) {
              // Higher priority source OR manual status - only update images, preserve status and costs
              await storage.updateOrder(existingOrder.id, {
                items: transformedOrder.items,
              });
            } else {
              // Shopify can override - determine final status
              let finalStatus = existingStatus;
              const shopifyStatus = newStatus.toLowerCase();
              
              // RTO from Shopify always overrides (even if currently Delivered)
              if (shopifyStatus === "rto") {
                finalStatus = "rto";
              } else if (shopifyStatus === "cancelled") {
                finalStatus = "cancelled";
              } else if (shopifyStatus === "delivered") {
                finalStatus = "delivered";
              }
              
              // Calculate profit for delivered orders (includes COGS)
              const orderProfit = finalStatus === "delivered" 
                ? (sellingPrice - cogsValue - shippingCost - adSpendPerOrder).toFixed(2)
                : "0";
              
              await storage.updateOrder(existingOrder.id, {
                items: transformedOrder.items,
                shippingCost: transformedOrder.shippingCost,
                adCost: transformedOrder.adCost,
                cogs: transformedOrder.cogs,
                status: finalStatus.charAt(0).toUpperCase() + finalStatus.slice(1),
                profit: orderProfit,
                statusSource: "shopify",
              });
            }
            updatedCount++;
          }
        }

        console.log(`[sync] Store ${store.name}: Synced ${syncedCount} new, updated ${updatedCount} existing orders`);
        
        // Update last synced timestamp for Shopify
        await storage.updateStore(store.id, { shopifyLastSyncedAt: new Date() } as any);
        
        // Sync courier delivery statuses (Shiprocket, Delhivery, ExpressFly, iThink)
        await syncCourierStatuses(store);
        
        // Fallback: Sync Shopify fulfillment events for orders without courier data
        await syncShopifyFulfillmentEvents(store);
        
        // Sync Meta ad spend for this store (if Meta accounts are connected)
        await syncMetaAdSpend(store.id);
      } catch (error) {
        console.error(`[sync] Error syncing store ${store.name}:`, error);
      }
    }
    
    // Also sync stores that don't have Shopify but have courier integrations
    const allStores = await storage.getStores();
    for (const store of allStores) {
      // Skip stores we already processed (have Shopify)
      if (store.shopifyAccessToken && store.shopifyUrl) {
        continue;
      }
      
      // Check if store has any courier integrations
      const hasCourier = store.shiprocketToken || store.delhiveryApiToken || 
                         store.expressflyToken || (store.ithinkAccessToken && store.ithinkSecretKey);
      
      if (hasCourier) {
        try {
          console.log(`[sync] Syncing courier statuses for store: ${store.name} (ID: ${store.id})`);
          await syncCourierStatuses(store);
        } catch (error) {
          console.error(`[sync] Error syncing courier statuses for store ${store.name}:`, error);
        }
      }
    }
  } catch (error) {
    console.error("[sync] Error in sync service:", error);
  } finally {
    syncInProgress = false;
  }
}

// Separate sync functions for different data sources
let shopifySyncInProgress = false;
let metaSyncInProgress = false;
let courierSyncInProgress = false;
let lastCourierSyncDate: string | null = null;

// Sync only Shopify orders for all stores (15 min interval)
// OPTIMIZED: All stores sync in PARALLEL using Promise.allSettled
async function syncAllShopifyOrders() {
  if (shopifySyncInProgress) {
    console.log("[sync:shopify] Sync already in progress, skipping...");
    return;
  }

  shopifySyncInProgress = true;
  const startTime = Date.now();
  console.log("[sync:shopify] Starting PARALLEL Shopify orders sync for ALL stores...");

  try {
    const stores = await storage.getStores();
    
    // Filter to stores with Shopify connection
    const shopifyStores = stores.filter(s => s.shopifyAccessToken && s.shopifyUrl);
    
    // Sort stores: never-synced stores first (null = highest priority), then by oldest sync timestamp
    // This ensures new stores get their first sync without waiting behind fully-synced stores
    const sortedStores = shopifyStores.slice().sort((a, b) => {
      if (!a.shopifyLastSyncedAt && !b.shopifyLastSyncedAt) return 0;
      if (!a.shopifyLastSyncedAt) return -1; // a goes first (never synced)
      if (!b.shopifyLastSyncedAt) return 1;  // b goes first (never synced)
      return new Date(a.shopifyLastSyncedAt).getTime() - new Date(b.shopifyLastSyncedAt).getTime();
    });
    
    console.log(`[sync:shopify] Syncing ${sortedStores.length} stores in PARALLEL (5 at a time, sorted by staleness)`);
    
    // PARALLEL SYNC: Sync stores in parallel with concurrency limit to prevent DB exhaustion
    // Each store has its own Shopify API rate limits, so no conflict
    const results = await runWithConcurrencyLimit(
      sortedStores,
      MAX_CONCURRENT_STORES,
      async (store) => {
        try {
          await syncShopifyForStore(store);
          return { store: store.name, success: true };
        } catch (error) {
          console.error(`[sync:shopify] Error syncing store ${store.name}:`, error);
          return { store: store.name, success: false, error };
        }
      }
    );
    
    // Log results summary
    const successful = results.filter(r => r.status === 'fulfilled' && (r.value as any).success).length;
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !(r.value as any).success)).length;
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    
    console.log(`[sync:shopify] PARALLEL sync complete: ${successful}/${shopifyStores.length} stores succeeded, ${failed} failed, took ${elapsed}s`);
  } catch (error) {
    console.error("[sync:shopify] Error in Shopify sync:", error);
  } finally {
    shopifySyncInProgress = false;
  }
}

// Sync only Meta ad spend for all stores (30 min interval)
// OPTIMIZED: All stores sync in PARALLEL using Promise.allSettled
async function syncAllMetaAdSpend() {
  if (metaSyncInProgress) {
    console.log("[sync:meta] Sync already in progress, skipping...");
    return;
  }

  metaSyncInProgress = true;
  const startTime = Date.now();
  console.log("[sync:meta] Starting PARALLEL Meta ad spend sync for ALL stores...");

  try {
    const stores = await storage.getStores();
    
    // PARALLEL SYNC: Sync stores in parallel with concurrency limit to prevent DB exhaustion
    // Each store has its own Meta API credentials, so no conflict
    const results = await runWithConcurrencyLimit(
      stores,
      MAX_CONCURRENT_STORES,
      async (store) => {
        try {
          await syncMetaAdSpend(store.id);
          return { store: store.name, success: true };
        } catch (error) {
          console.error(`[sync:meta] Error syncing Meta for store ${store.name}:`, error);
          return { store: store.name, success: false, error };
        }
      }
    );
    
    // Log results summary
    const successful = results.filter(r => r.status === 'fulfilled' && (r.value as any).success).length;
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !(r.value as any).success)).length;
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    
    console.log(`[sync:meta] PARALLEL sync complete: ${successful}/${stores.length} stores, ${failed} failed, took ${elapsed}s`);
  } catch (error) {
    console.error("[sync:meta] Error in Meta sync:", error);
  } finally {
    metaSyncInProgress = false;
  }
}

// Sync only courier statuses for all stores (daily at 9 AM IST)
// OPTIMIZED: All stores sync in PARALLEL using Promise.allSettled
async function syncAllCourierStatuses() {
  if (courierSyncInProgress) {
    console.log("[sync:courier] Sync already in progress, skipping...");
    return;
  }

  courierSyncInProgress = true;
  const startTime = Date.now();
  console.log("[sync:courier] Starting PARALLEL courier status sync for ALL stores (daily 9 AM IST)...");

  try {
    const stores = await storage.getStores();
    
    // PARALLEL SYNC: Sync stores in parallel with concurrency limit to prevent DB exhaustion
    // Each store has its own courier API credentials, so no conflict
    const results = await runWithConcurrencyLimit(
      stores,
      MAX_CONCURRENT_STORES,
      async (store) => {
        try {
          // Check if store has any courier integrations
          const hasCourier = store.shiprocketToken || store.delhiveryApiToken || 
                             store.expressflyToken || (store.ithinkAccessToken && store.ithinkSecretKey);
          
          if (hasCourier) {
            console.log(`[sync:courier] Syncing courier statuses for store: ${store.name}`);
            await syncCourierStatuses(store);
          }
          
          // Also sync Shopify fulfillment events as fallback
          if (store.shopifyAccessToken && store.shopifyUrl) {
            await syncShopifyFulfillmentEvents(store);
          }
          
          return { store: store.name, success: true };
        } catch (error) {
          console.error(`[sync:courier] Error syncing courier for store ${store.name}:`, error);
          return { store: store.name, success: false, error };
        }
      }
    );
    
    // Log results summary
    const successful = results.filter(r => r.status === 'fulfilled' && (r.value as any).success).length;
    const failed = results.filter(r => r.status === 'rejected' || (r.status === 'fulfilled' && !(r.value as any).success)).length;
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    
    console.log(`[sync:courier] PARALLEL sync complete: ${successful}/${stores.length} stores, ${failed} failed, took ${elapsed}s`);
  } catch (error) {
    console.error("[sync:courier] Error in courier sync:", error);
  } finally {
    courierSyncInProgress = false;
  }
}

// Check if it's 9 AM IST and we haven't synced today
function checkAndRunCourierSync() {
  const now = new Date();
  // Convert to IST (UTC+5:30)
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istTime = new Date(now.getTime() + istOffset);
  const istHour = istTime.getUTCHours();
  const istMinute = istTime.getUTCMinutes();
  const todayDate = istTime.toISOString().split('T')[0];
  
  // Run at 9:00-9:01 AM IST if we haven't run today
  if (istHour === COURIER_SYNC_HOUR_IST && istMinute < 2 && lastCourierSyncDate !== todayDate) {
    console.log(`[sync:courier] It's 9 AM IST (${istTime.toISOString()}), starting daily courier sync...`);
    lastCourierSyncDate = todayDate;
    syncAllCourierStatuses();
  }
}

export function startSyncService() {
  console.log("[sync] Starting automatic sync service with new schedule:");
  console.log("  - Shopify orders: Every 15 minutes (webhooks are primary)");
  console.log("  - Meta ad spend: Every 30 minutes");
  console.log("  - Courier statuses: Daily at 9 AM IST");
  console.log("  - Auto-finalize: Orders older than 60 days (on startup)");
  
  // Auto-finalize old orders immediately on startup (reduces sync load by ~83%)
  storage.autoFinalizeOldOrders(60).then(result => {
    console.log(`[sync] Auto-finalized ${result.finalized} orders older than 60 days`);
    if (result.finalized > 0) {
      console.log(`[sync] Status breakdown:`, result.byStatus);
    }
  }).catch(err => {
    console.error("[sync] Error auto-finalizing old orders:", err);
  });
  
  // Initial Shopify sync after 30 seconds
  setTimeout(() => {
    console.log("[sync] Running initial Shopify sync...");
    syncAllShopifyOrders();
  }, 30000);
  
  // Initial Meta sync after 1 minute
  setTimeout(() => {
    console.log("[sync] Running initial Meta sync...");
    syncAllMetaAdSpend();
  }, 60000);
  
  // Shopify orders every 15 minutes
  setInterval(() => {
    syncAllShopifyOrders();
  }, SHOPIFY_SYNC_INTERVAL);
  
  // Meta ad spend every 2 hours
  setInterval(() => {
    syncAllMetaAdSpend();
  }, META_SYNC_INTERVAL);
  
  // Check for 9 AM IST every minute for courier sync
  setInterval(() => {
    checkAndRunCourierSync();
  }, COURIER_CHECK_INTERVAL);
  
  // Also check immediately in case server starts at 9 AM
  checkAndRunCourierSync();
}

// Auto-register webhooks for all stores that don't have them
export async function autoRegisterWebhooksForAllStores(): Promise<void> {
  const webhookBaseUrl = process.env.APP_URL || 'https://storevix.com';
  console.log(`[webhooks] Auto-registering webhooks for all stores (base URL: ${webhookBaseUrl})`);
  
  try {
    const stores = await storage.getStores();
    let registered = 0;
    let skipped = 0;
    let failed = 0;
    
    for (const store of stores) {
      // Skip stores without Shopify connection
      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        continue;
      }
      
      try {
        // Check if webhooks already exist
        const existingWebhooks = await getShopifyWebhooks(store.shopifyUrl, store.shopifyAccessToken);
        const ourWebhooks = existingWebhooks.filter((w: any) => 
          w.address.includes("/api/webhooks/shopify/")
        );
        
        // Only register if no webhooks exist
        if (ourWebhooks.length === 0) {
          console.log(`[webhooks] Registering webhooks for store ${store.id}: ${store.name}`);
          const result = await registerShopifyWebhooks(
            store.shopifyUrl,
            store.shopifyAccessToken,
            webhookBaseUrl
          );
          
          if (result.success) {
            registered++;
            console.log(`[webhooks] ✓ Registered ${result.registered.length} webhooks for store ${store.id}`);
          } else {
            failed++;
            console.warn(`[webhooks] ✗ Failed to register some webhooks for store ${store.id}:`, result.errors);
          }
        } else {
          skipped++;
        }
      } catch (err) {
        failed++;
        console.error(`[webhooks] Error processing store ${store.id}:`, err);
      }
    }
    
    console.log(`[webhooks] Auto-registration complete: ${registered} registered, ${skipped} already had webhooks, ${failed} failed`);
  } catch (error) {
    console.error("[webhooks] Error in auto-register:", error);
  }
}

// ============================================
// UNIFIED BACKGROUND SYNC FUNCTIONS
// ============================================

export type SyncType = "shopify" | "couriers" | "meta" | "all";

// Background sync function - runs asynchronously without blocking
export function triggerBackgroundSync(storeId: number, syncType: SyncType = "all"): void {
  // Fire and forget - don't await
  backgroundSyncStore(storeId, syncType).catch(error => {
    console.error(`[background-sync] Error for store ${storeId}:`, error);
  });
}

// Internal background sync implementation
async function backgroundSyncStore(storeId: number, syncType: SyncType): Promise<void> {
  console.log(`[background-sync] Starting ${syncType} sync for store ${storeId}`);
  
  const store = await storage.getStore(storeId);
  if (!store) {
    console.error(`[background-sync] Store ${storeId} not found`);
    return;
  }

  try {
    if (syncType === "shopify" || syncType === "all") {
      if (store.shopifyAccessToken && store.shopifyUrl) {
        console.log(`[background-sync] Syncing Shopify orders for store ${storeId}`);
        // Shopify sync would go here - reuse existing logic
        await syncShopifyForStore(store);
      }
    }

    if (syncType === "couriers" || syncType === "all") {
      console.log(`[background-sync] Syncing courier statuses for store ${storeId}`);
      await syncCourierStatuses(store);
    }

    if (syncType === "meta" || syncType === "all") {
      console.log(`[background-sync] Syncing Meta ad spend for store ${storeId}`);
      await syncMetaAdSpend(storeId);
    }

    console.log(`[background-sync] Completed ${syncType} sync for store ${storeId}`);
  } catch (error) {
    console.error(`[background-sync] Error during ${syncType} sync for store ${storeId}:`, error);
  }
}

// Shopify-specific sync helper - uses streaming to avoid memory exhaustion
// Processes orders page-by-page (250 at a time) instead of loading all into memory
// OPTIMIZATION: Skips finalized orders (is_final=true) to reduce sync time by 70-80%
// OPTIMIZATION: Uses incremental sync via updatedAtMin to only fetch changed orders
// Exported for manual sync endpoint
export async function syncShopifyForStore(store: any, options?: { fullSync?: boolean }): Promise<void> {
  if (!store.shopifyAccessToken || !store.shopifyUrl) return;

  try {
    // Fetch products first to build image map
    const products = await fetchShopifyProducts(store.shopifyUrl, store.shopifyAccessToken);
    const imageMap = buildProductImageMap(products);
    
    // Sync products to database (products are typically <1000, so this is fine)
    console.log(`[sync:shopify] Syncing ${products.length} products for store ${store.id}`);
    for (const product of products) {
      const transformed = transformShopifyProduct(product, store.id);
      await storage.createProduct({ ...transformed, storeId: store.id });
    }

    // OPTIMIZATION: Pre-fetch finalized order IDs to skip during sync
    // Finalized orders (Delivered/RTO from shipping_api) never need updates
    const finalizedOrderIds = await storage.getFinalizedOrderIds(store.id);
    const orderStats = await storage.getActiveOrdersCount(store.id);
    console.log(`[sync:shopify] Order optimization: ${orderStats.finalized} finalized (skipped), ${orderStats.active} active (syncing), ${orderStats.total} total`);

    // Get cost settings to apply to orders
    const costSettings = await storage.getCostSettings(store.id);
    const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
    const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
    const fixedShippingCost = parseFloat(costSettings?.fixedShippingCost || "0");
    const manualAdSpend = parseFloat(costSettings?.manualAdSpend || "0");
    console.log(`[sync:shopify] Cost settings: COGS=${fallbackCogs} (${fallbackCogsType}), Shipping=${fixedShippingCost}, AdSpend=${manualAdSpend}`);

    // Use streaming approach for orders - process each page as it's fetched
    // This avoids loading all 13k+ orders into memory at once
    let processedCount = 0;
    let newOrderCount = 0;
    let updatedOrderCount = 0;
    let skippedCount = 0;
    let finalizedSkipCount = 0;

    // SMART SYNC: Detect if we have gaps and need a full sync
    // Check the earliest order in the database for the last 90 days
    // If we're missing the beginning of the date range, do a full sync
    let updatedAtMin: Date | undefined = undefined;
    let forceFullSync = options?.fullSync || false;
    
    if (!forceFullSync) {
      // Get the earliest order date in our database
      const earliestOrderDate = await storage.getEarliestOrderTimestamp(store.id);
      const now = new Date();
      const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      
      // If we don't have orders from 90 days ago, or earliest is too recent, we might have gaps
      // Force a full sync to fill in missing orders
      if (!earliestOrderDate || earliestOrderDate > ninetyDaysAgo) {
        const daysMissing = earliestOrderDate 
          ? Math.floor((earliestOrderDate.getTime() - ninetyDaysAgo.getTime()) / (24 * 60 * 60 * 1000))
          : 90;
        
        if (daysMissing > 7) { // More than 7 days of potential gaps
          console.log(`[sync:shopify] GAP DETECTED for store ${store.id}: Missing ${daysMissing} days of history. Triggering FULL sync.`);
          forceFullSync = true;
        }
      }
      
      // Check order sequence for gaps - smarter than arbitrary count threshold
      // If order range is 1001-1050 but we only have 30 orders, there are gaps
      if (!forceFullSync) {
        const sequenceStats = await storage.getOrderSequenceStats(store.id);
        if (sequenceStats) {
          const expectedCount = sequenceStats.maxOrderNum - sequenceStats.minOrderNum + 1;
          const gapPercentage = ((expectedCount - sequenceStats.actualCount) / expectedCount) * 100;
          
          // If more than 20% of orders are missing from the sequence, trigger full sync
          if (gapPercentage > 20) {
            console.log(`[sync:shopify] SEQUENCE GAP DETECTED for store ${store.id}: Orders #${sequenceStats.minOrderNum}-#${sequenceStats.maxOrderNum} (expected ~${expectedCount}), but only have ${sequenceStats.actualCount}. Missing ${gapPercentage.toFixed(1)}%. Triggering FULL sync.`);
            forceFullSync = true;
          }
        }
      }
    }
    
    if (!forceFullSync) {
      // Get last sync timestamp for incremental update
      let lastSyncedAt: Date | null = null;
      if (store.shopifyLastSyncedAt) {
        const parsed = new Date(store.shopifyLastSyncedAt);
        if (!isNaN(parsed.getTime())) {
          lastSyncedAt = parsed;
        }
      }
      
      // Get latest order's timestamp from database
      const latestOrderTimestamp = await storage.getLatestOrderTimestamp(store.id);
      
      // Use the EARLIER of the two timestamps to catch any gaps
      // Then subtract 5-minute buffer to handle orders arriving during sync
      const SYNC_BUFFER_MS = 5 * 60 * 1000; // 5 minutes
      
      if (lastSyncedAt && latestOrderTimestamp) {
        const earlierTimestamp = lastSyncedAt < latestOrderTimestamp ? lastSyncedAt : latestOrderTimestamp;
        updatedAtMin = new Date(earlierTimestamp.getTime() - SYNC_BUFFER_MS);
        console.log(`[sync:shopify] INCREMENTAL sync for store ${store.id}: using earlier of lastSynced/latestOrder = ${updatedAtMin.toISOString()}`);
      } else if (lastSyncedAt) {
        updatedAtMin = new Date(lastSyncedAt.getTime() - SYNC_BUFFER_MS);
        console.log(`[sync:shopify] INCREMENTAL sync for store ${store.id}: using lastSyncedAt = ${updatedAtMin.toISOString()}`);
      } else if (latestOrderTimestamp) {
        updatedAtMin = new Date(latestOrderTimestamp.getTime() - SYNC_BUFFER_MS);
        console.log(`[sync:shopify] INCREMENTAL sync for store ${store.id}: using latestOrderTimestamp = ${updatedAtMin.toISOString()}`);
      } else {
        // No reference point, need full sync
        forceFullSync = true;
      }
    }
    
    if (forceFullSync || !updatedAtMin) {
      console.log(`[sync:shopify] FULL sync for store ${store.id}: ${options?.fullSync ? 'forced by user' : 'auto-detected gaps'}`);
      updatedAtMin = undefined; // Full sync - no date filter
    } else {
      console.log(`[sync:shopify] Fetching orders updated since ${updatedAtMin.toISOString()}`);
    }

    await fetchShopifyOrdersRESTStreaming(
      store.shopifyUrl,
      store.shopifyAccessToken,
      async (ordersPage, pageNum, totalSoFar) => {
        // Process this page of orders immediately
        for (const shopifyOrder of ordersPage) {
          try {
            const orderId = shopifyOrder.id.toString();
            
            // For finalized orders: update refund data AND cost settings, but skip status changes
            // This ensures cost settings are applied to all orders, even previously finalized ones
            if (finalizedOrderIds.has(orderId)) {
              const existing = await storage.getOrderByOrderId(store.id, orderId);
              if (existing) {
                const transformed = transformShopifyOrder(shopifyOrder, store.id, imageMap);
                
                // Calculate costs using current settings
                const sellingPrice = parseFloat(transformed.sellingPrice);
                const calculatedCogs = fallbackCogsType === "fixed" 
                  ? fallbackCogs 
                  : (sellingPrice * (fallbackCogs / 100));
                const shippingCost = fixedShippingCost > 0 
                  ? fixedShippingCost 
                  : parseFloat(transformed.shippingCost || "0");
                const orderDate = new Date(transformed.orderDate);
                const adCost = await storage.getAdCostForOrderDate(store.id, orderDate, manualAdSpend);
                
                // Calculate profit (for Delivered orders)
                const status = existing.status?.toLowerCase() || "";
                const profit = status === "delivered" 
                  ? (sellingPrice - calculatedCogs - shippingCost - adCost).toFixed(2)
                  : "0";
                
                // Check if any cost values changed
                const existingCogs = parseFloat(existing.cogs || "0");
                const existingShipping = parseFloat(existing.shippingCost || "0");
                const existingAd = parseFloat(existing.adCost || "0");
                const existingRefunds = parseFloat(existing.totalRefunds || "0");
                const newRefunds = parseFloat(transformed.totalRefunds || "0");
                
                const needsUpdate = 
                  Math.abs(calculatedCogs - existingCogs) > 0.01 ||
                  Math.abs(shippingCost - existingShipping) > 0.01 ||
                  Math.abs(adCost - existingAd) > 0.01 ||
                  Math.abs(newRefunds - existingRefunds) > 0.01;
                
                if (needsUpdate) {
                  await storage.updateOrder(existing.id, { 
                    cogs: calculatedCogs.toFixed(2),
                    shippingCost: shippingCost.toFixed(2),
                    adCost: adCost.toFixed(2),
                    profit: profit,
                    totalRefunds: transformed.totalRefunds
                  });
                  updatedOrderCount++;
                }
              }
              
              finalizedSkipCount++;
              continue; // Skip status updates - order status is finalized
            }
            
            // Query existing order from DB (efficient single lookup)
            const existing = await storage.getOrderByOrderId(store.id, orderId);
            
            // Check if we can update this order (based on status source priority)
            if (existing && !canShopifyOverrideStatus(existing.statusSource)) {
              skippedCount++;
              continue; // Skip - has higher priority source (CSV, courier, etc.)
            }

            const transformed = transformShopifyOrder(shopifyOrder, store.id, imageMap);
            
            // Apply cost settings to the order
            const sellingPrice = parseFloat(transformed.sellingPrice);
            const calculatedCogs = fallbackCogsType === "fixed" 
              ? fallbackCogs 
              : (sellingPrice * (fallbackCogs / 100));
            transformed.cogs = calculatedCogs.toFixed(2);
            
            const shippingCost = fixedShippingCost > 0 
              ? fixedShippingCost 
              : parseFloat(transformed.shippingCost || "0");
            transformed.shippingCost = shippingCost.toFixed(2);
            
            // Get real ad cost from Meta Ads if connected, otherwise use manual ad spend
            const orderDate = new Date(transformed.orderDate);
            const realAdCost = await storage.getAdCostForOrderDate(store.id, orderDate, manualAdSpend);
            transformed.adCost = realAdCost.toFixed(2);
            
            // Calculate profit based on status
            const status = transformed.status.toLowerCase();
            if (status === "delivered") {
              transformed.profit = (sellingPrice - calculatedCogs - shippingCost - realAdCost).toFixed(2);
            } else {
              transformed.profit = "0";
            }
            
            if (existing) {
              await storage.updateOrder(existing.id, { ...transformed, lastSyncedAt: new Date() });
              updatedOrderCount++;
            } else {
              const newOrder = await storage.createOrder({ ...transformed, storeId: store.id, lastSyncedAt: new Date() } as any);
              newOrderCount++;
              // Broadcast new order immediately for real-time UI update
              broadcastNotification('new_order_row', {
                storeId: store.id,
                order: newOrder
              }, store.id);
            }
            processedCount++;
          } catch (orderError) {
            console.error(`[sync:shopify] Error processing order ${shopifyOrder.name || shopifyOrder.id}:`, orderError);
          }
        }

        // Log progress every 5 pages
        if (pageNum % 5 === 0) {
          console.log(`[sync:shopify] Page ${pageNum}: ${processedCount} processed, ${newOrderCount} new, ${updatedOrderCount} updated, ${skippedCount} priority-skipped, ${finalizedSkipCount} finalized-skipped`);
        }
      },
      { newestFirst: true, updatedAtMin }
    );

    // Update last synced timestamp
    await storage.updateStore(store.id, { shopifyLastSyncedAt: new Date() } as any);
    
    console.log(`[sync:shopify] Sync complete for store ${store.id}: ${processedCount} orders processed (${newOrderCount} new, ${updatedOrderCount} updated, ${skippedCount} priority-skipped, ${finalizedSkipCount} finalized-skipped)`);
    
    // GAP FILL: After incremental sync, check for any missing orders in the sequence
    // This ensures we don't permanently miss orders that were created during gaps
    if (!forceFullSync && processedCount > 0) {
      try {
        const missingOrderNumbers = await storage.getMissingOrderNumbers(store.id, 50);
        
        if (missingOrderNumbers.length > 0) {
          console.log(`[sync:shopify] Gap detection: Found ${missingOrderNumbers.length} missing order numbers in sequence`);
          
          let gapFillCount = 0;
          await fetchShopifyOrdersByNumbers(
            store.shopifyUrl,
            store.shopifyAccessToken,
            missingOrderNumbers,
            async (shopifyOrder, orderNum, index, total) => {
              try {
                const orderId = shopifyOrder.id.toString();
                
                // Skip finalized orders
                if (finalizedOrderIds.has(orderId)) {
                  return;
                }
                
                const existing = await storage.getOrderByOrderId(store.id, orderId);
                if (existing) {
                  return; // Already have this order
                }
                
                const transformed = transformShopifyOrder(shopifyOrder, store.id, imageMap);
                
                // Apply cost settings
                const sellingPrice = parseFloat(transformed.sellingPrice);
                const calculatedCogs = fallbackCogsType === "fixed" 
                  ? fallbackCogs 
                  : (sellingPrice * (fallbackCogs / 100));
                transformed.cogs = calculatedCogs.toFixed(2);
                
                const shippingCost = fixedShippingCost > 0 
                  ? fixedShippingCost 
                  : parseFloat(transformed.shippingCost || "0");
                transformed.shippingCost = shippingCost.toFixed(2);
                
                // Get ad cost
                const orderDate = new Date(transformed.orderDate);
                const realAdCost = await storage.getAdCostForOrderDate(store.id, orderDate, manualAdSpend);
                transformed.adCost = realAdCost.toFixed(2);
                
                // Calculate profit based on status
                const status = transformed.status.toLowerCase();
                if (status === "delivered") {
                  transformed.profit = (sellingPrice - calculatedCogs - shippingCost - realAdCost).toFixed(2);
                } else {
                  transformed.profit = "0";
                }
                
                await storage.createOrder({ ...transformed, storeId: store.id, lastSyncedAt: new Date() } as any);
                gapFillCount++;
                
                // Log progress
                if ((index + 1) % 10 === 0) {
                  console.log(`[sync:shopify] Gap fill progress: ${index + 1}/${total} checked, ${gapFillCount} filled`);
                }
              } catch (err) {
                console.error(`[sync:shopify] Error filling gap for order #${orderNum}:`, err);
              }
            }
          );
          
          if (gapFillCount > 0) {
            console.log(`[sync:shopify] Gap fill: Added ${gapFillCount} missing orders`);
            newOrderCount += gapFillCount;
            
            // Broadcast notification for gap-filled orders so UI refreshes
            broadcastNotification('orders_synced', {
              storeId: store.id,
              storeName: store.name,
              newOrders: gapFillCount,
              updatedOrders: 0,
              totalProcessed: gapFillCount,
              gapFill: true
            }, store.id);
          }
        }
      } catch (gapError) {
        console.error(`[sync:shopify] Gap detection error:`, gapError);
        // Don't fail the sync for gap detection errors
      }
    }
    
    // Broadcast notification if any orders were synced (new or updated)
    // This triggers auto-refresh on the Orders page via WebSocket
    // Pass store.id as third param to only notify users who own this store
    if (newOrderCount > 0 || updatedOrderCount > 0) {
      broadcastNotification('orders_synced', {
        storeId: store.id,
        storeName: store.name,
        newOrders: newOrderCount,
        updatedOrders: updatedOrderCount,
        totalProcessed: processedCount
      }, store.id);
    }
  } catch (error) {
    console.error(`[sync:shopify] Shopify sync error for store ${store.id}:`, error);
    throw error;
  }
}

// Get count of orders pending courier status (still have Shopify-only status)
export async function getOrdersPendingCourierStatus(storeId: number): Promise<{
  pending: number;
  total: number;
  percentage: number;
}> {
  const allOrders = await storage.getOrders(storeId);
  
  // Exclude cancelled orders from calculation
  const relevantOrders = allOrders.filter(o => 
    o.status?.toLowerCase() !== "cancelled" && 
    o.status?.toLowerCase() !== "created"
  );
  
  // Count orders with only Shopify status source
  const pendingOrders = relevantOrders.filter(o => {
    const source = (o.statusSource || "shopify").toLowerCase();
    return source === "shopify";
  });

  const total = relevantOrders.length;
  const pending = pendingOrders.length;
  const percentage = total > 0 ? Math.round((pending / total) * 100) : 0;

  return { pending, total, percentage };
}
