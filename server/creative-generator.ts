import { GoogleGenAI, Modality } from "@google/genai";
import * as fs from "fs";
import * as path from "path";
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
}

const creativeFormats = [
  {
    type: "Instagram Story",
    dimensions: "1080x1920",
    aspectRatio: "9:16",
    style: "vertical story format with bold text overlay at top, product image centered, call-to-action button at bottom"
  },
  {
    type: "Instagram Feed",
    dimensions: "1080x1080",
    aspectRatio: "1:1",
    style: "square format with product prominently featured, headline text at top, price badge, clean modern aesthetic"
  },
  {
    type: "Facebook Carousel",
    dimensions: "1080x1080",
    aspectRatio: "1:1",
    style: "square carousel card with product focused, benefit text overlay, swipe indicator"
  }
];

export async function generateAdCreatives(input: CreativeInput): Promise<GeneratedCreative[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const ai = new GoogleGenAI({ apiKey });
  const creatives: GeneratedCreative[] = [];
  
  const outputDir = path.join(process.cwd(), "public", "creatives");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  const primaryHook = input.copyHooks[0] || `Get your ${input.productTitle} now!`;
  const secondaryHook = input.copyHooks[1] || `Premium ${input.category} at amazing prices`;
  
  for (const format of creativeFormats) {
    try {
      const prompt = `Create a professional marketing ad image for Meta/Facebook Ads.

Product: ${input.productTitle}
Category: ${input.category}
Price: ${input.price || 'Premium Quality'}
Headline: "${primaryHook}"

Design Requirements:
- Format: ${format.type} (${format.dimensions})
- Style: ${format.style}
- Clean, modern, professional e-commerce advertisement
- Bold, readable text in contrasting colors
- Vibrant, eye-catching colors that stand out in social media feeds
- Include the headline text prominently displayed
- Include a "Shop Now" or "Buy Now" call-to-action
- High-quality, polished look suitable for paid advertising
- No watermarks or logos except for a subtle brand feel

The image should look like a real Meta/Facebook ad that would convert customers.`;

      const response = await ai.models.generateContent({
        model: "gemini-2.0-flash-preview-image-generation",
        contents: prompt,
        config: {
          responseModalities: [Modality.TEXT, Modality.IMAGE],
        },
      });

      if (response.candidates && response.candidates[0]?.content?.parts) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData && part.inlineData.data) {
            const imageId = crypto.randomBytes(8).toString('hex');
            const filename = `creative-${format.type.toLowerCase().replace(/\s+/g, '-')}-${imageId}.png`;
            const filepath = path.join(outputDir, filename);
            
            const imageBuffer = Buffer.from(part.inlineData.data, 'base64');
            fs.writeFileSync(filepath, imageBuffer);
            
            creatives.push({
              id: imageId,
              type: format.type,
              dimensions: format.dimensions,
              imageUrl: `/creatives/${filename}`,
              headline: primaryHook,
              subheadline: secondaryHook
            });
            
            break;
          }
        }
      }
    } catch (error: any) {
      console.error(`Failed to generate ${format.type}:`, error.message);
    }
  }
  
  if (creatives.length === 0) {
    throw new Error("Failed to generate any creatives. Please try again.");
  }
  
  return creatives;
}
