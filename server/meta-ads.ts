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
      `${META_GRAPH_API_URL}/me/adaccounts?fields=id,name,currency,account_status&limit=500&access_token=${accessToken}`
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

// ==================== Active Ads with Landing URLs ====================

export interface MetaAd {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  creative?: {
    id: string;
  };
  adset_id: string;
  campaign_id: string;
}

export interface MetaAdCreative {
  id: string;
  name?: string;
  object_story_spec?: {
    link_data?: {
      link?: string;
      call_to_action?: {
        value?: {
          link?: string;
        };
      };
    };
    video_data?: {
      call_to_action?: {
        value?: {
          link?: string;
        };
      };
    };
  };
  asset_feed_spec?: {
    link_urls?: Array<{ website_url?: string }>;
  };
  link_url?: string;
}

export interface ActiveAdWithUrl {
  adId: string;
  adName: string;
  campaignId: string;
  landingUrl: string | null;
  productHandle: string | null;
}

export async function getActiveAdsWithUrls(
  accessToken: string,
  adAccountId: string
): Promise<ActiveAdWithUrl[]> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    // Fetch active ads with their creatives
    const adsParams = new URLSearchParams({
      access_token: accessToken,
      fields: "id,name,status,effective_status,creative{id},adset_id,campaign_id",
      filtering: JSON.stringify([{ field: "effective_status", operator: "IN", value: ["ACTIVE"] }]),
      limit: "500",
    });
    
    const adsResponse = await fetch(
      `${META_GRAPH_API_URL}/${accountId}/ads?${adsParams.toString()}`
    );
    
    if (!adsResponse.ok) {
      const error = await adsResponse.json();
      throw new Error(error.error?.message || "Failed to fetch ads");
    }
    
    const adsData = await adsResponse.json();
    const ads: MetaAd[] = adsData.data || [];
    
    console.log(`[meta-ads] Found ${ads.length} active ads`);
    
    // Collect creative IDs
    const creativeIds = ads
      .map(ad => ad.creative?.id)
      .filter((id): id is string => !!id);
    
    if (creativeIds.length === 0) {
      return [];
    }
    
    // Fetch creatives with landing URLs in batches
    const creativeMap = new Map<string, string | null>();
    const batchSize = 50;
    
    for (let i = 0; i < creativeIds.length; i += batchSize) {
      const batch = creativeIds.slice(i, i + batchSize);
      
      // Use batch request to get multiple creatives
      const creativePromises = batch.map(async (creativeId) => {
        try {
          const creativeParams = new URLSearchParams({
            access_token: accessToken,
            fields: "id,name,object_story_spec,asset_feed_spec,link_url",
          });
          
          const creativeResponse = await fetch(
            `${META_GRAPH_API_URL}/${creativeId}?${creativeParams.toString()}`
          );
          
          if (!creativeResponse.ok) {
            return { id: creativeId, url: null };
          }
          
          const creative: MetaAdCreative = await creativeResponse.json();
          
          // Extract landing URL from different possible locations
          let landingUrl: string | null = null;
          
          // Check link_url directly
          if (creative.link_url) {
            landingUrl = creative.link_url;
          }
          // Check object_story_spec.link_data
          else if (creative.object_story_spec?.link_data?.link) {
            landingUrl = creative.object_story_spec.link_data.link;
          }
          // Check object_story_spec.link_data.call_to_action
          else if (creative.object_story_spec?.link_data?.call_to_action?.value?.link) {
            landingUrl = creative.object_story_spec.link_data.call_to_action.value.link;
          }
          // Check video_data call_to_action
          else if (creative.object_story_spec?.video_data?.call_to_action?.value?.link) {
            landingUrl = creative.object_story_spec.video_data.call_to_action.value.link;
          }
          // Check asset_feed_spec for dynamic ads
          else if (creative.asset_feed_spec?.link_urls?.[0]?.website_url) {
            landingUrl = creative.asset_feed_spec.link_urls[0].website_url;
          }
          
          return { id: creativeId, url: landingUrl };
        } catch (err) {
          console.error(`Error fetching creative ${creativeId}:`, err);
          return { id: creativeId, url: null };
        }
      });
      
      const results = await Promise.all(creativePromises);
      results.forEach(r => creativeMap.set(r.id, r.url));
    }
    
    // Map ads to their landing URLs and extract product handles
    const activeAds: ActiveAdWithUrl[] = ads.map(ad => {
      const landingUrl = creativeMap.get(ad.creative?.id || '') || null;
      const productHandle = extractProductHandleFromUrl(landingUrl || '');
      
      return {
        adId: ad.id,
        adName: ad.name,
        campaignId: ad.campaign_id,
        landingUrl,
        productHandle,
      };
    });
    
    // Dedupe handles and log summary
    const uniqueHandles = new Set(activeAds.map(a => a.productHandle).filter(Boolean));
    console.log(`[meta-ads] Extracted ${uniqueHandles.size} unique product handles from ${ads.length} active ads`);
    
    return activeAds;
  } catch (error) {
    console.error("Error fetching active ads with URLs:", error);
    throw error;
  }
}

export function extractProductHandleFromUrl(url: string): string | null {
  if (!url) return null;
  
  try {
    // Normalize URL - strip query params and hash
    let cleanUrl = url.split('?')[0].split('#')[0];
    cleanUrl = cleanUrl.toLowerCase();
    
    // Handle various Shopify URL patterns:
    // /products/product-handle
    // /product/product-handle (alternate format)
    // /collections/xxx/products/product-handle
    // /*/products/product-handle (any prefix)
    
    // Pattern 1: /products/handle or /product/handle
    const productsMatch = cleanUrl.match(/\/products?\/([a-z0-9][a-z0-9\-_]*[a-z0-9]|[a-z0-9])/i);
    if (productsMatch) {
      return productsMatch[1].toLowerCase();
    }
    
    // Pattern 2: collections/.../products/handle
    const collectionsMatch = cleanUrl.match(/\/collections\/[^\/]+\/products?\/([a-z0-9][a-z0-9\-_]*[a-z0-9]|[a-z0-9])/i);
    if (collectionsMatch) {
      return collectionsMatch[1].toLowerCase();
    }
    
    return null;
  } catch (err) {
    console.error("Error extracting product handle from URL:", url, err);
    return null;
  }
}

// ==================== ROAS Optimization Engine ====================

export interface MetaCampaign {
  id: string;
  name: string;
  status: string;
  objective: string;
  daily_budget?: string;
  lifetime_budget?: string;
  created_time: string;
  effective_status: string;
}

export interface CampaignWithInsights extends MetaCampaign {
  spend: number;
  revenue: number;
  purchases: number;
  roas: number;
  cpp: number;
  hoursActive: number;
}

export interface OptimizationAction {
  campaignId: string;
  campaignName: string;
  actionType: 'budget_increase' | 'budget_decrease' | 'soft_shutdown' | 'momentum_adjust' | 'suggestion' | 'skip';
  previousBudget: number;
  newBudget: number;
  roas: number;
  cpp: number;
  score: number;
  reason: string;
}

export async function getMetaCampaigns(
  accessToken: string,
  adAccountId: string
): Promise<MetaCampaign[]> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    const params = new URLSearchParams({
      access_token: accessToken,
      fields: "id,name,status,objective,daily_budget,lifetime_budget,created_time,effective_status",
      limit: "500",
    });
    
    const response = await fetch(
      `${META_GRAPH_API_URL}/${accountId}/campaigns?${params.toString()}`
    );
    
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || "Failed to fetch campaigns");
    }
    
    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error("Error fetching Meta campaigns:", error);
    throw error;
  }
}

export async function getCampaignInsightsForOptimization(
  accessToken: string,
  adAccountId: string,
  campaignId: string,
  hoursBack: number = 3
): Promise<{ spend: number; revenue: number; purchases: number }> {
  try {
    const accountId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    
    // Get insights for today at minimum (Meta requires date range)
    const today = new Date().toISOString().split('T')[0];
    
    const params = new URLSearchParams({
      access_token: accessToken,
      time_range: JSON.stringify({ since: today, until: today }),
      fields: "spend,action_values,actions",
      level: "campaign",
      filtering: JSON.stringify([{ field: "campaign.id", operator: "IN", value: [campaignId] }]),
    });
    
    const response = await fetch(
      `${META_GRAPH_API_URL}/${accountId}/insights?${params.toString()}`
    );
    
    if (!response.ok) {
      return { spend: 0, revenue: 0, purchases: 0 };
    }
    
    const data = await response.json();
    const insight = data.data?.[0];
    
    if (!insight) {
      return { spend: 0, revenue: 0, purchases: 0 };
    }
    
    const spend = parseFloat(insight.spend || "0");
    
    // Extract purchase revenue and count
    let revenue = 0;
    let purchases = 0;
    
    if (insight.action_values) {
      const purchaseValue = insight.action_values.find(
        (a: any) => a.action_type === "purchase" || a.action_type === "omni_purchase"
      );
      revenue = parseFloat(purchaseValue?.value || "0");
    }
    
    if (insight.actions) {
      const purchaseAction = insight.actions.find(
        (a: any) => a.action_type === "purchase" || a.action_type === "omni_purchase"
      );
      purchases = parseInt(purchaseAction?.value || "0");
    }
    
    return { spend, revenue, purchases };
  } catch (error) {
    console.error(`Error fetching campaign ${campaignId} insights:`, error);
    return { spend: 0, revenue: 0, purchases: 0 };
  }
}

export async function updateCampaignBudget(
  accessToken: string,
  campaignId: string,
  newBudget: number
): Promise<{ success: boolean; error?: string }> {
  try {
    // Meta API expects budget in cents
    const budgetInCents = Math.round(newBudget * 100);
    
    const response = await fetch(
      `${META_GRAPH_API_URL}/${campaignId}?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ daily_budget: budgetInCents }),
      }
    );
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, error: error.error?.message || "Failed to update budget" };
    }
    
    return { success: true };
  } catch (error: any) {
    console.error(`Error updating campaign ${campaignId} budget:`, error);
    return { success: false, error: error.message || "Unknown error" };
  }
}

export async function updateCampaignStatus(
  accessToken: string,
  campaignId: string,
  status: 'ACTIVE' | 'PAUSED'
): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(
      `${META_GRAPH_API_URL}/${campaignId}?access_token=${accessToken}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      }
    );
    
    if (!response.ok) {
      const error = await response.json();
      return { success: false, error: error.error?.message || "Failed to update campaign status" };
    }
    
    return { success: true };
  } catch (error: any) {
    console.error(`Error updating campaign ${campaignId} status:`, error);
    return { success: false, error: error.message || "Unknown error" };
  }
}

export function calculateCampaignScore(
  roas: number,
  cpp: number,
  targetRoas: number,
  targetCpp: number
): number {
  // Score formula: 60% ROAS performance + 40% CPP efficiency
  // ROAS score: (actual / target) capped at 2x
  // CPP score: (target / actual) capped at 2x (lower CPP = better)
  
  const roasScore = Math.min(roas / targetRoas, 2.0);
  const cppScore = cpp > 0 ? Math.min(targetCpp / cpp, 2.0) : 0;
  
  const score = (roasScore * 0.6) + (cppScore * 0.4);
  
  return Math.round(score * 10000) / 10000;
}

export function determineOptimizationAction(
  campaign: CampaignWithInsights,
  currentBudget: number,
  targetRoas: number,
  targetCpp: number,
  maxHourlyChange: number,
  minBudget: number,
  isNewCampaign: boolean,
  consecutiveHoursAboveTarget: number
): OptimizationAction {
  const score = calculateCampaignScore(campaign.roas, campaign.cpp, targetRoas, targetCpp);
  
  // New campaign protection - only log suggestions, don't change budget
  if (isNewCampaign) {
    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      actionType: 'suggestion',
      previousBudget: currentBudget,
      newBudget: currentBudget,
      roas: campaign.roas,
      cpp: campaign.cpp,
      score,
      reason: `New campaign protection active. Score: ${score.toFixed(2)}`,
    };
  }
  
  // No spend yet - skip optimization
  if (campaign.spend === 0) {
    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      actionType: 'skip',
      previousBudget: currentBudget,
      newBudget: currentBudget,
      roas: 0,
      cpp: 0,
      score: 0,
      reason: 'No spend data yet',
    };
  }
  
  // Determine action based on score thresholds
  let actionType: OptimizationAction['actionType'] = 'skip';
  let budgetMultiplier = 1.0;
  let reason = '';
  
  if (score >= 1.2) {
    // Strong performer - increase budget
    actionType = 'budget_increase';
    
    // Momentum bonus: +5% extra for each consecutive hour above target
    const momentumBonus = Math.min(consecutiveHoursAboveTarget * 0.05, 0.20);
    budgetMultiplier = 1 + maxHourlyChange + momentumBonus;
    reason = `High score (${score.toFixed(2)}). ROAS: ${campaign.roas.toFixed(2)}, CPP: ₹${campaign.cpp.toFixed(0)}`;
    
    if (momentumBonus > 0) {
      reason += `. Momentum bonus: +${(momentumBonus * 100).toFixed(0)}%`;
      actionType = 'momentum_adjust';
    }
  } else if (score >= 0.8) {
    // Moderate performer - maintain budget
    actionType = 'skip';
    reason = `Moderate score (${score.toFixed(2)}). Maintaining budget.`;
  } else if (score >= 0.5) {
    // Underperformer - decrease budget
    actionType = 'budget_decrease';
    budgetMultiplier = 1 - (maxHourlyChange * 0.5); // Decrease at half rate
    reason = `Low score (${score.toFixed(2)}). Reducing budget.`;
  } else {
    // Poor performer - soft shutdown (reduce to minimum)
    actionType = 'soft_shutdown';
    budgetMultiplier = 0;
    reason = `Very low score (${score.toFixed(2)}). Soft shutdown to minimum budget.`;
  }
  
  // Calculate new budget with constraints
  let newBudget = currentBudget * budgetMultiplier;
  
  if (actionType === 'soft_shutdown') {
    newBudget = minBudget;
  } else {
    newBudget = Math.max(newBudget, minBudget);
  }
  
  // Round to 2 decimal places
  newBudget = Math.round(newBudget * 100) / 100;
  
  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    actionType,
    previousBudget: currentBudget,
    newBudget,
    roas: campaign.roas,
    cpp: campaign.cpp,
    score,
    reason,
  };
}
