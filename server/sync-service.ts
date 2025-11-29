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

        // Get cost settings for COGS
        const costSettings = await storage.getCostSettings(store.id);
        const fallbackCogs = costSettings?.fallbackCogs || "30";

        let syncedCount = 0;
        let updatedCount = 0;

        for (const shopifyOrder of shopifyOrders) {
          const existingOrder = await storage.getOrderByOrderId(store.id, shopifyOrder.id.toString());
          const transformedOrder = transformShopifyOrder(shopifyOrder, store.id, imageMap);
          
          // Apply fallback COGS
          const sellingPrice = parseFloat(transformedOrder.sellingPrice);
          transformedOrder.cogs = (sellingPrice * (parseFloat(fallbackCogs) / 100)).toFixed(2);

          if (!existingOrder) {
            await storage.createOrder(transformedOrder as any);
            syncedCount++;
          } else {
            // Update if images are missing or status changed
            const needsUpdate = 
              existingOrder.items.some((item: any) => !item.image || item.image === "") ||
              existingOrder.status !== transformedOrder.status;
            
            if (needsUpdate) {
              await storage.updateOrder(existingOrder.id, {
                items: transformedOrder.items,
                status: transformedOrder.status,
              });
              updatedCount++;
            }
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
