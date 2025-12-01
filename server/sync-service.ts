import { storage } from "./storage";
import { fetchShopifyOrders, fetchShopifyProducts, transformShopifyOrder, buildProductImageMap } from "./shopify";
import { getDailyAdSpend } from "./meta-ads";

const SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes

let syncInProgress = false;

// Sync Meta ad spend for all connected accounts using incremental upserts
async function syncMetaAdSpend(storeId: number): Promise<void> {
  try {
    const connections = await storage.getMetaConnections(storeId);
    
    if (connections.length === 0) {
      return;
    }

    console.log(`[sync] Syncing Meta ad spend for ${connections.length} connected accounts`);
    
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
        const dailySpend = await getDailyAdSpend(
          connection.accessToken,
          connection.adAccountId,
          startDateStr,
          endDateStr
        );
        
        // Use incremental upsert instead of delete + insert
        // This preserves historical data beyond 90 days and other sources
        for (const day of dailySpend) {
          if (day.spend > 0) {
            await storage.upsertAdSpend({
              storeId,
              date: new Date(day.date),
              spend: day.spend.toString(),
              source: "meta",
              adAccountId: connection.adAccountId,
            });
            totalSpendImported += day.spend;
          }
        }
        
        // Update last synced timestamp
        await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
          lastSyncedAt: new Date(),
        });
        
        console.log(`[sync] Synced ${dailySpend.length} days of ad spend from account ${connection.adAccountId}`);
      } catch (error) {
        console.error(`[sync] Error syncing Meta account ${connection.adAccountId}:`, error);
        // Mark connection as having an error
        await storage.updateMetaConnectionByAdAccount(storeId, connection.adAccountId, {
          status: "error",
        });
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
            // - Preserve manual statuses (RTO, Cancelled) from CSV imports including their costs
            // - Allow Shopify status upgrades (In Transit -> Delivered)
            const existingStatus = existingOrder.status.toLowerCase();
            const newStatus = transformedOrder.status;
            
            // Manual statuses that should be preserved (from CSV imports)
            const manualStatuses = ["rto", "cancelled"];
            const isManualStatus = manualStatuses.includes(existingStatus);
            
            if (isManualStatus) {
              // For manual statuses, only update images - preserve all costs and status
              await storage.updateOrder(existingOrder.id, {
                items: transformedOrder.items,
              });
            } else {
              // Determine final status for non-manual orders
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
