const META_GRAPH_API_VERSION = "v18.0";
const META_GRAPH_API_URL = `https://graph.facebook.com/${META_GRAPH_API_VERSION}`;

export interface MetaAdInsight {
  date_start: string;
  date_stop: string;
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  spend: string;
  impressions: string;
  clicks: string;
}

export interface MetaAdAccount {
  id: string;
  name: string;
  currency: string;
  account_status: number;
}

export async function getMetaAdAccounts(accessToken: string): Promise<MetaAdAccount[]> {
  try {
    const response = await fetch(
      `${META_GRAPH_API_URL}/me/adaccounts?fields=id,name,currency,account_status&access_token=${accessToken}`
    );
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || "Failed to fetch ad accounts");
    }
    
    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Meta ad accounts:", error);
    throw error;
  }
}

export async function getMetaAdInsights(
  accessToken: string, 
  adAccountId: string,
  startDate: string,
  endDate: string
): Promise<MetaAdInsight[]> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    const params = new URLSearchParams({
      access_token: accessToken,
      time_range: JSON.stringify({ since: startDate, until: endDate }),
      level: "campaign",
      fields: "campaign_id,campaign_name,adset_id,adset_name,spend,impressions,clicks,date_start,date_stop",
      time_increment: "1",
    });
    
    const response = await fetch(
      `${META_GRAPH_API_URL}/${accountId}/insights?${params.toString()}`
    );
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || "Failed to fetch ad insights");
    }
    
    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Meta ad insights:", error);
    throw error;
  }
}

export async function getDailyAdSpend(
  accessToken: string,
  adAccountId: string,
  startDate: string,
  endDate: string
): Promise<{ date: string; spend: number; impressions: number; clicks: number }[]> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    // Fetch at campaign level for exact precision matching Ads Manager
    // Then aggregate by date to get accurate daily totals
    const params = new URLSearchParams({
      access_token: accessToken,
      time_range: JSON.stringify({ since: startDate, until: endDate }),
      level: "campaign",
      fields: "spend,impressions,clicks,date_start",
      time_increment: "1",
      limit: "500", // Request more results per page
    });
    
    const campaignResults: { date: string; spend: number; impressions: number; clicks: number }[] = [];
    let nextUrl: string | null = `${META_GRAPH_API_URL}/${accountId}/insights?${params.toString()}`;
    let pageCount = 0;
    
    // Handle pagination - keep fetching until no more pages
    while (nextUrl) {
      // Ensure access token is in the URL (Meta sometimes returns relative next URLs)
      const fetchUrl = new URL(nextUrl, META_GRAPH_API_URL);
      if (!fetchUrl.searchParams.has('access_token')) {
        fetchUrl.searchParams.set('access_token', accessToken);
      }
      
      const response: Response = await fetch(fetchUrl.toString());
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || "Failed to fetch daily ad spend");
      }
      
      const data: { data?: any[]; paging?: { next?: string } } = await response.json();
      pageCount++;
      
      // Add results from this page - keep full precision from API
      const pageResults = (data.data || []).map((row: any) => ({
        date: row.date_start,
        spend: parseFloat(row.spend || "0"),
        impressions: parseInt(row.impressions || "0"),
        clicks: parseInt(row.clicks || "0"),
      }));
      
      campaignResults.push(...pageResults);
      
      // Check for next page
      nextUrl = data.paging?.next || null;
      
      console.log(`[meta-ads] Fetched page ${pageCount}: ${pageResults.length} campaign-days, total: ${campaignResults.length}`);
    }
    
    // Aggregate campaign-level data by date with full precision
    const dailyTotals = new Map<string, { spend: number; impressions: number; clicks: number }>();
    
    for (const row of campaignResults) {
      const existing = dailyTotals.get(row.date);
      if (existing) {
        // Use precise addition to avoid floating point errors
        existing.spend = Math.round((existing.spend + row.spend) * 100) / 100;
        existing.impressions += row.impressions;
        existing.clicks += row.clicks;
      } else {
        dailyTotals.set(row.date, {
          spend: Math.round(row.spend * 100) / 100,
          impressions: row.impressions,
          clicks: row.clicks,
        });
      }
    }
    
    // Convert to array format sorted by date
    const allResults = Array.from(dailyTotals.entries())
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => a.date.localeCompare(b.date));
    
    console.log(`[meta-ads] Total fetched: ${campaignResults.length} campaign records -> ${allResults.length} days of ad spend data`);
    return allResults;
  } catch (error) {
    console.error("Error fetching daily ad spend:", error);
    throw error;
  }
}

export async function validateMetaToken(accessToken: string): Promise<{ valid: boolean; userId?: string; error?: string }> {
  try {
    const response = await fetch(
      `${META_GRAPH_API_URL}/me?access_token=${accessToken}`
    );
    
    if (!response.ok) {
      const error = await response.json();
      return { valid: false, error: error.error?.message || "Invalid token" };
    }
    
    const data = await response.json();
    return { valid: true, userId: data.id };
  } catch (error) {
    return { valid: false, error: "Failed to validate token" };
  }
}

export function getMetaOAuthUrl(appId: string, redirectUri: string, state: string): string {
  const scopes = ["ads_read", "ads_management", "business_management"].join(",");
  return `https://www.facebook.com/${META_GRAPH_API_VERSION}/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scopes}&state=${state}&response_type=code`;
}

export async function exchangeCodeForToken(
  code: string,
  appId: string,
  appSecret: string,
  redirectUri: string
): Promise<{ accessToken: string; expiresIn: number }> {
  const response = await fetch(
    `${META_GRAPH_API_URL}/oauth/access_token?client_id=${appId}&client_secret=${appSecret}&code=${code}&redirect_uri=${encodeURIComponent(redirectUri)}`
  );
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || "Failed to exchange code for token");
  }
  
  const data = await response.json();
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in || 5184000, // Default to 60 days
  };
}

export async function getLongLivedToken(
  shortLivedToken: string,
  appId: string,
  appSecret: string
): Promise<{ accessToken: string; expiresIn: number }> {
  const response = await fetch(
    `${META_GRAPH_API_URL}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${shortLivedToken}`
  );
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || "Failed to get long-lived token");
  }
  
  const data = await response.json();
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in || 5184000,
  };
}

export interface MetaAdAccountBalance {
  balance: number;
  currency: string;
  spend_cap: number | null;
  amount_spent: number;
  prepay_id?: string;
  isPrepaid?: boolean;
}

export async function getMetaAdAccountBalance(
  accessToken: string,
  adAccountId: string
): Promise<MetaAdAccountBalance | null> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    const response = await fetch(
      `${META_GRAPH_API_URL}/${accountId}?fields=balance,currency,spend_cap,amount_spent,funding_source_details&access_token=${accessToken}`
    );
    
    if (!response.ok) {
      const error = await response.json();
      console.error("Error fetching Meta ad account balance:", error);
      return null;
    }
    
    const data = await response.json();
    
    // Balance is in cents (or smallest currency unit), divide by 100 for display
    // For prepaid accounts: negative balance = funds available (Meta API convention)
    // For postpaid: balance represents amount owed, not available funds
    const rawBalance = parseFloat(data.balance || "0") / 100;
    
    // Detect funding type - prepaid accounts have a prepay funding source
    const fundingType = data.funding_source_details?.type;
    const isPrepaid = fundingType === 1 || fundingType === 'PREPAID' || !!data.funding_source_details?.prepay_id;
    
    // Only show available funds for prepaid accounts with negative balance
    // Postpaid accounts don't have "available funds" - they bill automatically
    let balance = 0;
    if (isPrepaid && rawBalance < 0) {
      // Prepaid with negative balance = funds available for ads
      balance = Math.abs(rawBalance);
    }
    // All other cases: don't show as available balance
    // - Prepaid with positive balance (unusual, maybe overspent)
    // - Postpaid accounts (billed automatically, no prepaid balance to show)
    
    const spendCap = data.spend_cap ? parseFloat(data.spend_cap) / 100 : null;
    const amountSpent = parseFloat(data.amount_spent || "0") / 100;
    
    return {
      balance,
      currency: data.currency || "INR",
      spend_cap: spendCap,
      amount_spent: amountSpent,
      prepay_id: data.funding_source_details?.id,
      isPrepaid,
    };
  } catch (error) {
    console.error("Error fetching Meta ad account balance:", error);
    return null;
  }
}
