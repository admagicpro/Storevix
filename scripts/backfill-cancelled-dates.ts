import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "../shared/schema";
import { eq, and, sql as drizzleSql } from "drizzle-orm";
import { fetchCancelledOrderDates } from "../server/shopify";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql);

async function main() {
  const storeId = 9; // Eva the Label
  
  // Get store info
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, storeId));
  if (!store) {
    console.error("Store not found");
    process.exit(1);
  }
  
  console.log(`Backfilling cancelled_at for store: ${store.name}`);
  
  // Count missing dates before
  const [missingBefore] = await db.select({
    count: drizzleSql<number>`count(*)::int`
  }).from(schema.orders)
    .where(and(
      eq(schema.orders.storeId, storeId),
      eq(drizzleSql`LOWER(${schema.orders.status})`, 'cancelled'),
      drizzleSql`${schema.orders.cancelledAt} IS NULL`
    ));
  
  console.log(`Orders missing cancelled_at: ${missingBefore?.count || 0}`);
  
  if (!store.shopifyAccessToken || !store.shopifyUrl) {
    console.error("Shopify not connected");
    process.exit(1);
  }
  
  // Fetch cancelled orders from Shopify
  console.log("Fetching cancelled orders from Shopify...");
  const cancelledOrders = await fetchCancelledOrderDates(store.shopifyUrl, store.shopifyAccessToken);
  console.log(`Found ${cancelledOrders.length} cancelled orders in Shopify`);
  
  // Update in batches
  let updated = 0;
  let skipped = 0;
  
  for (const order of cancelledOrders) {
    const [existing] = await db.select()
      .from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        eq(schema.orders.orderId, order.shopifyOrderId)
      ))
      .limit(1);
    
    if (existing && !existing.cancelledAt) {
      await db.update(schema.orders)
        .set({ cancelledAt: new Date(order.cancelledAt) })
        .where(eq(schema.orders.id, existing.id));
      updated++;
      if (updated % 100 === 0) {
        console.log(`Updated ${updated} orders...`);
      }
    } else if (existing) {
      skipped++;
    }
  }
  
  console.log(`Backfill complete: updated ${updated}, skipped ${skipped}`);
}

main().catch(console.error);
