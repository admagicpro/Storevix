import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Sparkles, 
  Target, 
  MapPin, 
  Clock, 
  Package, 
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCcw,
  Lightbulb,
  Zap,
  Globe,
  Users,
  DollarSign,
  BarChart3,
  XCircle
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStoreId } from "@/lib/store";

interface TargetingRecommendation {
  category: string;
  title: string;
  insight: string;
  action: string;
  expected_impact: string;
  priority: "high" | "medium" | "low";
}

interface TargetingIntelligence {
  summary: string;
  recommendations: TargetingRecommendation[];
  top_performing_regions: string[];
  regions_to_exclude: string[];
  best_hours: number[];
  worst_hours: number[];
}

const categoryIcons: Record<string, any> = {
  "PWGT": MapPin,
  "DST": Clock,
  "RPEM": XCircle,
  "PRFS": Package,
  "RPMS": AlertTriangle,
  "PCOS": DollarSign,
  "PET": TrendingUp,
  "HIHT": Clock,
  "CPBA": Package,
  "KDRM": Globe,
  "RPRS": Users,
  "DLCI": BarChart3,
};

const categoryNames: Record<string, string> = {
  "PWGT": "Profit-Weighted Geo Targeting",
  "DST": "Delivery Speed Targeting",
  "RPEM": "RTO Persona Exclusion",
  "PRFS": "Product-Region Fit Score",
  "RPMS": "RTO Probability per SKU",
  "PCOS": "Prepaid Conversion Opportunity",
  "PET": "Price Elasticity Targeting",
  "HIHT": "High Intent Hour Targeting",
  "CPBA": "Courier Performance Allocation",
  "KDRM": "Keyword-Delivery Matrix",
  "RPRS": "Repeat Purchase Region Score",
  "DLCI": "Device-Level Conversion Intent",
};

const priorityColors: Record<string, string> = {
  high: "bg-red-500/10 text-red-500 border-red-500/20",
  medium: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
  low: "bg-green-500/10 text-green-500 border-green-500/20",
};

export default function TargetingIntelligence() {
  const { storeId, loading: storeLoading } = useStoreId();
  const [activeCategory, setActiveCategory] = useState<string>("all");

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["/api/targeting-intelligence", storeId],
    queryFn: async () => {
      if (!storeId) return null;
      const res = await fetch(`/api/targeting-intelligence?storeId=${storeId}`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to generate intelligence");
      }
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 1000 * 60 * 30, // Cache for 30 minutes
  });

  const intelligence: TargetingIntelligence | null = data?.data || null;
  const stats = data?.stats || {};

  const categories = intelligence?.recommendations
    ? Array.from(new Set(intelligence.recommendations.map(r => r.category)))
    : [];

  const filteredRecommendations = activeCategory === "all"
    ? intelligence?.recommendations || []
    : intelligence?.recommendations?.filter(r => r.category === activeCategory) || [];

  const highPriorityCount = intelligence?.recommendations?.filter(r => r.priority === "high").length || 0;
  const mediumPriorityCount = intelligence?.recommendations?.filter(r => r.priority === "medium").length || 0;
  const lowPriorityCount = intelligence?.recommendations?.filter(r => r.priority === "low").length || 0;

  if (storeLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!storeId) {
    return (
      <div className="p-6">
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Target className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold mb-2">Connect Your Store</h3>
            <p className="text-muted-foreground text-center max-w-md">
              Connect your Shopify store first to generate AI-powered targeting intelligence for your ads.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg">
              <Sparkles className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold font-display">AI Targeting Intelligence</h1>
              <p className="text-muted-foreground text-sm">
                Powered by Gemini AI - Advanced Meta & Google Ads targeting strategies
              </p>
            </div>
          </div>
        </div>
        <Button 
          onClick={() => refetch()} 
          disabled={isFetching}
          variant="outline"
          className="gap-2"
          data-testid="button-refresh-intelligence"
        >
          <RefreshCcw className={cn("h-4 w-4", isFetching && "animate-spin")} />
          {isFetching ? "Generating..." : "Regenerate"}
        </Button>
      </div>

      {isLoading || isFetching ? (
        <Card className="border-purple-500/20 bg-gradient-to-br from-purple-500/5 to-pink-500/5">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="relative">
              <div className="absolute inset-0 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full blur-xl opacity-30 animate-pulse" />
              <div className="relative bg-gradient-to-br from-purple-500 to-pink-500 p-4 rounded-full">
                <Sparkles className="h-8 w-8 text-white animate-pulse" />
              </div>
            </div>
            <h3 className="text-lg font-semibold mt-6 mb-2">Analyzing Your Store Data</h3>
            <p className="text-muted-foreground text-center max-w-md">
              Our AI is processing your orders, regions, and delivery patterns to generate advanced targeting strategies...
            </p>
            <div className="flex items-center gap-2 mt-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>This may take 15-30 seconds</span>
            </div>
          </CardContent>
        </Card>
      ) : error ? (
        <Card className="border-red-500/20 bg-red-500/5">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-12 w-12 text-red-500 mb-4" />
            <h3 className="text-lg font-semibold mb-2">Failed to Generate Intelligence</h3>
            <p className="text-muted-foreground text-center max-w-md mb-4">
              {(error as Error).message}
            </p>
            <Button onClick={() => refetch()} variant="outline" className="gap-2">
              <RefreshCcw className="h-4 w-4" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      ) : intelligence ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Orders Analyzed</p>
                    <p className="text-2xl font-bold" data-testid="text-orders-analyzed">
                      {stats.analyzedOrders?.toLocaleString() || 0}
                    </p>
                  </div>
                  <Package className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Regions Covered</p>
                    <p className="text-2xl font-bold" data-testid="text-regions-covered">
                      {stats.regions || 0}
                    </p>
                  </div>
                  <MapPin className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Strategies Generated</p>
                    <p className="text-2xl font-bold" data-testid="text-strategies-count">
                      {intelligence.recommendations?.length || 0}
                    </p>
                  </div>
                  <Target className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">High Priority</p>
                    <p className="text-2xl font-bold text-red-500" data-testid="text-high-priority">
                      {highPriorityCount}
                    </p>
                  </div>
                  <Zap className="h-8 w-8 text-red-500" />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-gradient-to-br from-purple-500/5 to-pink-500/5 border-purple-500/20">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-5 w-5 text-yellow-500" />
                <CardTitle className="text-base">Executive Summary</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed" data-testid="text-summary">
                {intelligence.summary}
              </p>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-green-500" />
                  Top Performing Regions
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1">
                  {intelligence.top_performing_regions?.slice(0, 5).map((region, i) => (
                    <Badge key={i} variant="outline" className="bg-green-500/10 text-green-600 border-green-500/20">
                      {region}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <XCircle className="h-4 w-4 text-red-500" />
                  Regions to Exclude
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1">
                  {intelligence.regions_to_exclude?.slice(0, 5).map((region, i) => (
                    <Badge key={i} variant="outline" className="bg-red-500/10 text-red-600 border-red-500/20">
                      {region}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-500" />
                  Best Hours to Advertise
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1">
                  {intelligence.best_hours?.map((hour, i) => (
                    <Badge key={i} variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20">
                      {hour}:00
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-yellow-500" />
                  Avoid These Hours
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-1">
                  {intelligence.worst_hours?.map((hour, i) => (
                    <Badge key={i} variant="outline" className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20">
                      {hour}:00
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold font-display">Targeting Strategies</h2>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={priorityColors.high}>
                  {highPriorityCount} High
                </Badge>
                <Badge variant="outline" className={priorityColors.medium}>
                  {mediumPriorityCount} Medium
                </Badge>
                <Badge variant="outline" className={priorityColors.low}>
                  {lowPriorityCount} Low
                </Badge>
              </div>
            </div>

            <Tabs value={activeCategory} onValueChange={setActiveCategory}>
              <ScrollArea className="w-full">
                <TabsList className="mb-4 flex-wrap h-auto gap-1 bg-transparent p-0">
                  <TabsTrigger 
                    value="all" 
                    className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                  >
                    All ({intelligence.recommendations?.length || 0})
                  </TabsTrigger>
                  {categories.map(cat => (
                    <TabsTrigger 
                      key={cat} 
                      value={cat}
                      className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    >
                      {categoryNames[cat] || cat} ({intelligence.recommendations?.filter(r => r.category === cat).length})
                    </TabsTrigger>
                  ))}
                </TabsList>
              </ScrollArea>

              <TabsContent value={activeCategory} className="mt-0">
                <div className="grid gap-4">
                  {filteredRecommendations.map((rec, index) => {
                    const Icon = categoryIcons[rec.category] || Target;
                    return (
                      <Card 
                        key={index} 
                        className={cn(
                          "transition-all hover:shadow-md",
                          rec.priority === "high" && "border-l-4 border-l-red-500",
                          rec.priority === "medium" && "border-l-4 border-l-yellow-500",
                          rec.priority === "low" && "border-l-4 border-l-green-500"
                        )}
                        data-testid={`card-recommendation-${index}`}
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-center gap-3">
                              <div className={cn(
                                "p-2 rounded-lg",
                                rec.priority === "high" && "bg-red-500/10",
                                rec.priority === "medium" && "bg-yellow-500/10",
                                rec.priority === "low" && "bg-green-500/10"
                              )}>
                                <Icon className={cn(
                                  "h-5 w-5",
                                  rec.priority === "high" && "text-red-500",
                                  rec.priority === "medium" && "text-yellow-500",
                                  rec.priority === "low" && "text-green-500"
                                )} />
                              </div>
                              <div>
                                <CardTitle className="text-base">{rec.title}</CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                  {categoryNames[rec.category] || rec.category}
                                </CardDescription>
                              </div>
                            </div>
                            <Badge variant="outline" className={priorityColors[rec.priority]}>
                              {rec.priority}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-1">Insight</p>
                            <p className="text-sm">{rec.insight}</p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-1">Action</p>
                            <p className="text-sm">{rec.action}</p>
                          </div>
                          <div className="flex items-center gap-2 pt-2 border-t">
                            <TrendingUp className="h-4 w-4 text-green-500" />
                            <span className="text-sm font-medium text-green-600">
                              Expected: {rec.expected_impact}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </>
      ) : null}
    </div>
  );
}
