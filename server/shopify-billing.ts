import { PRICING_PLANS } from "@shared/pricing";

const SHOPIFY_API_VERSION = "2024-10";

export interface BillingPlan {
  id: string;
  name: string;
  priceUsd: number;
  priceInr: number;
  orderLimit: number | null;
  trialDays?: number;
}

export interface SubscriptionResult {
  success: boolean;
  confirmationUrl?: string;
  subscriptionId?: string;
  error?: string;
}

export interface SubscriptionStatus {
  active: boolean;
  plan?: string;
  status?: string;
  currentPeriodEnd?: Date;
  chargeId?: string;
  error?: string;
}

function normalizeStoreUrl(storeUrl: string): string {
  let cleanUrl = storeUrl.trim();
  cleanUrl = cleanUrl.replace(/^https?:\/\//, "");
  cleanUrl = cleanUrl.replace(/\/$/, "");
  return cleanUrl;
}

async function shopifyGraphQL(
  storeUrl: string,
  accessToken: string,
  query: string,
  variables?: Record<string, any>
): Promise<any> {
  const cleanUrl = normalizeStoreUrl(storeUrl);
  const response = await fetch(
    `https://${cleanUrl}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
      body: JSON.stringify({ query, variables }),
    }
  );

  if (!response.ok) {
    const text = await response.text();
    console.error("[shopify-billing] GraphQL error:", text);
    throw new Error(`Shopify GraphQL error: ${response.status}`);
  }

  const data = await response.json();
  if (data.errors) {
    console.error("[shopify-billing] GraphQL errors:", data.errors);
    throw new Error(data.errors[0]?.message || "GraphQL error");
  }

  return data.data;
}

export async function createAppSubscription(
  storeUrl: string,
  accessToken: string,
  planId: string,
  returnUrl: string,
  isTest: boolean = false
): Promise<SubscriptionResult> {
  const plan = PRICING_PLANS.find((p) => p.id === planId);
  if (!plan) {
    return { success: false, error: "Invalid plan" };
  }

  if (plan.priceUsd === 0) {
    return { success: false, error: "Cannot create subscription for free plan" };
  }

  const mutation = `
    mutation appSubscriptionCreate($name: String!, $returnUrl: URL!, $lineItems: [AppSubscriptionLineItemInput!]!, $test: Boolean) {
      appSubscriptionCreate(
        name: $name
        returnUrl: $returnUrl
        lineItems: $lineItems
        test: $test
        trialDays: 7
      ) {
        appSubscription {
          id
          status
        }
        confirmationUrl
        userErrors {
          field
          message
        }
      }
    }
  `;

  const variables = {
    name: `Storevix ${plan.name} Plan`,
    returnUrl,
    test: isTest,
    lineItems: [
      {
        plan: {
          appRecurringPricingDetails: {
            price: {
              amount: plan.priceUsd,
              currencyCode: "USD",
            },
            interval: "EVERY_30_DAYS",
          },
        },
      },
    ],
  };

  try {
    const data = await shopifyGraphQL(storeUrl, accessToken, mutation, variables);
    const result = data.appSubscriptionCreate;

    if (result.userErrors && result.userErrors.length > 0) {
      console.error("[shopify-billing] User errors:", result.userErrors);
      return {
        success: false,
        error: result.userErrors.map((e: any) => e.message).join(", "),
      };
    }

    if (result.confirmationUrl) {
      return {
        success: true,
        confirmationUrl: result.confirmationUrl,
        subscriptionId: result.appSubscription?.id,
      };
    }

    return { success: false, error: "No confirmation URL returned" };
  } catch (error: any) {
    console.error("[shopify-billing] Create subscription error:", error);
    return { success: false, error: error.message };
  }
}

export async function getActiveSubscription(
  storeUrl: string,
  accessToken: string
): Promise<SubscriptionStatus> {
  const query = `
    query {
      currentAppInstallation {
        activeSubscriptions {
          id
          name
          status
          currentPeriodEnd
          lineItems {
            plan {
              pricingDetails {
                ... on AppRecurringPricing {
                  price {
                    amount
                    currencyCode
                  }
                  interval
                }
              }
            }
          }
        }
      }
    }
  `;

  try {
    const data = await shopifyGraphQL(storeUrl, accessToken, query);
    const subscriptions = data.currentAppInstallation?.activeSubscriptions || [];

    if (subscriptions.length === 0) {
      return { active: false };
    }

    const activeSub = subscriptions.find(
      (s: any) => s.status === "ACTIVE" || s.status === "ACCEPTED"
    );

    if (!activeSub) {
      return { active: false };
    }

    const planName = activeSub.name?.replace("Storevix ", "").replace(" Plan", "").toLowerCase();

    return {
      active: true,
      plan: planName,
      status: activeSub.status,
      currentPeriodEnd: activeSub.currentPeriodEnd
        ? new Date(activeSub.currentPeriodEnd)
        : undefined,
      chargeId: activeSub.id,
    };
  } catch (error: any) {
    console.error("[shopify-billing] Get subscription error:", error);
    return { active: false, error: error.message };
  }
}

export async function cancelSubscription(
  storeUrl: string,
  accessToken: string,
  subscriptionId: string
): Promise<{ success: boolean; error?: string }> {
  const mutation = `
    mutation appSubscriptionCancel($id: ID!) {
      appSubscriptionCancel(id: $id) {
        appSubscription {
          id
          status
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  try {
    const data = await shopifyGraphQL(storeUrl, accessToken, mutation, {
      id: subscriptionId,
    });
    const result = data.appSubscriptionCancel;

    if (result.userErrors && result.userErrors.length > 0) {
      return {
        success: false,
        error: result.userErrors.map((e: any) => e.message).join(", "),
      };
    }

    return { success: true };
  } catch (error: any) {
    console.error("[shopify-billing] Cancel subscription error:", error);
    return { success: false, error: error.message };
  }
}

export function getPlanFromSubscriptionName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("pro")) return "pro";
  if (lower.includes("growth")) return "growth";
  if (lower.includes("basic")) return "basic";
  return "free";
}
