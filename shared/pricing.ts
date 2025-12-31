export interface PlanConfig {
  id: string;
  name: string;
  priceInr: number;
  priceUsd: number;
  orderLimit: number | null;
  description: string;
  popular?: boolean;
  fairUsage?: boolean;
}

export const PRICING_PLANS: PlanConfig[] = [
  {
    id: "free",
    name: "Free",
    priceInr: 0,
    priceUsd: 0,
    orderLimit: 100,
    description: "100 orders/month",
  },
  {
    id: "basic",
    name: "Basic",
    priceInr: 999,
    priceUsd: 12,
    orderLimit: 400,
    description: "400 orders/month",
  },
  {
    id: "growth",
    name: "Growth",
    priceInr: 2499,
    priceUsd: 30,
    orderLimit: 1500,
    description: "1,500 orders/month",
    popular: true,
  },
  {
    id: "pro",
    name: "Pro",
    priceInr: 4999,
    priceUsd: 60,
    orderLimit: 5000,
    description: "5,000 orders/month",
    fairUsage: true,
  },
];

export const CUSTOM_PLAN: PlanConfig = {
  id: "custom",
  name: "Custom",
  priceInr: 0,
  priceUsd: 0,
  orderLimit: null,
  description: "Contact Sales",
};

export const PLAN_PRICES_INR: Record<string, number> = Object.fromEntries(
  PRICING_PLANS.map((p) => [p.id, p.priceInr])
);
PLAN_PRICES_INR["custom"] = 0;
PLAN_PRICES_INR["starter"] = 999;

export const PLAN_ORDER_LIMITS: Record<string, number | null> = Object.fromEntries(
  PRICING_PLANS.map((p) => [p.id, p.orderLimit])
);
PLAN_ORDER_LIMITS["custom"] = null;
PLAN_ORDER_LIMITS["starter"] = 400;

export function getOrderLimit(plan: string): number | null {
  return PLAN_ORDER_LIMITS[plan] ?? 100;
}

export function getPlanPrice(plan: string): number {
  return PLAN_PRICES_INR[plan] ?? 0;
}

export function getRecommendedPlan(orderCount: number): string {
  if (orderCount <= 100) return "free";
  if (orderCount <= 400) return "basic";
  if (orderCount <= 1500) return "growth";
  if (orderCount <= 5000) return "pro";
  return "custom";
}

export function getPlanByOrderLimit(orderCount: number): PlanConfig {
  if (orderCount <= 100) return PRICING_PLANS[0];
  if (orderCount <= 400) return PRICING_PLANS[1];
  if (orderCount <= 1500) return PRICING_PLANS[2];
  if (orderCount <= 5000) return PRICING_PLANS[3];
  return CUSTOM_PLAN;
}
