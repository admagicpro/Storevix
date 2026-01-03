const API_BASE = "/api";

export async function fetchOrders(storeId: number) {
  const res = await fetch(`${API_BASE}/orders?storeId=${storeId}`);
  if (!res.ok) throw new Error("Failed to fetch orders");
  return res.json();
}

export async function fetchOrderByOrderId(storeId: number, orderId: string) {
  const res = await fetch(`${API_BASE}/orders/by-order-id/${orderId}?storeId=${storeId}`);
  if (!res.ok) throw new Error("Order not found");
  return res.json();
}

export async function fetchOrderByUniversalScan(storeId: number, searchTerm: string) {
  const res = await fetch(`${API_BASE}/orders/scan/${encodeURIComponent(searchTerm)}?storeId=${storeId}`);
  if (!res.ok) throw new Error("Order not found");
  return res.json();
}

export async function fetchProducts(storeId: number, page?: number, limit?: number) {
  let url = `${API_BASE}/products?storeId=${storeId}`;
  if (page) url += `&page=${page}`;
  if (limit) url += `&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch products");
  const data = await res.json();
  // Handle both paginated response and legacy array response
  if (Array.isArray(data)) {
    return data;
  }
  // Return just the products array for backward compatibility
  return data.products || [];
}

export async function updateProductCogs(id: number, cogs: string) {
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cogs }),
  });
  if (!res.ok) throw new Error("Failed to update product");
  return res.json();
}

export async function fetchDefaultStore() {
  const res = await fetch(`${API_BASE}/stores/default`);
  if (!res.ok) throw new Error("No store found");
  return res.json();
}

export async function fetchKPIs(storeId: number, startDate?: string, endDate?: string) {
  let url = `${API_BASE}/dashboard/kpis?storeId=${storeId}`;
  if (startDate && endDate) {
    url += `&startDate=${startDate}&endDate=${endDate}`;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch KPIs");
  return res.json();
}

export async function fetchCostSettings(storeId: number) {
  const res = await fetch(`${API_BASE}/cost-settings?storeId=${storeId}`);
  if (!res.ok) throw new Error("Failed to fetch cost settings");
  return res.json();
}

export async function updateCostSettings(storeId: number, settings: any) {
  const res = await fetch(`${API_BASE}/cost-settings?storeId=${storeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error("Failed to update cost settings");
  return res.json();
}

export async function createPackingLog(orderId: number, packedBy: string) {
  const res = await fetch(`${API_BASE}/packing-logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, packedBy }),
  });
  if (!res.ok) throw new Error("Failed to create packing log");
  return res.json();
}

export async function deleteDemoOrders(storeId: number) {
  const res = await fetch(`${API_BASE}/orders/demo-data?storeId=${storeId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete demo orders");
  return res.json();
}

export async function deleteDemoProducts(storeId: number) {
  const res = await fetch(`${API_BASE}/products/demo-data?storeId=${storeId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete demo products");
  return res.json();
}
