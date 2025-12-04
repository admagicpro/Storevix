import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

// Real India Ecommerce Data
export const INDIA_ECOMMERCE_DATA = {
  cityTiers: {
    tier1: {
      cities: ["Mumbai", "Delhi", "Bangalore", "Chennai", "Kolkata", "Hyderabad", "Pune", "Ahmedabad"],
      characteristics: {
        avgOrderValue: 1800,
        prepaidRate: 65,
        deliveryRate: 92,
        returnRate: 8,
        premiumProducts: true,
        fashionIndex: 85,
        electronicsIndex: 90,
        beautyIndex: 88
      }
    },
    tier2: {
      cities: ["Jaipur", "Lucknow", "Chandigarh", "Indore", "Nagpur", "Coimbatore", "Kochi", "Visakhapatnam", "Bhopal", "Patna", "Vadodara", "Surat", "Ludhiana", "Agra", "Nashik", "Rajkot", "Varanasi", "Amritsar", "Allahabad", "Ranchi"],
      characteristics: {
        avgOrderValue: 1200,
        prepaidRate: 45,
        deliveryRate: 85,
        returnRate: 12,
        premiumProducts: false,
        fashionIndex: 75,
        electronicsIndex: 70,
        beautyIndex: 72
      }
    },
    tier3: {
      cities: ["Smaller towns", "Rural areas"],
      characteristics: {
        avgOrderValue: 800,
        prepaidRate: 25,
        deliveryRate: 75,
        returnRate: 18,
        premiumProducts: false,
        fashionIndex: 60,
        electronicsIndex: 55,
        beautyIndex: 58
      }
    }
  },
  
  statePerformance: {
    highPerformance: {
      states: ["Maharashtra", "Karnataka", "Tamil Nadu", "Gujarat", "Delhi NCR", "Telangana"],
      deliveryRate: 88,
      rtoRate: 12,
      prepaidRate: 55
    },
    mediumPerformance: {
      states: ["Uttar Pradesh", "Rajasthan", "Madhya Pradesh", "West Bengal", "Kerala", "Punjab", "Haryana"],
      deliveryRate: 78,
      rtoRate: 22,
      prepaidRate: 40
    },
    challenging: {
      states: ["Bihar", "Jharkhand", "Odisha", "Assam", "Chhattisgarh", "Uttarakhand", "Jammu & Kashmir", "Northeast States"],
      deliveryRate: 65,
      rtoRate: 35,
      prepaidRate: 25
    }
  },

  demographics: {
    ecommerceUsers: {
      ageGroups: {
        "18-24": { percentage: 28, behavior: "Trend-driven, price-sensitive, high engagement on social" },
        "25-34": { percentage: 35, behavior: "Highest spenders, brand-conscious, career-focused purchases" },
        "35-44": { percentage: 22, behavior: "Family-oriented, practical purchases, value quality" },
        "45-54": { percentage: 10, behavior: "Health-focused, home improvement, gifting" },
        "55+": { percentage: 5, behavior: "Health products, traditional items, lower tech adoption" }
      },
      genderSplit: {
        male: 58,
        female: 42
      }
    }
  },

  categoryBenchmarks: {
    fashion: {
      avgCPA: 150,
      avgCTR: 1.8,
      conversionRate: 2.5,
      bestGender: "female",
      bestAge: "18-34",
      peakHours: [10, 11, 20, 21, 22],
      peakDays: ["Friday", "Saturday", "Sunday"]
    },
    electronics: {
      avgCPA: 300,
      avgCTR: 1.2,
      conversionRate: 1.8,
      bestGender: "male",
      bestAge: "25-44",
      peakHours: [12, 13, 19, 20, 21],
      peakDays: ["Saturday", "Sunday", "Monday"]
    },
    beauty: {
      avgCPA: 120,
      avgCTR: 2.2,
      conversionRate: 3.0,
      bestGender: "female",
      bestAge: "18-34",
      peakHours: [10, 11, 19, 20, 21],
      peakDays: ["Thursday", "Friday", "Saturday"]
    },
    homeDecor: {
      avgCPA: 200,
      avgCTR: 1.5,
      conversionRate: 2.0,
      bestGender: "female",
      bestAge: "25-44",
      peakHours: [11, 12, 20, 21],
      peakDays: ["Saturday", "Sunday"]
    },
    fitness: {
      avgCPA: 180,
      avgCTR: 1.6,
      conversionRate: 2.2,
      bestGender: "both",
      bestAge: "18-34",
      peakHours: [6, 7, 18, 19, 20],
      peakDays: ["Monday", "Tuesday", "Sunday"]
    },
    kids: {
      avgCPA: 140,
      avgCTR: 2.0,
      conversionRate: 2.8,
      bestGender: "female",
      bestAge: "25-44",
      peakHours: [10, 11, 14, 15, 21],
      peakDays: ["Saturday", "Sunday"]
    }
  }
};

// Real Meta Ads Interest Categories
export const META_INTERESTS_DATABASE = {
  fashion: {
    primary: [
      "Online shopping", "Fashion accessories", "Clothing", "Women's clothing", "Men's clothing",
      "Streetwear", "Luxury goods", "Fast fashion", "Sustainable fashion"
    ],
    secondary: [
      "Instagram", "Fashion magazines", "Beauty", "Lifestyle", "Shopping and fashion",
      "Fashion design", "Boutique", "Fashion blogger"
    ],
    behaviors: [
      "Engaged shoppers", "Online buyers", "Fashion-forward", "Trend followers"
    ]
  },
  electronics: {
    primary: [
      "Consumer electronics", "Gadgets", "Smartphones", "Laptops", "Gaming",
      "Tech enthusiasts", "Home electronics", "Wearable technology"
    ],
    secondary: [
      "Technology", "Mobile phones", "Computer hardware", "Audio equipment",
      "Smart home", "Photography", "Video games"
    ],
    behaviors: [
      "Technology early adopters", "Online buyers", "Engaged shoppers"
    ]
  },
  beauty: {
    primary: [
      "Beauty", "Cosmetics", "Skincare", "Makeup", "Hair care",
      "Natural beauty", "K-beauty", "Luxury beauty"
    ],
    secondary: [
      "Self-care", "Wellness", "Fashion", "Lifestyle", "Health and beauty",
      "Beauty salons", "Nail art"
    ],
    behaviors: [
      "Beauty buyers", "Engaged shoppers", "Health and beauty shoppers"
    ]
  },
  homeDecor: {
    primary: [
      "Home decor", "Interior design", "Furniture", "Home improvement",
      "DIY", "Home & Garden", "Kitchen appliances"
    ],
    secondary: [
      "Architecture", "Design", "Renovation", "Minimalism",
      "Modern design", "Traditional decor"
    ],
    behaviors: [
      "Home improvement enthusiasts", "New homeowners", "Engaged shoppers"
    ]
  },
  fitness: {
    primary: [
      "Fitness and wellness", "Gym", "Yoga", "Running", "Weight training",
      "Sports", "Nutrition", "Health supplements"
    ],
    secondary: [
      "Healthy lifestyle", "Outdoor activities", "Athletic wear",
      "Personal training", "CrossFit", "Meditation"
    ],
    behaviors: [
      "Health and fitness", "Gym members", "Active lifestyle"
    ]
  },
  kids: {
    primary: [
      "Parenting", "Baby products", "Children's clothing", "Toys",
      "Kids education", "Family", "Maternity"
    ],
    secondary: [
      "New parents", "Pregnancy", "Kids activities", "School supplies",
      "Kids entertainment", "Child development"
    ],
    behaviors: [
      "Parents with children (0-12)", "New parents", "Family-focused"
    ]
  },
  jewelry: {
    primary: [
      "Jewelry", "Fashion jewelry", "Gold jewelry", "Silver jewelry",
      "Watches", "Accessories", "Luxury accessories"
    ],
    secondary: [
      "Wedding planning", "Gifts", "Fashion", "Luxury lifestyle",
      "Traditional jewelry", "Designer accessories"
    ],
    behaviors: [
      "Jewelry buyers", "Gift givers", "Luxury shoppers"
    ]
  },
  food: {
    primary: [
      "Food and drink", "Cooking", "Recipes", "Healthy eating",
      "Organic food", "Snacks", "Beverages"
    ],
    secondary: [
      "Foodie", "Restaurant reviews", "Cooking enthusiasts",
      "Baking", "Kitchen gadgets", "Meal planning"
    ],
    behaviors: [
      "Food and beverage buyers", "Cooking enthusiasts", "Health-conscious"
    ]
  }
};

// Product URL Scraper using fetch
export async function scrapeProductUrl(url: string): Promise<{
  title: string;
  description: string;
  price: string;
  currency: string;
  images: string[];
  category: string;
  brand: string;
  rawHtml?: string;
}> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      }
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch URL: ${response.status}`);
    }

    const html = await response.text();
    
    // Extract product info using regex patterns
    let title = "";
    let description = "";
    let price = "";
    let currency = "INR";
    let images: string[] = [];
    let category = "";
    let brand = "";

    // Extract title
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch) title = titleMatch[1].trim();
    
    // Try Open Graph title
    const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
    if (ogTitleMatch) title = ogTitleMatch[1].trim();

    // Extract description
    const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);
    if (descMatch) description = descMatch[1].trim();
    
    const ogDescMatch = html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
    if (ogDescMatch) description = ogDescMatch[1].trim();

    // Extract price - multiple patterns for different sites
    const pricePatterns = [
      /["']price["']\s*:\s*["']?(\d+(?:,\d+)*(?:\.\d+)?)["']?/i,
      /₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/,
      /Rs\.?\s*(\d+(?:,\d+)*(?:\.\d+)?)/i,
      /INR\s*(\d+(?:,\d+)*(?:\.\d+)?)/i,
      /<span[^>]*class=["'][^"']*price[^"']*["'][^>]*>[^<]*(\d+(?:,\d+)*(?:\.\d+)?)/i,
      /data-price=["'](\d+(?:,\d+)*(?:\.\d+)?)["']/i
    ];
    
    for (const pattern of pricePatterns) {
      const match = html.match(pattern);
      if (match) {
        price = match[1].replace(/,/g, '');
        break;
      }
    }

    // Extract images
    const ogImageMatch = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
    if (ogImageMatch) images.push(ogImageMatch[1]);
    
    // Find product images using exec loop
    const imgRegex = /<img[^>]*src=["']([^"']+)["'][^>]*>/gi;
    let imgMatch;
    while ((imgMatch = imgRegex.exec(html)) !== null) {
      const src = imgMatch[1];
      if (src.includes('product') || src.includes('cdn') || src.includes('shopify')) {
        if (!images.includes(src) && images.length < 5) {
          images.push(src);
        }
      }
    }

    // Try to extract category from JSON-LD
    const jsonLdMatch = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    if (jsonLdMatch) {
      for (const script of jsonLdMatch) {
        try {
          const jsonContent = script.replace(/<script[^>]*>|<\/script>/gi, '');
          const data = JSON.parse(jsonContent);
          if (data['@type'] === 'Product') {
            if (data.name) title = data.name;
            if (data.description) description = data.description;
            if (data.brand?.name) brand = data.brand.name;
            if (data.category) category = data.category;
            if (data.offers?.price) price = String(data.offers.price);
            if (data.image) {
              const productImages = Array.isArray(data.image) ? data.image : [data.image];
              images = [...productImages, ...images].slice(0, 5);
            }
          }
        } catch (e) {
          // JSON parse error, continue
        }
      }
    }

    // Detect category from title/description
    const lowerTitle = (title + " " + description).toLowerCase();
    if (lowerTitle.match(/dress|shirt|jeans|kurta|saree|t-shirt|top|bottom|clothing|fashion|wear/)) {
      category = category || "Fashion";
    } else if (lowerTitle.match(/phone|laptop|tablet|electronic|gadget|headphone|speaker|charger|cable/)) {
      category = category || "Electronics";
    } else if (lowerTitle.match(/cream|serum|makeup|lipstick|foundation|skincare|beauty|cosmetic|perfume/)) {
      category = category || "Beauty";
    } else if (lowerTitle.match(/decor|furniture|home|kitchen|lamp|curtain|bed|sofa|table/)) {
      category = category || "Home Decor";
    } else if (lowerTitle.match(/gym|fitness|yoga|protein|supplement|workout|exercise|sports/)) {
      category = category || "Fitness";
    } else if (lowerTitle.match(/kid|baby|child|toy|diaper|infant|toddler/)) {
      category = category || "Kids";
    } else if (lowerTitle.match(/ring|necklace|earring|bracelet|jewelry|jewellery|gold|silver|pendant/)) {
      category = category || "Jewelry";
    } else if (lowerTitle.match(/food|snack|chocolate|coffee|tea|organic|healthy|drink/)) {
      category = category || "Food";
    }

    return {
      title: title || "Unknown Product",
      description: description || "",
      price: price || "0",
      currency,
      images,
      category: category || "General",
      brand: brand || "",
      rawHtml: html.substring(0, 5000) // Keep first 5000 chars for AI analysis
    };
  } catch (error: any) {
    console.error("Scraping error:", error);
    throw new Error(`Failed to scrape product: ${error.message}`);
  }
}

// Product Research AI Prompt
const PRODUCT_RESEARCH_PROMPT = `You are an expert Indian ecommerce and Meta/Google Ads strategist with 10+ years of experience running profitable campaigns in India.

Analyze the given product and provide HIGHLY SPECIFIC, ACTIONABLE targeting recommendations based on real-world India market data.

Your response must be based on:
1. The product details provided
2. Real India ecommerce benchmarks (provided)
3. Actual Meta Ads interest categories that EXIST in Meta Ads Manager
4. Indian consumer behavior patterns and purchasing psychology

CRITICAL RULES:
- All interests MUST be real Meta Ads interests that exist in Ads Manager (not made-up categories)
- All locations must be specific Indian cities/states
- Budget recommendations must be in INR with realistic amounts
- Age groups must follow Meta's format: 18-24, 25-34, 35-44, 45-54, 55-64, 65+
- Provide EXACT numbers, not ranges where possible

Provide your analysis in this JSON structure:
{
  "productSummary": "Brief 1-2 line product description highlighting key selling points",
  "productCategory": "Detected category",
  "pricePoint": "Budget (under ₹500) / Mid-range (₹500-2000) / Premium (₹2000+)",
  
  "demographics": {
    "primaryAge": "e.g., 25-34 (must be exact Meta age bracket)",
    "secondaryAge": "e.g., 18-24",
    "gender": "Male/Female/All",
    "genderSplit": { "male": 40, "female": 60 },
    "incomeLevel": "Low/Middle/Upper-Middle/High",
    "occupations": ["Working Professionals", "Students", "Homemakers", etc.],
    "devicePreference": "Mobile-first / Desktop / Both",
    "languages": ["Hindi", "English", "Regional languages if applicable"],
    "reasoning": "Detailed explanation of why this demographic with specific data points"
  },
  
  "interests": {
    "primary": ["EXACT Meta Ads interest names that exist - minimum 5"],
    "secondary": ["Additional interests for expansion - minimum 5"],
    "behaviors": ["Engaged Shoppers", "Online Buyers", "Mobile payment users", etc.],
    "exclusions": ["Interests to EXCLUDE to avoid wasted spend"],
    "lookalikeBase": "Description of ideal customer for lookalike creation",
    "customAudienceIdeas": ["Website visitors", "Video viewers", "Engagement audience"]
  },
  
  "locations": {
    "tier1Cities": ["Specific cities to target with expected performance"],
    "tier2Cities": ["Tier 2 cities with good potential"],
    "bestStates": ["States with highest delivery rates for this category"],
    "statesToAvoid": ["States with high RTO risk - specific names"],
    "pincodeStrategy": "Target metros only / Expand to tier 2 / Nationwide",
    "radiusTargeting": "Recommended radius around metros (km)",
    "reasoning": "Why these locations based on category performance data"
  },
  
  "adStrategy": {
    "recommendedBudget": {
      "daily": "₹XXX - exact amount in INR",
      "testing": "₹XXX for 7-day testing phase",
      "scaling": "₹XXX when scaling profitable ads"
    },
    "expectedCPA": "₹XXX expected cost per purchase",
    "expectedCTR": "X.X% expected click-through rate",
    "expectedCPC": "₹XX expected cost per click",
    "expectedROAS": "X.X expected return on ad spend",
    "bestDays": ["Specific days with highest conversion"],
    "bestHours": [10, 11, 20, 21],
    "worstHours": [2, 3, 4, 5],
    "campaignStructure": {
      "testingCampaign": "How to structure testing campaign",
      "scalingCampaign": "How to structure scaling campaign"
    },
    "biddingStrategy": "Lowest cost / Cost cap / Bid cap with recommended amounts",
    "creativeAngles": ["Specific angle 1 with example", "Angle 2", "Angle 3", "Angle 4", "Angle 5"],
    "copyHooks": ["Specific hook 1 in Hindi/English", "Hook 2", "Hook 3", "Hook 4", "Hook 5"],
    "paymentStrategy": "COD focus / Prepaid incentive / Mixed approach with reasoning",
    "adFormats": ["Recommended ad formats: Carousel, Video, Static, Collection"]
  },
  
  "competitorInsights": {
    "marketSaturation": "Low/Medium/High with explanation",
    "pricingPosition": "Where this price stands vs competitors",
    "differentiators": ["Unique selling points to highlight"],
    "competitorWeaknesses": ["Gaps in competitor offerings to exploit"]
  },
  
  "warnings": ["Red flags, risks, and things to watch out for"],
  "quickWins": ["Immediate actionable tips for quick results - minimum 5"]
}`;

export interface ProductResearchResult {
  productSummary: string;
  productCategory: string;
  pricePoint: string;
  demographics: {
    primaryAge: string;
    secondaryAge: string;
    gender: string;
    genderSplit: { male: number; female: number };
    incomeLevel: string;
    occupations: string[];
    devicePreference: string;
    languages: string[];
    reasoning: string;
  };
  interests: {
    primary: string[];
    secondary: string[];
    behaviors: string[];
    exclusions: string[];
    lookalikeBase: string;
    customAudienceIdeas: string[];
  };
  locations: {
    tier1Cities: string[];
    tier2Cities: string[];
    bestStates: string[];
    statesToAvoid: string[];
    pincodeStrategy: string;
    radiusTargeting: string;
    reasoning: string;
  };
  adStrategy: {
    recommendedBudget: {
      daily: string;
      testing: string;
      scaling: string;
    };
    expectedCPA: string;
    expectedCTR: string;
    expectedCPC: string;
    expectedROAS: string;
    bestDays: string[];
    bestHours: number[];
    worstHours: number[];
    campaignStructure: {
      testingCampaign: string;
      scalingCampaign: string;
    };
    biddingStrategy: string;
    creativeAngles: string[];
    copyHooks: string[];
    paymentStrategy: string;
    adFormats: string[];
  };
  competitorInsights: {
    marketSaturation: string;
    pricingPosition: string;
    differentiators: string[];
    competitorWeaknesses: string[];
  };
  warnings: string[];
  quickWins: string[];
}

export async function analyzeProductForTargeting(
  productData: {
    title: string;
    description: string;
    price: string;
    category: string;
    brand: string;
    images: string[];
  },
  storeData?: {
    topStates?: string[];
    worstStates?: string[];
    avgDeliveryRate?: number;
    avgOrderValue?: number;
  }
): Promise<ProductResearchResult> {
  try {
    // Get category-specific benchmarks
    const categoryKey = productData.category.toLowerCase().replace(/\s+/g, '') as keyof typeof INDIA_ECOMMERCE_DATA.categoryBenchmarks;
    const categoryBenchmarks = INDIA_ECOMMERCE_DATA.categoryBenchmarks[categoryKey] || INDIA_ECOMMERCE_DATA.categoryBenchmarks.fashion;
    
    // Get relevant interests
    const categoryInterests = META_INTERESTS_DATABASE[categoryKey as keyof typeof META_INTERESTS_DATABASE] || META_INTERESTS_DATABASE.fashion;

    const contextData = `
PRODUCT INFORMATION:
====================
Title: ${productData.title}
Description: ${productData.description}
Price: ₹${productData.price}
Detected Category: ${productData.category}
Brand: ${productData.brand || 'Unknown'}

INDIA ECOMMERCE BENCHMARKS FOR ${productData.category.toUpperCase()}:
=================================================================
Average CPA: ₹${categoryBenchmarks.avgCPA}
Average CTR: ${categoryBenchmarks.avgCTR}%
Conversion Rate: ${categoryBenchmarks.conversionRate}%
Best Gender: ${categoryBenchmarks.bestGender}
Best Age Group: ${categoryBenchmarks.bestAge}
Peak Hours: ${categoryBenchmarks.peakHours.join(', ')}
Peak Days: ${categoryBenchmarks.peakDays.join(', ')}

AVAILABLE META ADS INTERESTS FOR THIS CATEGORY:
================================================
Primary Interests: ${categoryInterests.primary.join(', ')}
Secondary Interests: ${categoryInterests.secondary.join(', ')}
Behaviors: ${categoryInterests.behaviors.join(', ')}

INDIA LOCATION DATA:
====================
Tier 1 Cities (High AOV, High Prepaid): ${INDIA_ECOMMERCE_DATA.cityTiers.tier1.cities.join(', ')}
- Prepaid Rate: ${INDIA_ECOMMERCE_DATA.cityTiers.tier1.characteristics.prepaidRate}%
- Delivery Rate: ${INDIA_ECOMMERCE_DATA.cityTiers.tier1.characteristics.deliveryRate}%

Tier 2 Cities (Medium AOV, Medium Prepaid): ${INDIA_ECOMMERCE_DATA.cityTiers.tier2.cities.slice(0, 10).join(', ')}
- Prepaid Rate: ${INDIA_ECOMMERCE_DATA.cityTiers.tier2.characteristics.prepaidRate}%
- Delivery Rate: ${INDIA_ECOMMERCE_DATA.cityTiers.tier2.characteristics.deliveryRate}%

High-Performing States: ${INDIA_ECOMMERCE_DATA.statePerformance.highPerformance.states.join(', ')}
Challenging States (High RTO): ${INDIA_ECOMMERCE_DATA.statePerformance.challenging.states.join(', ')}

${storeData ? `
YOUR STORE'S HISTORICAL DATA:
=============================
Top Performing States: ${storeData.topStates?.join(', ') || 'N/A'}
Worst States (High RTO): ${storeData.worstStates?.join(', ') || 'N/A'}
Average Delivery Rate: ${storeData.avgDeliveryRate?.toFixed(1) || 'N/A'}%
Average Order Value: ₹${storeData.avgOrderValue?.toFixed(0) || 'N/A'}
` : ''}

INDIAN CONSUMER DEMOGRAPHICS:
=============================
18-24 (${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['18-24'].percentage}%): ${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['18-24'].behavior}
25-34 (${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['25-34'].percentage}%): ${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['25-34'].behavior}
35-44 (${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['35-44'].percentage}%): ${INDIA_ECOMMERCE_DATA.demographics.ecommerceUsers.ageGroups['35-44'].behavior}
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.0-flash",
      config: {
        systemInstruction: PRODUCT_RESEARCH_PROMPT,
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          required: ["productSummary", "productCategory", "pricePoint", "demographics", "interests", "locations", "adStrategy", "competitorInsights", "warnings", "quickWins"],
          properties: {
            productSummary: { type: "string" },
            productCategory: { type: "string" },
            pricePoint: { type: "string" },
            demographics: {
              type: "object",
              required: ["primaryAge", "secondaryAge", "gender", "genderSplit", "incomeLevel", "occupations", "devicePreference", "languages", "reasoning"],
              properties: {
                primaryAge: { type: "string" },
                secondaryAge: { type: "string" },
                gender: { type: "string" },
                genderSplit: {
                  type: "object",
                  required: ["male", "female"],
                  properties: {
                    male: { type: "number" },
                    female: { type: "number" }
                  }
                },
                incomeLevel: { type: "string" },
                occupations: { type: "array", items: { type: "string" } },
                devicePreference: { type: "string" },
                languages: { type: "array", items: { type: "string" } },
                reasoning: { type: "string" }
              }
            },
            interests: {
              type: "object",
              required: ["primary", "secondary", "behaviors", "exclusions", "lookalikeBase", "customAudienceIdeas"],
              properties: {
                primary: { type: "array", items: { type: "string" } },
                secondary: { type: "array", items: { type: "string" } },
                behaviors: { type: "array", items: { type: "string" } },
                exclusions: { type: "array", items: { type: "string" } },
                lookalikeBase: { type: "string" },
                customAudienceIdeas: { type: "array", items: { type: "string" } }
              }
            },
            locations: {
              type: "object",
              required: ["tier1Cities", "tier2Cities", "bestStates", "statesToAvoid", "pincodeStrategy", "radiusTargeting", "reasoning"],
              properties: {
                tier1Cities: { type: "array", items: { type: "string" } },
                tier2Cities: { type: "array", items: { type: "string" } },
                bestStates: { type: "array", items: { type: "string" } },
                statesToAvoid: { type: "array", items: { type: "string" } },
                pincodeStrategy: { type: "string" },
                radiusTargeting: { type: "string" },
                reasoning: { type: "string" }
              }
            },
            adStrategy: {
              type: "object",
              required: ["recommendedBudget", "expectedCPA", "expectedCTR", "expectedCPC", "expectedROAS", "bestDays", "bestHours", "worstHours", "campaignStructure", "biddingStrategy", "creativeAngles", "copyHooks", "paymentStrategy", "adFormats"],
              properties: {
                recommendedBudget: {
                  type: "object",
                  required: ["daily", "testing", "scaling"],
                  properties: {
                    daily: { type: "string" },
                    testing: { type: "string" },
                    scaling: { type: "string" }
                  }
                },
                expectedCPA: { type: "string" },
                expectedCTR: { type: "string" },
                expectedCPC: { type: "string" },
                expectedROAS: { type: "string" },
                bestDays: { type: "array", items: { type: "string" } },
                bestHours: { type: "array", items: { type: "number" } },
                worstHours: { type: "array", items: { type: "number" } },
                campaignStructure: {
                  type: "object",
                  required: ["testingCampaign", "scalingCampaign"],
                  properties: {
                    testingCampaign: { type: "string" },
                    scalingCampaign: { type: "string" }
                  }
                },
                biddingStrategy: { type: "string" },
                creativeAngles: { type: "array", items: { type: "string" } },
                copyHooks: { type: "array", items: { type: "string" } },
                paymentStrategy: { type: "string" },
                adFormats: { type: "array", items: { type: "string" } }
              }
            },
            competitorInsights: {
              type: "object",
              required: ["marketSaturation", "pricingPosition", "differentiators", "competitorWeaknesses"],
              properties: {
                marketSaturation: { type: "string" },
                pricingPosition: { type: "string" },
                differentiators: { type: "array", items: { type: "string" } },
                competitorWeaknesses: { type: "array", items: { type: "string" } }
              }
            },
            warnings: { type: "array", items: { type: "string" } },
            quickWins: { type: "array", items: { type: "string" } }
          }
        }
      },
      contents: `Analyze this product and provide detailed targeting recommendations:\n\n${contextData}`
    });

    const rawJson = response.text;
    
    if (rawJson) {
      const result = JSON.parse(rawJson);
      
      // Ensure all required fields have defaults if missing
      return {
        productSummary: result.productSummary || "Product analysis",
        productCategory: result.productCategory || "General",
        pricePoint: result.pricePoint || "Mid-range",
        demographics: {
          primaryAge: result.demographics?.primaryAge || "25-34",
          secondaryAge: result.demographics?.secondaryAge || "18-24",
          gender: result.demographics?.gender || "Both",
          genderSplit: {
            male: result.demographics?.genderSplit?.male ?? 50,
            female: result.demographics?.genderSplit?.female ?? 50
          },
          incomeLevel: result.demographics?.incomeLevel || "Middle",
          occupations: result.demographics?.occupations || ["Working Professionals"],
          devicePreference: result.demographics?.devicePreference || "Mobile-first",
          languages: result.demographics?.languages || ["Hindi", "English"],
          reasoning: result.demographics?.reasoning || "Based on product category"
        },
        interests: {
          primary: result.interests?.primary || [],
          secondary: result.interests?.secondary || [],
          behaviors: result.interests?.behaviors || [],
          exclusions: result.interests?.exclusions || [],
          lookalikeBase: result.interests?.lookalikeBase || "Purchasers of similar products",
          customAudienceIdeas: result.interests?.customAudienceIdeas || ["Website visitors", "Video viewers"]
        },
        locations: {
          tier1Cities: result.locations?.tier1Cities || ["Mumbai", "Delhi", "Bangalore"],
          tier2Cities: result.locations?.tier2Cities || ["Jaipur", "Lucknow", "Chandigarh"],
          bestStates: result.locations?.bestStates || ["Maharashtra", "Karnataka", "Delhi NCR"],
          statesToAvoid: result.locations?.statesToAvoid || [],
          pincodeStrategy: result.locations?.pincodeStrategy || "Start with metros, expand to tier 2",
          radiusTargeting: result.locations?.radiusTargeting || "25km around metro cities",
          reasoning: result.locations?.reasoning || "Based on category benchmarks"
        },
        adStrategy: {
          recommendedBudget: {
            daily: result.adStrategy?.recommendedBudget?.daily || "₹500-1000",
            testing: result.adStrategy?.recommendedBudget?.testing || "₹2000-5000",
            scaling: result.adStrategy?.recommendedBudget?.scaling || "₹10,000+"
          },
          expectedCPA: result.adStrategy?.expectedCPA || "₹150-300",
          expectedCTR: result.adStrategy?.expectedCTR || "1.5-2.5%",
          expectedCPC: result.adStrategy?.expectedCPC || "₹5-15",
          expectedROAS: result.adStrategy?.expectedROAS || "2.5-4x",
          bestDays: result.adStrategy?.bestDays || ["Friday", "Saturday", "Sunday"],
          bestHours: result.adStrategy?.bestHours || [10, 11, 20, 21],
          worstHours: result.adStrategy?.worstHours || [2, 3, 4, 5],
          campaignStructure: {
            testingCampaign: result.adStrategy?.campaignStructure?.testingCampaign || "CBO with 3-5 ad sets testing different interests",
            scalingCampaign: result.adStrategy?.campaignStructure?.scalingCampaign || "ABO with horizontal scaling on winning ad sets"
          },
          biddingStrategy: result.adStrategy?.biddingStrategy || "Lowest cost for testing, Cost cap for scaling",
          creativeAngles: result.adStrategy?.creativeAngles || [],
          copyHooks: result.adStrategy?.copyHooks || [],
          paymentStrategy: result.adStrategy?.paymentStrategy || "Mixed COD and Prepaid",
          adFormats: result.adStrategy?.adFormats || ["Video", "Carousel", "Static Image"]
        },
        competitorInsights: {
          marketSaturation: result.competitorInsights?.marketSaturation || "Medium",
          pricingPosition: result.competitorInsights?.pricingPosition || "Competitive",
          differentiators: result.competitorInsights?.differentiators || [],
          competitorWeaknesses: result.competitorInsights?.competitorWeaknesses || []
        },
        warnings: result.warnings || [],
        quickWins: result.quickWins || []
      };
    } else {
      throw new Error("Empty response from Gemini");
    }
  } catch (error: any) {
    console.error("Product research error:", error);
    throw new Error(`Failed to analyze product: ${error.message}`);
  }
}
