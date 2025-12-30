import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MapPin, Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, ChevronRight, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { IntelligenceNav } from "@/components/intelligence-nav";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";

const truncateText = (text: string, maxLength: number): string => {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
};

const formatIndianNumber = (num: number | undefined | null): string => {
  if (num === undefined || num === null) return "₹0";
  const absNum = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (absNum >= 10000000) {
    return sign + "₹" + (absNum / 10000000).toFixed(2) + " Cr";
  } else if (absNum >= 100000) {
    return sign + "₹" + (absNum / 100000).toFixed(2) + " L";
  } else if (absNum >= 1000) {
    return sign + "₹" + (absNum / 1000).toFixed(2) + "K";
  }
  return sign + "₹" + absNum.toFixed(0);
};

type SortField = 'name' | 'delivered' | 'rto' | 'deliveryRate' | 'netProfit';
type SortDirection = 'asc' | 'desc';
type DateRange = 'today' | 'yesterday' | '7days' | '30days' | 'thisMonth' | 'lastMonth' | 'all';

const getDateRange = (range: DateRange): { startDate: string | null; endDate: string | null } => {
  const today = new Date();
  switch (range) {
    case 'today':
      return { startDate: format(today, 'yyyy-MM-dd'), endDate: format(today, 'yyyy-MM-dd') };
    case 'yesterday':
      const yesterday = subDays(today, 1);
      return { startDate: format(yesterday, 'yyyy-MM-dd'), endDate: format(yesterday, 'yyyy-MM-dd') };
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

interface ProductBreakdown {
  productId: string;
  name: string;
  image: string;
  delivered: number;
  rto: number;
  ndr: number;
  total: number;
  deliveryRate: number;
  netProfit: number;
}

interface StateData {
  state: string;
  delivered: number;
  rto: number;
  ndr: number;
  lost: number;
  total: number;
  deliveryRate: number;
  rtoRate: number;
  ndrRate: number;
  lostRate: number;
  profit: number;
  loss: number;
  netProfit: number;
  products: ProductBreakdown[];
}

export default function StatePerformance() {
  const { storeId, loading: storeLoading } = useStoreId();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('30days');
  const [expandedStates, setExpandedStates] = useState<Set<string>>(new Set());
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);
  
  const { startDate, endDate } = getDateRange(dateRange);

  const { data: stateData, isLoading } = useQuery({
    queryKey: ["/api/analytics/state-performance", storeId, startDate, endDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await fetch(`/api/analytics/state-performance?${params}`);
      if (!res.ok) throw new Error("Failed to fetch state performance");
      return res.json() as Promise<StateData[]>;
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

  const sortData = (data: StateData[]): StateData[] => {
    return [...data].sort((a, b) => {
      const aVal = sort.field === 'name' ? a.state : a[sort.field];
      const bVal = sort.field === 'name' ? b.state : b[sort.field];
      const modifier = sort.direction === 'asc' ? 1 : -1;
      if (typeof aVal === 'string') return aVal.localeCompare(bVal as string) * modifier;
      return ((aVal || 0) - (bVal as number || 0)) * modifier;
    });
  };

  const toggleExpanded = (state: string) => {
    const newExpanded = new Set(expandedStates);
    if (newExpanded.has(state)) {
      newExpanded.delete(state);
    } else {
      newExpanded.add(state);
    }
    setExpandedStates(newExpanded);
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

  if (storeLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <TooltipProvider>
    <div className="space-y-3 sm:space-y-4 p-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-display" data-testid="page-title">Intelligent Insights</h1>
          <p className="text-muted-foreground text-xs sm:text-sm">State-wise delivery performance analysis</p>
        </div>
        <IntelligenceNav />
      </div>

      <Card>
        <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              State-wise Performance
            </CardTitle>
            <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRange)}>
              <SelectTrigger className="w-full sm:w-[140px] h-8 sm:h-9 text-xs sm:text-sm" data-testid="select-date-range">
                <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />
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
        <CardContent className="px-2 sm:px-6">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !stateData || stateData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MapPin className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p>No state performance data available</p>
            </div>
          ) : (
            <div className="space-y-2 overflow-x-auto">
              <div className="min-w-[600px]">
                <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 bg-muted/50 rounded-lg text-[10px] sm:text-xs font-medium text-muted-foreground">
                  <span className="w-5 sm:w-6"></span>
                  <SortButton field="name" label="State" />
                  <div className="flex-1" />
                  <span className="w-10 sm:w-12 text-center">Orders</span>
                  <span className="w-10 sm:w-12 text-center"><SortButton field="delivered" label="Del" /></span>
                  <span className="w-10 sm:w-12 text-center"><SortButton field="rto" label="RTO" /></span>
                  <span className="w-10 sm:w-14 text-center text-blue-600 dark:text-blue-400">Transit</span>
                  <span className="w-10 sm:w-12 text-center text-orange-600 dark:text-orange-400">NDR</span>
                  <span className="w-16 sm:w-20 text-center"><SortButton field="deliveryRate" label="Del %" /></span>
                  <span className="w-14 sm:w-16 text-center"><SortButton field="netProfit" label="Profit" /></span>
                </div>
                <ScrollArea className="h-[400px] sm:h-[500px]">
                  <div className="space-y-1">
                    {sortData(stateData).map((state, idx) => (
                      <div key={state.state}>
                        <div
                          className={cn(
                            "flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 sm:py-3 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer",
                            expandedStates.has(state.state) && "bg-muted/30"
                          )}
                          onClick={() => toggleExpanded(state.state)}
                          data-testid={`state-row-${idx}`}
                        >
                          <div className="w-5 sm:w-6 flex items-center justify-center">
                            <ChevronRight 
                              className={cn(
                                "h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground transition-transform",
                                expandedStates.has(state.state) && "rotate-90"
                              )} 
                            />
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-[80px] sm:min-w-[120px]">
                            <MapPin className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                            <span className="font-medium text-xs sm:text-sm">{state.state}</span>
                          </div>
                          <div className="flex-1" />
                          <div className="w-10 sm:w-12 text-xs sm:text-sm text-center">
                            <span className="font-semibold">{state.total || (state.delivered + state.rto + (state.ndr || 0) + (state.lost || 0))}</span>
                          </div>
                          <div className="w-10 sm:w-12 text-xs sm:text-sm text-center">
                            <span className="text-green-600 dark:text-green-400 font-semibold">{state.delivered}</span>
                          </div>
                          <div className="w-10 sm:w-12 text-xs sm:text-sm text-center">
                            <span className="text-red-600 dark:text-red-400 font-semibold">{state.rto}</span>
                          </div>
                          <div className="w-10 sm:w-14 text-xs sm:text-sm text-center">
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">{state.lost || 0}</span>
                          </div>
                          <div className="w-10 sm:w-12 text-xs sm:text-sm text-center">
                            <span className="text-orange-600 dark:text-orange-400 font-semibold">{state.ndr || 0}</span>
                          </div>
                          <div className="w-16 sm:w-20 flex flex-col gap-0.5 sm:gap-1">
                            <div className="flex items-center justify-center text-[10px] sm:text-xs">
                              <span className={cn(
                                "font-semibold",
                                state.deliveryRate >= 70 ? "text-green-600 dark:text-green-400" :
                                state.deliveryRate >= 50 ? "text-yellow-600 dark:text-yellow-400" :
                                "text-red-600 dark:text-red-400"
                              )}>
                                {state.deliveryRate.toFixed(1)}%
                              </span>
                            </div>
                            <Progress 
                              value={state.deliveryRate} 
                              className={cn(
                                "h-1 sm:h-1.5",
                                state.deliveryRate >= 70 ? "[&>div]:bg-green-500" :
                                state.deliveryRate >= 50 ? "[&>div]:bg-yellow-500" :
                                "[&>div]:bg-red-500"
                              )}
                            />
                          </div>
                          <div className="w-14 sm:w-16 text-xs sm:text-sm text-center">
                            <span className={cn(
                              "font-semibold",
                              state.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                            )}>
                              {formatIndianNumber(state.netProfit)}
                            </span>
                          </div>
                        </div>
                      
                        {expandedStates.has(state.state) && state.products && state.products.length > 0 && (
                          <div className="ml-6 sm:ml-9 mr-2 sm:mr-3 mb-2 pl-3 sm:pl-4 border-l-2 border-muted space-y-1">
                            <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 text-[10px] sm:text-xs text-muted-foreground">
                              <span>Product</span>
                              <div className="flex-1" />
                              <span className="w-10 sm:w-14 text-center">Del</span>
                              <span className="w-10 sm:w-14 text-center">RTO</span>
                              <span className="w-10 sm:w-14 text-center">NDR</span>
                              <span className="w-16 sm:w-24 text-center">Del %</span>
                              <span className="w-14 sm:w-20 text-center">Profit</span>
                            </div>
                            {state.products.map((product, pIdx) => (
                              <div
                                key={product.productId}
                                className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-muted/30 text-xs sm:text-sm"
                                data-testid={`product-row-${idx}-${pIdx}`}
                              >
                                <div className="flex items-center gap-1.5 sm:gap-2 min-w-[80px] sm:min-w-[120px]">
                                  {product.image ? (
                                    <img 
                                      src={product.image} 
                                      alt="" 
                                      className="h-6 w-6 sm:h-7 sm:w-7 rounded object-cover flex-shrink-0 cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" 
                                      onClick={(e) => { e.stopPropagation(); setZoomedImage({ url: product.image, name: product.name }); }}
                                    />
                                  ) : (
                                    <div className="h-6 w-6 sm:h-7 sm:w-7 rounded bg-muted flex items-center justify-center flex-shrink-0">
                                      <Package className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-muted-foreground" />
                                    </div>
                                  )}
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="truncate text-[10px] sm:text-xs font-medium">{truncateText(product.name, 12)}</span>
                                    </TooltipTrigger>
                                    {product.name.length > 12 && (
                                      <TooltipContent side="top" className="max-w-[250px]">
                                        <p className="text-xs">{product.name}</p>
                                      </TooltipContent>
                                    )}
                                  </Tooltip>
                                </div>
                                <div className="flex-1" />
                                <span className="w-10 sm:w-14 text-center text-green-600 dark:text-green-400 text-[10px] sm:text-xs font-medium">{product.delivered}</span>
                                <span className="w-10 sm:w-14 text-center text-red-600 dark:text-red-400 text-[10px] sm:text-xs font-medium">{product.rto}</span>
                                <span className="w-10 sm:w-14 text-center text-orange-600 dark:text-orange-400 text-[10px] sm:text-xs font-medium">{product.ndr}</span>
                                <div className="w-16 sm:w-24 flex flex-col gap-0.5">
                                  <span className={cn(
                                    "text-[10px] sm:text-xs font-medium text-center",
                                    product.deliveryRate >= 70 ? "text-green-600" : product.deliveryRate >= 50 ? "text-yellow-600" : "text-red-600"
                                  )}>
                                    {product.deliveryRate.toFixed(1)}%
                                  </span>
                                  <Progress 
                                    value={product.deliveryRate} 
                                    className={cn(
                                      "h-1",
                                      product.deliveryRate >= 70 ? "[&>div]:bg-green-500" :
                                      product.deliveryRate >= 50 ? "[&>div]:bg-yellow-500" :
                                      "[&>div]:bg-red-500"
                                    )}
                                  />
                                </div>
                                <span className={cn(
                                  "w-14 sm:w-20 text-center text-[10px] sm:text-xs font-medium",
                                  product.netProfit >= 0 ? "text-green-600" : "text-red-600"
                                )}>
                                  {formatIndianNumber(product.netProfit)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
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
