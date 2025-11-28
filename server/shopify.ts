export async function fetchShopifyOrders(storeUrl: string, accessToken: string) {
  const shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/orders.json`;
  
  try {
    const response = await fetch(shopifyApiUrl, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Shopify API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data.orders || [];
  } catch (error) {
    console.error("Failed to fetch from Shopify:", error);
    throw error;
  }
}

export async function fetchShopifyProducts(storeUrl: string, accessToken: string) {
  const shopifyApiUrl = `https://${storeUrl}/admin/api/2024-10/products.json`;
  
  try {
    const response = await fetch(shopifyApiUrl, {
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Shopify API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data.products || [];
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
    shopifyProductId: product.id.toString(),
    title: product.title,
    sku: firstVariant?.sku || "",
    price: (firstVariant?.price || product.variants?.[0]?.price || "0").toString(),
    cogs: "0",
    imageUrl: firstImage?.src || "",
  };
}

export function transformShopifyOrder(order: any, storeId: number) {
  const items = order.line_items.map((item: any) => ({
    productId: item.product_id.toString(),
    name: item.title,
    variant: item.variant_title || "Default",
    quantity: item.quantity,
    image: item.image?.src || "",
    sku: item.sku || "",
  }));

  const sellingPrice = parseFloat(order.total_price);
  const shippingCost = parseFloat(order.shipping_lines?.[0]?.price || "0");
  const adCost = "0";
  const cogs = (sellingPrice * 0.3).toFixed(2);
  
  let profit = 0;
  const status = order.financial_status === "paid" ? "Delivered" : "In Transit";
  if (status === "Delivered") {
    profit = sellingPrice - (parseFloat(cogs) + shippingCost + parseFloat(adCost));
  }

  return {
    storeId,
    orderId: order.id.toString(),
    orderNumber: `#${order.order_number}`,
    customer: order.customer?.first_name ? `${order.customer.first_name} ${order.customer.last_name}` : "Guest",
    orderDate: new Date(order.created_at),
    status,
    items,
    sellingPrice: sellingPrice.toString(),
    cogs,
    shippingCost: shippingCost.toString(),
    adCost,
    profit: profit.toFixed(2),
    paymentMethod: order.payment_gateway_names?.[0] || "Unknown",
  };
}
