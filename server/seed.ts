import { storage } from "./storage";
import { subDays } from "date-fns";

async function seed() {
  console.log("Seeding database...");

  // Create default store
  const store = await storage.createStore({
    name: "Demo Store",
    shopifyUrl: "demo-store.myshopify.com",
    shopifyAccessToken: "shpat_demo_token",
  });
  console.log("Created store:", store.id);

  // Create cost settings
  await storage.createCostSettings({
    storeId: store.id,
    fixedShippingCost: "100",
    fallbackCogs: "30",
    manualAdSpend: "500",
  });
  console.log("Created cost settings");

  // Create products
  const products = await storage.bulkCreateProducts(
    Array.from({ length: 10 }).map((_, i) => ({
      storeId: store.id,
      productId: `prod_${i}`,
      variantId: `var_${i}`,
      title: `Premium T-Shirt Collection ${i + 1}`,
      sku: `SKU-${100 + i}`,
      imageUrl: `https://placehold.co/100x100?text=Prod+${i + 1}`,
      price: "1299",
      cogs: i % 3 === 0 ? null : "400",
    }))
  );
  console.log(`Created ${products.length} products`);

  // Create orders
  const orderPromises = Array.from({ length: 50 }).map(async (_, i) => {
    const statusProb = Math.random();
    let status = "Delivered";
    if (statusProb > 0.7) status = "RTO";
    else if (statusProb > 0.9) status = "Cancelled";
    else if (statusProb > 0.5) status = "In Transit";

    const sellingPrice = Math.floor(Math.random() * 2000) + 500;
    const cogs = Math.floor(sellingPrice * 0.3);
    const shippingCost = status === "Cancelled" ? 0 : 100;
    const adCost = Math.floor(sellingPrice * 0.2);

    let profit = 0;
    if (status === "Delivered") {
      profit = sellingPrice - (cogs + shippingCost + adCost);
    } else if (status === "RTO") {
      profit = -(shippingCost + adCost);
    } else if (status === "Cancelled") {
      profit = -adCost;
    }

    const paymentMethod = Math.random() > 0.5 ? "COD" : "Prepaid";

    return storage.createOrder({
      storeId: store.id,
      orderId: `ord_${1000 + i}`,
      orderNumber: `#${1000 + i}`,
      customer: `Customer ${i + 1}`,
      orderDate: subDays(new Date(), Math.floor(Math.random() * 30)),
      status,
      items: [
        {
          productId: `prod_${i % 5}`,
          name: `Premium T-Shirt ${i % 5 + 1}`,
          variant: ["S", "M", "L", "XL"][Math.floor(Math.random() * 4)],
          quantity: Math.floor(Math.random() * 3) + 1,
          image: `https://placehold.co/100x100?text=Product+${i % 5 + 1}`,
          sku: `SKU-${100 + (i % 5)}`,
        },
      ],
      sellingPrice: sellingPrice.toString(),
      cogs: cogs.toString(),
      shippingCost: shippingCost.toString(),
      adCost: adCost.toString(),
      profit: profit.toString(),
      paymentMethod,
    });
  });

  await Promise.all(orderPromises);
  console.log("Created 50 orders");

  console.log("✅ Seeding complete!");
  process.exit(0);
}

seed().catch((error) => {
  console.error("Error seeding database:", error);
  process.exit(1);
});
