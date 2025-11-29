import { storage } from "./storage";
import { fetchShopifyOrders, fetchShopifyProducts, transformShopifyOrder, buildProductImageMap } from "./shopify";

const SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes

let syncInProgress = false;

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

        // Get cost settings for shipping, COGS fallback, and ad spend
        const costSettings = await storage.getCostSettings(store.id);
        const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
        const fixedShippingCost = parseFloat(costSettings?.fixedShippingCost || "0");
        const dailyAdSpend = parseFloat(costSettings?.manualAdSpend || "0");
        
        // Group orders by date to distribute daily ad spend evenly
        const ordersByDate = new Map<string, number>();
        for (const order of shopifyOrders) {
          const dateStr = new Date(order.created_at).toISOString().split('T')[0];
          ordersByDate.set(dateStr, (ordersByDate.get(dateStr) || 0) + 1);
        }

        let syncedCount = 0;
        let updatedCount = 0;

        for (const shopifyOrder of shopifyOrders) {
          const existingOrder = await storage.getOrderByOrderId(store.id, shopifyOrder.id.toString());
          const transformedOrder = transformShopifyOrder(shopifyOrder, store.id, imageMap);
          
          // Apply fallback COGS from cost settings (percentage of selling price)
          const sellingPrice = parseFloat(transformedOrder.sellingPrice);
          transformedOrder.cogs = (sellingPrice * (fallbackCogs / 100)).toFixed(2);
          
          // Use fixed shipping cost from settings if configured, otherwise keep Shopify's shipping
          const shippingCost = fixedShippingCost > 0 
            ? fixedShippingCost 
            : parseFloat(transformedOrder.shippingCost || "0");
          transformedOrder.shippingCost = shippingCost.toFixed(2);
          
          // Distribute daily ad spend evenly across all orders for that day
          const dateStr = new Date(shopifyOrder.created_at).toISOString().split('T')[0];
          const ordersOnDay = ordersByDate.get(dateStr) || 1;
          const adCostPerOrder = dailyAdSpend / ordersOnDay;
          transformedOrder.adCost = adCostPerOrder.toFixed(2);

          if (!existingOrder) {
            // Calculate profit for new orders
            const status = transformedOrder.status.toLowerCase();
            if (status === "delivered") {
              transformedOrder.profit = (sellingPrice - shippingCost - adCostPerOrder).toFixed(2);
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
              if (existingStatus === "in transit" && newStatus.toLowerCase() === "delivered") {
                finalStatus = "delivered";
              } else if (newStatus.toLowerCase() === "delivered") {
                finalStatus = "delivered";
              }
              
              // Calculate profit for delivered orders
              const orderProfit = finalStatus === "delivered" 
                ? (sellingPrice - shippingCost - adCostPerOrder).toFixed(2)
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
