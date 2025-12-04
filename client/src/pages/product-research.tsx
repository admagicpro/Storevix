import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { 
  Search, 
  Target, 
  MapPin, 
  Clock, 
  Users,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Lightbulb,
  Zap,
  Globe,
  DollarSign,
  Heart,
  ShoppingBag,
  Calendar,
  Copy,
  ExternalLink,
  Package,
  Image,
  Download,
  RefreshCw,
  Wand2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStoreId } from "@/lib/store";
import { toast } from "sonner";

interface ProductResearchResult {
  product: {
    title: string;
    description: string;
    price: string;
    category: string;
    brand: string;
    images: string[];
  };
  analysis: {
    productSummary: string;
    productCategory: string;
    pricePoint: string;
    demographics: {
      primaryAge: string;
      secondaryAge: string;
      gender: string;
      genderSplit: { male: number; female: number };
      reasoning: string;
    };
    interests: {
      primary: string[];
      secondary: string[];
      behaviors: string[];
      exclusions: string[];
    };
    locations: {
      tier1Cities: string[];
      tier2Cities: string[];
      bestStates: string[];
      statesToAvoid: string[];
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
      bestDays: string[];
      bestHours: number[];
      creativeAngles: string[];
      copyHooks: string[];
      paymentStrategy: string;
    };
    competitorInsights: {
      marketSaturation: string;
      pricingPosition: string;
      differentiators: string[];
    };
    warnings: string[];
    quickWins: string[];
  };
  hasStoreData: boolean;
}

interface GeneratedCreative {
  id: string;
  type: string;
  dimensions: string;
  imageUrl: string;
  headline: string;
  subheadline: string;
}

export default function ProductResearch() {
  const { storeId } = useStoreId();
  const [url, setUrl] = useState("");
  const [activeTab, setActiveTab] = useState("demographics");
  const [generatedCreatives, setGeneratedCreatives] = useState<GeneratedCreative[]>([]);

  const researchMutation = useMutation({
    mutationFn: async (productUrl: string) => {
      const queryParams = storeId ? `?storeId=${storeId}` : "";
      const res = await fetch(`/api/product-research${queryParams}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: productUrl })
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to analyze product");
      }
      return res.json() as Promise<{ success: boolean; product: any; analysis: any; hasStoreData: boolean }>;
    },
    onError: (error: Error) => {
      toast.error(error.message);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      toast.error("Please enter a product URL");
      return;
    }
    researchMutation.mutate(url);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard!");
  };

  // Creative generation mutation
  const creativeMutation = useMutation({
    mutationFn: async (data: { 
      productTitle: string; 
      productImage: string; 
      copyHooks: string[]; 
      category: string;
      price: string;
    }) => {
      const res = await fetch('/api/generate-ad-creatives', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Failed to generate creatives');
      }
      return res.json() as Promise<{ success: boolean; creatives: GeneratedCreative[] }>;
    },
    onSuccess: (data) => {
      setGeneratedCreatives(data.creatives);
      toast.success('Creatives generated successfully!');
    },
    onError: (error: Error) => {
      toast.error(error.message);
    }
  });

  const handleGenerateCreatives = () => {
    if (!result?.product) return;
    
    creativeMutation.mutate({
      productTitle: result.product.title,
      productImage: result.product.images?.[0] || '',
      copyHooks: adStrategy.copyHooks || [],
      category: analysis?.productCategory || 'Fashion',
      price: result.product.price
    });
  };

  const downloadImage = async (imageUrl: string, filename: string, dimensions: string) => {
    try {
      const [width, height] = dimensions.split('x').map(Number);
      
      const response = await fetch(imageUrl);
      const svgText = await response.text();
      
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        throw new Error('Could not get canvas context');
      }
      
      const img = new window.Image();
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      
      img.onload = () => {
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(svgUrl);
        
        canvas.toBlob((blob) => {
          if (blob) {
            const pngUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = pngUrl;
            a.download = filename.replace('.svg', '.png');
            document.body.appendChild(a);
            a.click();
            URL.revokeObjectURL(pngUrl);
            document.body.removeChild(a);
            toast.success('Creative downloaded as PNG!');
          }
        }, 'image/png');
      };
      
      img.onerror = () => {
        const a = document.createElement('a');
        a.href = imageUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        toast.success('Creative downloaded!');
      };
      
      img.src = svgUrl;
    } catch (error) {
      toast.error('Failed to download creative');
    }
  };

  const result = researchMutation.data as ProductResearchResult | undefined;
  const analysis = result?.analysis;
  
  // Safe accessors for nested objects with fallbacks
  const demographics = analysis?.demographics || { 
    primaryAge: 'N/A', 
    secondaryAge: 'N/A', 
    gender: 'N/A', 
    genderSplit: { male: 50, female: 50 }, 
    reasoning: 'No data available' 
  };
  const interests = analysis?.interests || { 
    primary: [], 
    secondary: [], 
    behaviors: [], 
    exclusions: [] 
  };
  const locations = analysis?.locations || { 
    tier1Cities: [], 
    tier2Cities: [], 
    bestStates: [], 
    statesToAvoid: [], 
    reasoning: 'No data available' 
  };
  const adStrategy = analysis?.adStrategy || { 
    recommendedBudget: { daily: 'N/A', testing: 'N/A', scaling: 'N/A' },
    expectedCPA: 'N/A',
    expectedCTR: 'N/A',
    bestDays: [],
    bestHours: [],
    creativeAngles: [],
    copyHooks: [],
    paymentStrategy: 'N/A'
  };
  const competitorInsights = analysis?.competitorInsights || {
    marketSaturation: 'N/A',
    pricingPosition: 'N/A',
    differentiators: []
  };
  const quickWins = analysis?.quickWins || [];
  const warnings = analysis?.warnings || [];

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-br from-blue-500 to-cyan-500 rounded-xl shadow-lg">
            <Search className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold font-display">Product Research</h1>
            <p className="text-muted-foreground text-sm">
              Paste any product URL to get AI-powered targeting recommendations
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Input
              type="url"
              placeholder="Paste product URL (Shopify, Amazon, or any ecommerce site)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="h-12 pl-4 pr-12 text-base"
              data-testid="input-product-url"
            />
            {url && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-2 top-2 h-8 w-8"
                onClick={() => window.open(url, '_blank')}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Button 
            type="submit" 
            disabled={researchMutation.isPending}
            className="h-12 px-6 gap-2 bg-gradient-to-r from-blue-500 to-cyan-500 hover:from-blue-600 hover:to-cyan-600"
            data-testid="button-analyze"
          >
            {researchMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Analyze Product
              </>
            )}
          </Button>
        </form>
      </div>

      {researchMutation.isPending && (
        <Card className="border-blue-500/20 bg-gradient-to-br from-blue-500/5 to-cyan-500/5">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="relative">
              <div className="absolute inset-0 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-full blur-xl opacity-30 animate-pulse" />
              <div className="relative bg-gradient-to-br from-blue-500 to-cyan-500 p-4 rounded-full">
                <Search className="h-8 w-8 text-white animate-pulse" />
              </div>
            </div>
            <h3 className="text-lg font-semibold mt-6 mb-2">Analyzing Product</h3>
            <p className="text-muted-foreground text-center max-w-md mb-4">
              Scraping product details and generating targeting recommendations with real India market data...
            </p>
            <div className="w-64">
              <Progress value={66} className="h-2" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">This may take 15-30 seconds</p>
          </CardContent>
        </Card>
      )}

      {result && analysis && (
        <>
          <Card>
            <CardContent className="p-4 md:p-6">
              <div className="flex flex-col md:flex-row gap-4 md:gap-6">
                {result.product.images?.[0] && (
                  <div className="w-full md:w-32 h-32 rounded-lg overflow-hidden bg-muted flex-shrink-0">
                    <img 
                      src={result.product.images[0]} 
                      alt={result.product.title}
                      className="w-full h-full object-cover"
                      onError={(e) => { e.currentTarget.style.display = 'none' }}
                    />
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold line-clamp-2" data-testid="text-product-title">
                      {result.product.title}
                    </h2>
                    <Badge variant="outline" className="flex-shrink-0">
                      {analysis.productCategory}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {analysis.productSummary}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Badge className="bg-green-500/10 text-green-600 border-green-500/20">
                      ₹{(() => {
                        const price = Number(result.product.price);
                        // If price > 100000, it's likely in paise (smallest unit), divide by 100
                        const displayPrice = price > 100000 ? price / 100 : price;
                        return displayPrice.toLocaleString('en-IN');
                      })()}
                    </Badge>
                    <Badge variant="outline">{analysis.pricePoint}</Badge>
                    {result.product.brand && (
                      <Badge variant="secondary">{result.product.brand}</Badge>
                    )}
                    {result.hasStoreData && (
                      <Badge className="bg-purple-500/10 text-purple-600 border-purple-500/20">
                        <Zap className="h-3 w-3 mr-1" />
                        Store Data Applied
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="bg-gradient-to-br from-green-500/5 to-emerald-500/5 border-green-500/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-yellow-500" />
                  Quick Wins
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {quickWins.slice(0, 3).map((win, i) => (
                    <li key={i} className="text-sm flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-500 flex-shrink-0 mt-0.5" />
                      <span>{win}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card className="bg-gradient-to-br from-yellow-500/5 to-orange-500/5 border-yellow-500/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-yellow-500" />
                  Warnings
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {warnings.slice(0, 3).map((warning, i) => (
                    <li key={i} className="text-sm flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-yellow-500 flex-shrink-0 mt-0.5" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card className="bg-gradient-to-br from-blue-500/5 to-cyan-500/5 border-blue-500/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-blue-500" />
                  Budget Recommendation
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Testing:</span>
                  <span className="font-medium">{adStrategy.recommendedBudget?.testing || 'N/A'}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Daily:</span>
                  <span className="font-medium">{adStrategy.recommendedBudget?.daily || 'N/A'}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Scaling:</span>
                  <span className="font-medium">{adStrategy.recommendedBudget?.scaling || 'N/A'}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <ScrollArea className="w-full">
              <TabsList className="w-full justify-start h-auto p-1 gap-1 bg-muted/50">
                <TabsTrigger value="demographics" className="gap-2 data-[state=active]:bg-background">
                  <Users className="h-4 w-4" />
                  <span className="hidden sm:inline">Demographics</span>
                </TabsTrigger>
                <TabsTrigger value="interests" className="gap-2 data-[state=active]:bg-background">
                  <Heart className="h-4 w-4" />
                  <span className="hidden sm:inline">Interests</span>
                </TabsTrigger>
                <TabsTrigger value="locations" className="gap-2 data-[state=active]:bg-background">
                  <MapPin className="h-4 w-4" />
                  <span className="hidden sm:inline">Locations</span>
                </TabsTrigger>
                <TabsTrigger value="strategy" className="gap-2 data-[state=active]:bg-background">
                  <Target className="h-4 w-4" />
                  <span className="hidden sm:inline">Ad Strategy</span>
                </TabsTrigger>
                <TabsTrigger value="creative" className="gap-2 data-[state=active]:bg-background">
                  <Sparkles className="h-4 w-4" />
                  <span className="hidden sm:inline">Creative</span>
                </TabsTrigger>
                <TabsTrigger value="ai-creatives" className="gap-2 data-[state=active]:bg-background">
                  <Wand2 className="h-4 w-4" />
                  <span className="hidden sm:inline">AI Creatives</span>
                </TabsTrigger>
              </TabsList>
            </ScrollArea>

            <TabsContent value="demographics" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      Target Audience
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Primary Age Group</p>
                      <Badge className="text-lg px-4 py-1" data-testid="text-primary-age">
                        {demographics.primaryAge}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Secondary Age Group</p>
                      <Badge variant="outline" className="text-base px-3">
                        {demographics.secondaryAge}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Target Gender</p>
                      <Badge variant="secondary" className="text-base px-3" data-testid="text-gender">
                        {demographics.gender}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Gender Split</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span>Male</span>
                        <span className="font-medium">{demographics.genderSplit.male}%</span>
                      </div>
                      <Progress value={demographics.genderSplit.male} className="h-3" />
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span>Female</span>
                        <span className="font-medium">{demographics.genderSplit.female}%</span>
                      </div>
                      <Progress value={demographics.genderSplit.female} className="h-3 [&>div]:bg-pink-500" />
                    </div>
                    <div className="pt-2 border-t">
                      <p className="text-sm text-muted-foreground">
                        {demographics.reasoning}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="interests" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">Primary Interests</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyToClipboard(interests.primary.join(", "))}
                        className="h-8 gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <CardDescription>Add these in Meta Ads targeting</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {interests.primary.map((interest, i) => (
                        <Badge key={i} className="bg-blue-500/10 text-blue-600 border-blue-500/20">
                          {interest}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">Secondary Interests</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyToClipboard(interests.secondary.join(", "))}
                        className="h-8 gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <CardDescription>For broader reach campaigns</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {interests.secondary.map((interest, i) => (
                        <Badge key={i} variant="outline">
                          {interest}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">Behaviors</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyToClipboard(interests.behaviors.join(", "))}
                        className="h-8 gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {interests.behaviors.map((behavior, i) => (
                        <Badge key={i} className="bg-green-500/10 text-green-600 border-green-500/20">
                          {behavior}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base text-red-500">Exclusions</CardTitle>
                    <CardDescription>Exclude these for better ROAS</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {interests.exclusions.map((exclusion, i) => (
                        <Badge key={i} className="bg-red-500/10 text-red-600 border-red-500/20">
                          {exclusion}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="locations" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Globe className="h-5 w-5 text-blue-500" />
                      Tier 1 Cities to Target
                    </CardTitle>
                    <CardDescription>High AOV, high prepaid rate</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {locations.tier1Cities.map((city, i) => (
                        <Badge key={i} className="bg-blue-500/10 text-blue-600 border-blue-500/20">
                          {city}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <MapPin className="h-5 w-5 text-cyan-500" />
                      Tier 2 Cities to Target
                    </CardTitle>
                    <CardDescription>Growing markets, good volume</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {locations.tier2Cities.map((city, i) => (
                        <Badge key={i} variant="outline">
                          {city}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      Best States
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {locations.bestStates.map((state, i) => (
                        <Badge key={i} className="bg-green-500/10 text-green-600 border-green-500/20">
                          {state}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2 text-red-500">
                      <AlertTriangle className="h-5 w-5" />
                      States to Avoid
                    </CardTitle>
                    <CardDescription>High RTO risk</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {locations.statesToAvoid.map((state, i) => (
                        <Badge key={i} className="bg-red-500/10 text-red-600 border-red-500/20">
                          {state}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardContent className="pt-6">
                    <p className="text-sm text-muted-foreground">
                      <strong>Location Strategy:</strong> {locations.reasoning}
                    </p>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="strategy" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <TrendingUp className="h-5 w-5 text-green-500" />
                      Expected Metrics
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Expected CPA</span>
                      <span className="font-semibold">{adStrategy.expectedCPA}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Expected CTR</span>
                      <span className="font-semibold">{adStrategy.expectedCTR}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Calendar className="h-5 w-5 text-blue-500" />
                      Best Days
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {adStrategy.bestDays.map((day, i) => (
                        <Badge key={i} className="bg-blue-500/10 text-blue-600 border-blue-500/20">
                          {day}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Clock className="h-5 w-5 text-purple-500" />
                      Best Hours
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {adStrategy.bestHours.map((hour, i) => (
                        <Badge key={i} variant="outline">
                          {hour}:00
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <ShoppingBag className="h-5 w-5 text-orange-500" />
                      Payment Strategy
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm">{adStrategy.paymentStrategy}</p>
                  </CardContent>
                </Card>

                <Card className="md:col-span-2">
                  <CardHeader>
                    <CardTitle className="text-base">Market Insights</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Market Saturation</span>
                      <Badge variant={
                        competitorInsights.marketSaturation === "Low" ? "default" :
                        competitorInsights.marketSaturation === "Medium" ? "secondary" : "destructive"
                      }>
                        {competitorInsights.marketSaturation}
                      </Badge>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Pricing Position</span>
                      <Badge variant="outline">{competitorInsights.pricingPosition}</Badge>
                    </div>
                    <div className="pt-2 border-t">
                      <p className="text-sm text-muted-foreground mb-2">Differentiators:</p>
                      <div className="flex flex-wrap gap-1">
                        {competitorInsights.differentiators.map((diff, i) => (
                          <Badge key={i} variant="secondary" className="text-xs">
                            {diff}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="creative" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">Creative Angles</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyToClipboard(adStrategy.creativeAngles.join("\n"))}
                        className="h-8 gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <CardDescription>Use these angles in your ad creatives</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-3">
                      {adStrategy.creativeAngles.map((angle, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm">
                          <span className="bg-gradient-to-r from-blue-500 to-cyan-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs flex-shrink-0 mt-0.5">
                            {i + 1}
                          </span>
                          {angle}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">Copy Hooks</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyToClipboard(adStrategy.copyHooks.join("\n"))}
                        className="h-8 gap-1"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                    </div>
                    <CardDescription>Opening lines for your ad copy</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-3">
                      {adStrategy.copyHooks.map((hook, i) => (
                        <li key={i} className="p-3 bg-muted/50 rounded-lg text-sm border-l-2 border-primary">
                          "{hook}"
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="ai-creatives" className="mt-4">
              <div className="space-y-6">
                <Card className="bg-gradient-to-br from-purple-500/5 to-pink-500/5 border-purple-500/20">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base flex items-center gap-2">
                          <Wand2 className="h-5 w-5 text-purple-500" />
                          AI Creative Generator
                        </CardTitle>
                        <CardDescription>
                          Generate marketing creatives optimized for Meta & Google Ads
                        </CardDescription>
                      </div>
                      <Button
                        onClick={handleGenerateCreatives}
                        disabled={creativeMutation.isPending}
                        className="gap-2 bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600"
                        data-testid="button-generate-creatives"
                      >
                        {creativeMutation.isPending ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Generating...
                          </>
                        ) : (
                          <>
                            <Wand2 className="h-4 w-4" />
                            Generate Creatives
                          </>
                        )}
                      </Button>
                    </div>
                  </CardHeader>
                  {creativeMutation.isPending && (
                    <CardContent>
                      <div className="flex flex-col items-center py-8">
                        <div className="relative">
                          <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-30 animate-pulse" />
                          <div className="relative bg-gradient-to-br from-purple-500 to-pink-500 p-4 rounded-full">
                            <Image className="h-8 w-8 text-white animate-pulse" />
                          </div>
                        </div>
                        <p className="text-muted-foreground mt-4">Creating your ad creatives...</p>
                        <Progress value={50} className="w-48 mt-2 h-2" />
                      </div>
                    </CardContent>
                  )}
                </Card>

                {generatedCreatives.length > 0 && (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {generatedCreatives.map((creative) => (
                      <Card key={creative.id} className="overflow-hidden group">
                        <div className="relative aspect-square bg-muted">
                          <img
                            src={creative.imageUrl}
                            alt={creative.type}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.currentTarget.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="%23334155" width="100" height="100"/><text x="50%" y="50%" fill="%23fff" text-anchor="middle" dominant-baseline="middle" font-size="12">Preview</text></svg>';
                            }}
                          />
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              className="gap-1"
                              onClick={() => downloadImage(creative.imageUrl, `${creative.type.replace(/\s+/g, '-').toLowerCase()}-${creative.id}.png`, creative.dimensions)}
                              data-testid={`button-download-${creative.id}`}
                            >
                              <Download className="h-4 w-4" />
                              Download
                            </Button>
                          </div>
                          <Badge className="absolute top-2 right-2 bg-black/50 text-white border-0">
                            {creative.dimensions}
                          </Badge>
                        </div>
                        <CardContent className="p-3">
                          <p className="font-medium text-sm">{creative.type}</p>
                          <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                            {creative.headline}
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}

                {!creativeMutation.isPending && generatedCreatives.length === 0 && (
                  <Card className="border-dashed">
                    <CardContent className="flex flex-col items-center py-12">
                      <div className="p-4 bg-purple-500/10 rounded-full mb-4">
                        <Image className="h-8 w-8 text-purple-500" />
                      </div>
                      <h3 className="text-lg font-semibold mb-2">Generate Ad Creatives</h3>
                      <p className="text-muted-foreground text-center max-w-md mb-4">
                        Click the button above to generate AI-powered marketing creatives for Facebook, Instagram, and Google Ads.
                      </p>
                      <div className="flex flex-wrap gap-2 justify-center">
                        <Badge variant="outline">Story (1080x1920)</Badge>
                        <Badge variant="outline">Feed (1080x1080)</Badge>
                        <Badge variant="outline">Carousel (1080x1080)</Badge>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}

      {!researchMutation.isPending && !result && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="p-4 bg-muted rounded-full mb-4">
              <Package className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Analyze Any Product</h3>
            <p className="text-muted-foreground text-center max-w-md mb-4">
              Paste a product URL from Shopify, Amazon, or any ecommerce site to get AI-powered targeting recommendations based on real India market data.
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              <Badge variant="outline">Demographics</Badge>
              <Badge variant="outline">Interests</Badge>
              <Badge variant="outline">Locations</Badge>
              <Badge variant="outline">Budget</Badge>
              <Badge variant="outline">Creative Angles</Badge>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
