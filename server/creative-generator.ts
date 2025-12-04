import { GoogleGenAI } from "@google/genai";
import * as crypto from "crypto";

interface CreativeInput {
  productTitle: string;
  productImage: string;
  copyHooks: string[];
  category: string;
  price: string;
}

interface GeneratedCreative {
  id: string;
  type: string;
  dimensions: string;
  imageUrl: string;
  headline: string;
  subheadline: string;
  ctaText: string;
  backgroundColor: string;
  textColor: string;
}

interface CreativeContent {
  headline: string;
  subheadline: string;
  ctaText: string;
  colorScheme: {
    primary: string;
    secondary: string;
    accent: string;
  };
}

const creativeFormats = [
  {
    type: "Instagram Story",
    dimensions: "1080x1920",
    aspectRatio: "9:16"
  },
  {
    type: "Instagram Feed",
    dimensions: "1080x1080",
    aspectRatio: "1:1"
  },
  {
    type: "Facebook Ad",
    dimensions: "1200x628",
    aspectRatio: "1.91:1"
  },
  {
    type: "Carousel Card",
    dimensions: "1080x1080",
    aspectRatio: "1:1"
  }
];

const colorSchemes = [
  { primary: "#1a1a2e", secondary: "#16213e", accent: "#e94560", text: "#ffffff" },
  { primary: "#2d3436", secondary: "#636e72", accent: "#00b894", text: "#ffffff" },
  { primary: "#0f0f0f", secondary: "#1a1a1a", accent: "#f39c12", text: "#ffffff" },
  { primary: "#2c3e50", secondary: "#34495e", accent: "#e74c3c", text: "#ffffff" },
  { primary: "#1e3799", secondary: "#4a69bd", accent: "#f6b93b", text: "#ffffff" },
  { primary: "#6c5ce7", secondary: "#a29bfe", accent: "#fd79a8", text: "#ffffff" }
];

export async function generateAdCreatives(input: CreativeInput): Promise<GeneratedCreative[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  try {
    const prompt = `Generate 4 different marketing ad creative variations for this product. Each should have unique messaging angles.

Product: ${input.productTitle}
Category: ${input.category}
Price: ${input.price || 'Premium'}
Existing Copy Hooks: ${input.copyHooks.slice(0, 3).join(', ') || 'None'}

For each variation, provide:
1. A short, punchy headline (max 8 words) - should grab attention
2. A subheadline (max 15 words) - should explain the benefit
3. A CTA text (2-4 words) - like "Shop Now", "Get Yours", "Limited Offer"

Make the copy compelling for Indian ecommerce audience. Use urgency, benefits, and emotional triggers.

Return as JSON array with 4 objects, each having: headline, subheadline, ctaText`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "array",
          items: {
            type: "object",
            properties: {
              headline: { type: "string" },
              subheadline: { type: "string" },
              ctaText: { type: "string" }
            },
            required: ["headline", "subheadline", "ctaText"]
          }
        }
      },
      contents: prompt
    });

    const rawJson = response.text;
    if (!rawJson) {
      throw new Error("Empty response from AI");
    }

    const variations: { headline: string; subheadline: string; ctaText: string }[] = JSON.parse(rawJson);
    
    const creatives: GeneratedCreative[] = creativeFormats.map((format, index) => {
      const variation = variations[index % variations.length];
      const colorScheme = colorSchemes[index % colorSchemes.length];
      const imageId = crypto.randomBytes(8).toString('hex');
      
      const encodedImage = input.productImage ? encodeURIComponent(input.productImage) : '';
      const encodedHeadline = encodeURIComponent(variation.headline);
      const encodedSubheadline = encodeURIComponent(variation.subheadline);
      const encodedCta = encodeURIComponent(variation.ctaText);
      const encodedPrice = encodeURIComponent(input.price || '');
      
      const svgUrl = `/api/creative-svg?` + 
        `type=${encodeURIComponent(format.type)}` +
        `&dimensions=${encodeURIComponent(format.dimensions)}` +
        `&headline=${encodedHeadline}` +
        `&subheadline=${encodedSubheadline}` +
        `&cta=${encodedCta}` +
        `&price=${encodedPrice}` +
        `&productImage=${encodedImage}` +
        `&bgColor=${encodeURIComponent(colorScheme.primary)}` +
        `&accentColor=${encodeURIComponent(colorScheme.accent)}` +
        `&textColor=${encodeURIComponent(colorScheme.text)}`;
      
      return {
        id: imageId,
        type: format.type,
        dimensions: format.dimensions,
        imageUrl: svgUrl,
        headline: variation.headline,
        subheadline: variation.subheadline,
        ctaText: variation.ctaText,
        backgroundColor: colorScheme.primary,
        textColor: colorScheme.text
      };
    });
    
    return creatives;
  } catch (error: any) {
    console.error("Creative generation error:", error);
    throw new Error(`Failed to generate creatives: ${error.message}`);
  }
}

export function generateCreativeSvg(params: {
  type: string;
  dimensions: string;
  headline: string;
  subheadline: string;
  cta: string;
  price: string;
  productImage: string;
  bgColor: string;
  accentColor: string;
  textColor: string;
}): string {
  const [width, height] = params.dimensions.split('x').map(Number);
  const isVertical = height > width;
  
  const headlineSize = isVertical ? 48 : 36;
  const subheadlineSize = isVertical ? 24 : 18;
  const ctaSize = isVertical ? 20 : 16;
  
  const headlineY = isVertical ? 120 : 80;
  const subheadlineY = headlineY + headlineSize + 20;
  const imageY = isVertical ? height * 0.35 : height * 0.25;
  const imageHeight = isVertical ? height * 0.35 : height * 0.45;
  const ctaY = isVertical ? height - 180 : height - 80;
  const priceY = isVertical ? height - 280 : height - 130;
  
  const wrapText = (text: string, maxChars: number): string[] => {
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';
    
    for (const word of words) {
      if ((currentLine + ' ' + word).trim().length <= maxChars) {
        currentLine = (currentLine + ' ' + word).trim();
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines.slice(0, 3);
  };
  
  const headlineLines = wrapText(params.headline, isVertical ? 20 : 30);
  const subheadlineLines = wrapText(params.subheadline, isVertical ? 35 : 50);
  
  const headlineElements = headlineLines.map((line, i) => 
    `<text x="${width/2}" y="${headlineY + (i * (headlineSize + 8))}" 
           font-family="Arial, sans-serif" font-size="${headlineSize}" font-weight="bold" 
           fill="${params.textColor}" text-anchor="middle">${escapeXml(line)}</text>`
  ).join('\n');
  
  const adjustedSubheadlineY = headlineY + (headlineLines.length * (headlineSize + 8)) + 15;
  const subheadlineElements = subheadlineLines.map((line, i) => 
    `<text x="${width/2}" y="${adjustedSubheadlineY + (i * (subheadlineSize + 6))}" 
           font-family="Arial, sans-serif" font-size="${subheadlineSize}" 
           fill="${params.textColor}" opacity="0.9" text-anchor="middle">${escapeXml(line)}</text>`
  ).join('\n');
  
  const productImageElement = params.productImage ? `
    <defs>
      <clipPath id="imageClip">
        <rect x="${width * 0.1}" y="${imageY}" width="${width * 0.8}" height="${imageHeight}" rx="12"/>
      </clipPath>
    </defs>
    <rect x="${width * 0.1}" y="${imageY}" width="${width * 0.8}" height="${imageHeight}" rx="12" fill="#ffffff" opacity="0.1"/>
    <image href="${escapeXml(params.productImage)}" x="${width * 0.1}" y="${imageY}" width="${width * 0.8}" height="${imageHeight}" preserveAspectRatio="xMidYMid slice" clip-path="url(#imageClip)"/>
  ` : `
    <rect x="${width * 0.15}" y="${imageY}" width="${width * 0.7}" height="${imageHeight}" rx="16" fill="#ffffff" opacity="0.1"/>
    <text x="${width/2}" y="${imageY + imageHeight/2}" font-family="Arial, sans-serif" font-size="24" fill="${params.textColor}" opacity="0.5" text-anchor="middle">Product Image</text>
  `;
  
  const priceElement = params.price ? `
    <rect x="${width/2 - 60}" y="${priceY - 25}" width="120" height="40" rx="20" fill="${params.accentColor}"/>
    <text x="${width/2}" y="${priceY + 5}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="middle">${escapeXml(params.price)}</text>
  ` : '';
  
  const ctaWidth = Math.max(params.cta.length * 14 + 60, 160);
  const ctaElement = `
    <rect x="${width/2 - ctaWidth/2}" y="${ctaY - 25}" width="${ctaWidth}" height="50" rx="25" fill="${params.accentColor}"/>
    <text x="${width/2}" y="${ctaY + 8}" font-family="Arial, sans-serif" font-size="${ctaSize}" font-weight="bold" fill="#ffffff" text-anchor="middle">${escapeXml(params.cta)}</text>
  `;
  
  const typeLabel = `
    <rect x="20" y="20" width="auto" height="30" rx="15" fill="${params.accentColor}" opacity="0.9"/>
    <text x="35" y="42" font-family="Arial, sans-serif" font-size="14" fill="#ffffff" font-weight="500">${escapeXml(params.type)}</text>
  `;
  
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGradient" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:${params.bgColor};stop-opacity:1" />
      <stop offset="100%" style="stop-color:${darkenColor(params.bgColor, 20)};stop-opacity:1" />
    </linearGradient>
  </defs>
  
  <rect width="${width}" height="${height}" fill="url(#bgGradient)"/>
  
  ${headlineElements}
  ${subheadlineElements}
  ${productImageElement}
  ${priceElement}
  ${ctaElement}
</svg>`;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function darkenColor(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  const R = Math.max((num >> 16) - amt, 0);
  const G = Math.max((num >> 8 & 0x00FF) - amt, 0);
  const B = Math.max((num & 0x0000FF) - amt, 0);
  return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
}
