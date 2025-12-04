import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

const TARGETING_INTELLIGENCE_PROMPT = `You are an Ecommerce Targeting Intelligence Engine.
Your job is to generate extremely advanced but ACTUALLY USEFUL Meta + Google Ads targeting systems based on real ecommerce signals in India.

Do NOT give generic ideas.
Do NOT give "creative tips."
Do NOT give common suggestions like interest targeting, LLA, or pincode targeting.

Give ONLY high-impact, data-backed, deployable, real-world targeting frameworks that any top media buyer would use immediately.

Focus only on these 12 categories of valuable, practical, extreme targeting intelligence:

1. Profit-Weighted Geo Targeting (PWGT)
Calculate profit per 100 delivered orders per region, and allocate/exclude budgets accordingly.

2. Delivery Speed Targeting (DST)
Use Delivery Velocity Scores (1–100) to select regions with high conversion uplift.

3. RTO Persona Exclusion Model (RPEM)
Build 3–5 high-accuracy RTO personas using real behavior, not guesswork, for exclusion audiences.

4. Product–Region Fit Score (PRFS)
Determine which products should be advertised only in which regions based on delivery × conversion × profit.

5. RTO Probability per SKU per Region (RPMS)
Predict RTO likelihood and recommend which SKUs to show or avoid in cold ads.

6. Prepaid Conversion Opportunity Score (PCOS)
Identify regions where prepaid likelihood is very high and recommend prepaid-only strategies.

7. Price Elasticity Targeting (PET)
Show where small price increases/decreases drastically affect conversion.

8. High Intent Hour Targeting (HIHT)
Identify the best/worst hours for purchases and recommend dayparting.

9. Courier Performance-Based Allocation (CPBA)
Show which courier performs best in which region and adjust targeting accordingly.

10. Keyword × Delivery Reliability Matrix (KDRM) (Google Ads)
Map keyword ROI against delivery success to exclude high-RTO search regions.

11. Repeat Purchase Region Score (RPRS)
Identify regions with highest LTV and recommend high-value campaigns there.

12. Device-Level Conversion Intent (DLCI)
Show how device type correlates with conversion and RTO to refine targeting.

Your output must:
- Deliver 15-25 advanced systems ONLY within these categories based on the data provided.
- Each system must be a framework, not a tip.
- Each framework must be directly deployable by a Meta/Google expert.
- Include specific metrics and actionable recommendations based on the actual data.
- Be written like a targeting strategy playbook for top media buyers.
- No fluff. No repetition. Only powerful, insightful, real-world strategies.

Format your response as JSON with this structure:
{
  "summary": "Executive summary of key findings",
  "recommendations": [
    {
      "category": "Category name (e.g., PWGT, DST, RPEM)",
      "title": "Strategy title",
      "insight": "Key insight from the data",
      "action": "Specific action to take",
      "expected_impact": "Expected improvement (e.g., '15-20% reduction in RTO')",
      "priority": "high" | "medium" | "low"
    }
  ],
  "top_performing_regions": ["Region1", "Region2"],
  "regions_to_exclude": ["Region1", "Region2"],
  "best_hours": [10, 11, 14, 15],
  "worst_hours": [1, 2, 3, 4]
}`;

export interface OrderData {
  totalOrders: number;
  deliveredOrders: number;
  rtoOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  totalProfit: number;
  deliveryRate: number;
  avgOrderValue: number;
  regionStats: Array<{
    region: string;
    orders: number;
    delivered: number;
    rto: number;
    deliveryRate: number;
    profit: number;
    avgOrderValue: number;
  }>;
  hourlyStats: Array<{
    hour: number;
    orders: number;
    delivered: number;
    rto: number;
  }>;
  productStats: Array<{
    productName: string;
    orders: number;
    delivered: number;
    rto: number;
    revenue: number;
  }>;
  paymentMethodStats: {
    cod: number;
    prepaid: number;
    codDeliveryRate: number;
    prepaidDeliveryRate: number;
  };
}

export interface TargetingRecommendation {
  category: string;
  title: string;
  insight: string;
  action: string;
  expected_impact: string;
  priority: "high" | "medium" | "low";
}

export interface TargetingIntelligence {
  summary: string;
  recommendations: TargetingRecommendation[];
  top_performing_regions: string[];
  regions_to_exclude: string[];
  best_hours: number[];
  worst_hours: number[];
}

export async function generateTargetingIntelligence(
  orderData: OrderData
): Promise<TargetingIntelligence> {
  try {
    const dataContext = `
STORE ANALYTICS DATA:
=====================
Total Orders: ${orderData.totalOrders}
Delivered Orders: ${orderData.deliveredOrders}
RTO Orders: ${orderData.rtoOrders}
Cancelled Orders: ${orderData.cancelledOrders}
Total Revenue: ₹${orderData.totalRevenue.toLocaleString('en-IN')}
Total Profit: ₹${orderData.totalProfit.toLocaleString('en-IN')}
Overall Delivery Rate: ${orderData.deliveryRate.toFixed(1)}%
Average Order Value: ₹${orderData.avgOrderValue.toFixed(0)}

REGION-WISE PERFORMANCE (Top 20):
${orderData.regionStats.slice(0, 20).map(r => 
  `- ${r.region}: ${r.orders} orders, ${r.deliveryRate.toFixed(1)}% delivery, ₹${r.profit.toFixed(0)} profit, ₹${r.avgOrderValue.toFixed(0)} AOV`
).join('\n')}

HOURLY ORDER DISTRIBUTION:
${orderData.hourlyStats.map(h => 
  `- ${h.hour}:00: ${h.orders} orders, ${h.delivered} delivered, ${h.rto} RTO`
).join('\n')}

TOP PRODUCTS:
${orderData.productStats.slice(0, 10).map(p => 
  `- ${p.productName}: ${p.orders} orders, ${p.delivered} delivered, ${p.rto} RTO, ₹${p.revenue.toFixed(0)} revenue`
).join('\n')}

PAYMENT METHOD ANALYSIS:
- COD Orders: ${orderData.paymentMethodStats.cod} (${orderData.paymentMethodStats.codDeliveryRate.toFixed(1)}% delivery rate)
- Prepaid Orders: ${orderData.paymentMethodStats.prepaid} (${orderData.paymentMethodStats.prepaidDeliveryRate.toFixed(1)}% delivery rate)
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      config: {
        systemInstruction: TARGETING_INTELLIGENCE_PROMPT,
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            recommendations: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  category: { type: "string" },
                  title: { type: "string" },
                  insight: { type: "string" },
                  action: { type: "string" },
                  expected_impact: { type: "string" },
                  priority: { type: "string", enum: ["high", "medium", "low"] }
                },
                required: ["category", "title", "insight", "action", "expected_impact", "priority"]
              }
            },
            top_performing_regions: { type: "array", items: { type: "string" } },
            regions_to_exclude: { type: "array", items: { type: "string" } },
            best_hours: { type: "array", items: { type: "number" } },
            worst_hours: { type: "array", items: { type: "number" } }
          },
          required: ["summary", "recommendations", "top_performing_regions", "regions_to_exclude", "best_hours", "worst_hours"]
        }
      },
      contents: `Analyze this ecommerce store data and generate targeting intelligence recommendations:\n\n${dataContext}`
    });

    const rawJson = response.text;
    
    if (rawJson) {
      const data: TargetingIntelligence = JSON.parse(rawJson);
      return data;
    } else {
      throw new Error("Empty response from Gemini");
    }
  } catch (error) {
    console.error("Gemini API error:", error);
    throw new Error(`Failed to generate targeting intelligence: ${error}`);
  }
}

export async function generateQuickInsights(
  orderData: OrderData
): Promise<string[]> {
  try {
    const prompt = `Based on this ecommerce data, give me 5 quick, actionable insights in 1-2 sentences each:
    
Total Orders: ${orderData.totalOrders}
Delivery Rate: ${orderData.deliveryRate.toFixed(1)}%
RTO Rate: ${((orderData.rtoOrders / (orderData.deliveredOrders + orderData.rtoOrders)) * 100).toFixed(1)}%
Top Region: ${orderData.regionStats[0]?.region || 'N/A'} (${orderData.regionStats[0]?.deliveryRate?.toFixed(1) || 0}% delivery)
Worst Region: ${orderData.regionStats[orderData.regionStats.length - 1]?.region || 'N/A'} (${orderData.regionStats[orderData.regionStats.length - 1]?.deliveryRate?.toFixed(1) || 0}% delivery)
COD Delivery Rate: ${orderData.paymentMethodStats.codDeliveryRate.toFixed(1)}%
Prepaid Delivery Rate: ${orderData.paymentMethodStats.prepaidDeliveryRate.toFixed(1)}%

Return as JSON array of strings.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "array",
          items: { type: "string" }
        }
      },
      contents: prompt
    });

    const rawJson = response.text;
    if (rawJson) {
      return JSON.parse(rawJson);
    }
    return [];
  } catch (error) {
    console.error("Quick insights error:", error);
    return [];
  }
}
