import { format, subDays } from 'date-fns';

export type OrderStatus = 'Delivered' | 'RTO' | 'Cancelled' | 'In Transit' | 'Pending';

export interface Order {
  id: string;
  orderNumber: string;
  customer: string;
  date: string;
  status: OrderStatus;
  items: {
    name: string;
    variant: string;
    quantity: number;
    image: string;
    sku: string;
  }[];
  sellingPrice: number;
  cogs: number;
  shippingCost: number;
  adCost: number;
  profit: number;
  paymentMethod: 'COD' | 'Prepaid';
}

export interface Product {
  id: string;
  title: string;
  sku: string;
  image: string;
  price: number;
  cogs: number | null;
  variants: number;
}

export const MOCK_ORDERS: Order[] = Array.from({ length: 50 }).map((_, i) => {
  const statusProb = Math.random();
  let status: OrderStatus = 'Delivered';
  if (statusProb > 0.7) status = 'RTO';
  else if (statusProb > 0.9) status = 'Cancelled';
  else if (statusProb > 0.5) status = 'In Transit';

  const sellingPrice = Math.floor(Math.random() * 2000) + 500;
  const cogs = Math.floor(sellingPrice * 0.3);
  const shippingCost = status === 'Cancelled' ? 0 : 100;
  const adCost = Math.floor(sellingPrice * 0.2);
  
  let profit = 0;
  if (status === 'Delivered') {
    profit = sellingPrice - (cogs + shippingCost + adCost);
  } else if (status === 'RTO') {
    profit = -(shippingCost + adCost);
  } else if (status === 'Cancelled') {
    profit = -adCost;
  }

  const paymentMethod: 'COD' | 'Prepaid' = Math.random() > 0.5 ? 'COD' : 'Prepaid';

  return {
    id: `ord_${1000 + i}`,
    orderNumber: `#${1000 + i}`,
    customer: `Customer ${i + 1}`,
    date: subDays(new Date(), Math.floor(Math.random() * 30)).toISOString(),
    status,
    items: [
      {
        name: `Premium T-Shirt ${i % 5 + 1}`,
        variant: ['S', 'M', 'L', 'XL'][Math.floor(Math.random() * 4)],
        quantity: Math.floor(Math.random() * 3) + 1,
        image: `https://placehold.co/100x100?text=Product+${i % 5 + 1}`,
        sku: `SKU-${100 + (i % 5)}`
      }
    ],
    sellingPrice,
    cogs,
    shippingCost,
    adCost,
    profit,
    paymentMethod
  };
}).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

export const MOCK_PRODUCTS: Product[] = Array.from({ length: 10 }).map((_, i) => ({
  id: `prod_${i}`,
  title: `Premium T-Shirt Collection ${i + 1}`,
  sku: `SKU-${100 + i}`,
  image: `https://placehold.co/100x100?text=Prod+${i + 1}`,
  price: 1299,
  cogs: i % 3 === 0 ? null : 400, // Some missing COGS
  variants: 4
}));

export const KPI_DATA = {
  revenue: MOCK_ORDERS.reduce((acc, o) => o.status === 'Delivered' ? acc + o.sellingPrice : acc, 0),
  delivered: MOCK_ORDERS.filter(o => o.status === 'Delivered').length,
  rto: MOCK_ORDERS.filter(o => o.status === 'RTO').length,
  cancelled: MOCK_ORDERS.filter(o => o.status === 'Cancelled').length,
  profit: MOCK_ORDERS.reduce((acc, o) => acc + o.profit, 0),
  loss: Math.abs(MOCK_ORDERS.filter(o => o.profit < 0).reduce((acc, o) => acc + o.profit, 0)),
};

export const CHART_DATA = Array.from({ length: 30 }).map((_, i) => {
  const date = subDays(new Date(), 29 - i);
  return {
    date: format(date, 'MMM dd'),
    profit: Math.floor(Math.random() * 5000) - 1000,
    orders: Math.floor(Math.random() * 20)
  };
});
