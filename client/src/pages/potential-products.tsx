import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, Rocket, TrendingUp, AlertCircle, Zap, Moon, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { IntelligenceNav } from "@/components/intelligence-nav";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";

type SortField = 'name' | 'dailyRate' | 'totalOrders' | 'activeDays';
type SortDirection = 'asc' | 'desc';
type DateRange = '7days' | '30days' | 'thisMonth' | 'lastMonth' | 'all';

const getDateRange = (range: DateRange): { startDate: string | null; endDate: string | null } => {
  const today = new Date();
  switch (range) {
    case '7days':
      return { startDate: format(subDays(today, 7), 'yyyy-MM-dd'), endDate: format(today, 'yyyy-MM-dd') };
    case '30days':
      return { startDate: format(subDays(today, 30), 'yyyy-MM-dd'), endDate: format(today, 'yyyy-MM-dd') };
    case 'thisMonth':
      return { startDate: format(startOfMonth(today), 'yyyy-MM-dd'), endDate: format(endOfMonth(today), 'yyyy-MM-dd') };
    case 'lastMonth':
      const lastMonth = subMonths(today, 1);
      return { startDate: format(startOfMonth(lastMonth), 'yyyy-MM-dd'), endDate: format(endOfMonth(lastMonth), 'yyyy-MM-dd') };
    case 'all':
    default:
      return { startDate: null, endDate: null };
  }
};

const truncateText = (text: string, maxLength: number): string => {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
};

interface PotentialProduct {
  productId: string;
  name: string;
  image: string;
  productUrl: string;
  totalOrders: number;
  activeDays: number;
  dailyRate: number;
  indicator: 'high' | 'medium' | 'low';
  indicatorEmoji: string;
  readyToPromote: boolean;
  adStatus: string;
  isAdvertised?: boolean;
}

interface PotentialProductsData {
  metaConnected: boolean;
  products: PotentialProduct[];
  insight: string;
  dateRange: { start: string; end: string };
}

export default function PotentialProducts() {
  const { storeId, loading: storeLoading } = useStoreId();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'dailyRate', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('30days');
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);
  
  const { startDate, endDate } = getDateRange(dateRange);

  const { data, isLoading } = useQuery({
    queryKey: ["/api/analytics/potential-products", storeId, startDate, endDate],
    queryFn: async () => {
      if (!storeId) return null;
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await fetch(`/api/analytics/potential-products?${params}`);
      if (!res.ok) throw new Error("Failed to fetch potential products");
      return res.json() as Promise<PotentialProductsData>;
    },
    enabled: !!storeId,
  });

  const handleSort = (field: SortField) => {
    if (sort.field === field) {
      setSort({ field, direction: sort.direction === 'asc' ? 'desc' : 'asc' });
    } else {
      setSort({ field, direction: 'desc' });
    }
  };

  const sortData = (products: PotentialProduct[]): PotentialProduct[] => {
    return [...products].sort((a, b) => {
      const aVal = sort.field === 'name' ? a.name : a[sort.field];
      const bVal = sort.field === 'name' ? b.name : b[sort.field];
      const modifier = sort.direction === 'asc' ? 1 : -1;
      if (typeof aVal === 'string') return aVal.localeCompare(bVal as string) * modifier;
      return ((aVal || 0) - (bVal as number || 0)) * modifier;
    });
  };

  const SortButton = ({ field, label }: { field: SortField; label: string }) => (
    <Button
      variant="ghost"
      size="sm"
      className="h-8 px-2 text-xs font-medium"
      onClick={() => handleSort(field)}
      data-testid={`sort-${field}`}
    >
      {label}
      {sort.field === field && (
        sort.direction === 'asc' ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />
      )}
      {sort.field !== field && <ArrowUpDown className="ml-1 h-3 w-3 opacity-50" />}
    </Button>
  );

  const IndicatorIcon = ({ indicator }: { indicator: string }) => {
    if (indicator === 'high') {
      return <Rocket className="h-4 w-4 text-green-500" />;
    } else if (indicator === 'medium') {
      return <Zap className="h-4 w-4 text-yellow-500" />;
    }
    return <Moon className="h-4 w-4 text-gray-400" />;
  };

  if (storeLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="space-y-4 p-1">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold font-display" data-testid="page-title">Intelligent Insights</h1>
            <p className="text-muted-foreground text-sm">Find products ready to scale with ads</p>
          </div>
          <IntelligenceNav />
        </div>

        {data && !data.metaConnected && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <AlertCircle className="h-4 w-4 text-blue-500 flex-shrink-0" />
            <span className="text-sm text-blue-700 dark:text-blue-300">
              Meta Ads not connected. Showing organic order trends only.
            </span>
          </div>
        )}

        {data?.insight && data.products.length > 0 && (
          <div className="p-4 rounded-lg bg-gradient-to-r from-green-500/10 to-emerald-500/10 border border-green-500/20">
            <div className="flex items-start gap-3">
              <TrendingUp className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-green-700 dark:text-green-300">
                {data.insight}
              </p>
            </div>
          </div>
        )}

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Rocket className="h-5 w-5 text-primary" />
                  Organic Winners
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Products ranked by daily order rate - without running ads
                </p>
              </div>
              <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRange)}>
                <SelectTrigger className="w-[140px]" data-testid="select-date-range">
                  <Calendar className="h-4 w-4 mr-2" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7days">Last 7 days</SelectItem>
                  <SelectItem value="30days">Last 30 days</SelectItem>
                  <SelectItem value="thisMonth">This month</SelectItem>
                  <SelectItem value="lastMonth">Last month</SelectItem>
                  <SelectItem value="all">All time</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : !data?.products || data.products.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Rocket className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No potential products found</p>
                <p className="text-xs mt-1">Sync orders from Shopify to analyze product performance</p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-lg text-xs font-medium text-muted-foreground">
                  <span className="w-8 text-center">#</span>
                  <SortButton field="name" label="Product" />
                  <div className="flex-1" />
                  <SortButton field="totalOrders" label="Orders" />
                  <SortButton field="activeDays" label="Active Days" />
                  <SortButton field="dailyRate" label="Daily Rate" />
                  <span className="w-24 text-center">Status</span>
                </div>
                <ScrollArea className="h-[500px]">
                  <div className="space-y-1">
                    {sortData(data.products).map((product, idx) => (
                      <div
                        key={product.productId}
                        className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-muted/50 transition-colors"
                        data-testid={`potential-row-${idx}`}
                      >
                        <div className="w-8 text-center text-sm font-medium text-muted-foreground">
                          {idx + 1}
                        </div>
                        
                        <div className="flex items-center gap-3 min-w-[180px] flex-1">
                          {product.image ? (
                            <img 
                              src={product.image} 
                              alt="" 
                              className="h-10 w-10 rounded-lg object-cover flex-shrink-0 cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" 
                              onClick={(e) => { e.stopPropagation(); setZoomedImage({ url: product.image, name: product.name }); }}
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                              <Package className="h-5 w-5 text-muted-foreground" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="font-medium text-sm block truncate max-w-[200px]">
                                  {truncateText(product.name, 30)}
                                </span>
                              </TooltipTrigger>
                              {product.name.length > 30 && (
                                <TooltipContent side="top" className="max-w-[300px]">
                                  <p>{product.name}</p>
                                </TooltipContent>
                              )}
                            </Tooltip>
                            {product.readyToPromote && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-green-500/10 text-green-600 border-green-500/30">
                                Ready to Promote
                              </Badge>
                            )}
                          </div>
                        </div>
                        
                        <div className="text-sm text-center w-20">
                          <span className="font-semibold">{product.totalOrders}</span>
                        </div>
                        
                        <div className="text-sm text-center w-24">
                          <span className="font-medium text-muted-foreground">{product.activeDays}</span>
                          <span className="text-xs text-muted-foreground ml-1">days</span>
                        </div>
                        
                        <div className="text-sm text-center w-24 flex items-center justify-center gap-1.5">
                          <IndicatorIcon indicator={product.indicator} />
                          <span className={cn(
                            "font-semibold",
                            product.indicator === 'high' ? "text-green-600 dark:text-green-400" :
                            product.indicator === 'medium' ? "text-yellow-600 dark:text-yellow-400" :
                            "text-muted-foreground"
                          )}>
                            {product.dailyRate}
                          </span>
                          <span className="text-xs text-muted-foreground">/day</span>
                        </div>
                        
                        <div className="w-24 text-center">
                          <Badge 
                            variant="secondary" 
                            className={cn(
                              "text-xs border-0",
                              product.isAdvertised 
                                ? "bg-green-500/10 text-green-600 dark:text-green-400" 
                                : "bg-red-500/10 text-red-600 dark:text-red-400"
                            )}
                          >
                            {product.isAdvertised ? '✓' : '✗'} {product.adStatus}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Image Zoom Dialog */}
        <Dialog open={!!zoomedImage} onOpenChange={() => setZoomedImage(null)}>
          <DialogContent className="max-w-lg p-0 overflow-hidden bg-background">
            <DialogTitle className="sr-only">{zoomedImage?.name || 'Product Image'}</DialogTitle>
            <DialogDescription className="sr-only">Zoomed view of product image</DialogDescription>
            <div className="relative">
              <button
                onClick={() => setZoomedImage(null)}
                className="absolute top-2 right-2 z-10 bg-background/80 hover:bg-background rounded-full p-1.5 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
              {zoomedImage && (
                <img 
                  src={zoomedImage.url} 
                  alt={zoomedImage.name}
                  className="w-full h-auto max-h-[70vh] object-contain"
                />
              )}
              {zoomedImage && (
                <div className="p-3 border-t bg-muted/30">
                  <p className="text-sm font-medium text-center">{zoomedImage.name}</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
