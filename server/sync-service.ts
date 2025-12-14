import { storage } from "./storage";
import { fetchShopifyOrders, fetchShopifyProducts, transformShopifyOrder, buildProductImageMap } from "./shopify";
import { getDailyAdSpend } from "./meta-ads";

const SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes

// Status source priority levels (higher = more authoritative)
// Courier APIs (Shiprocket, Delhivery, etc.) are highest authority, then CSV import, then Shopify
const STATUS_SOURCE_PRIORITY: Record<string, number> = {
  "shiprocket": 100,
  "delhivery": 100,
  "expressfly": 100,
  "ithinklogistics": 100,
  "webhook": 100,      // Shipping webhooks (real-time from couriers)
  "csv_import": 80,    // CSV is manual override, trusted but below courier APIs
  "true": 80,          // Legacy CSV marker (statusFromCsv = true)
  "shopify": 10,       // Shopify is lowest priority (fallback only)
};

// Check if Shopify can override the existing status source
function canShopifyOverrideStatus(existingSource: string | null | undefined): boolean {
  const existingPriority = STATUS_SOURCE_PRIORITY[existingSource || "shopify"] || 0;
  const shopifyPriority = STATUS_SOURCE_PRIORITY["shopify"] || 10;
  return shopifyPriority >= existingPriority;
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
  
  console.log(`[sync] Full history sync complete: ${totalDays} total days, ₹${totalSpend.toFixed(2)} total spend`);
  
  return { totalDays, totalSpend };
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

        // Fetch products for image mapping
        const shopifyProducts = await fetchShopifyProducts(store.shopifyUrl, store.shopifyAccessToken);
        const imageMap = buildProductImageMap(shopifyProducts);
        console.log(`[sync] Built image map with ${imageMap.size} product images`);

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
        
        // Sync Meta ad spend for this store (if Meta accounts are connected)
        await syncMetaAdSpend(store.id);
      } catch (error) {
        console.error(`[sync] Error syncing store ${store.name}:`, error);
      }
    }
  } catch (error) {
    console.error("[sync] Error in sync service:", error);
  } finally {
    syncInProgress = false;
  }
}

export function startSyncService() {
  console.log(`[sync] Starting automatic sync service (every ${SYNC_INTERVAL / 1000 / 60} minutes)`);
  
  // Run initial sync after 30 seconds (give server time to start)
  setTimeout(() => {
    syncAllStores();
  }, 30000);
  
  // Then run every 5 minutes
  setInterval(() => {
    syncAllStores();
  }, SYNC_INTERVAL);
}
