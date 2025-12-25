import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, PackageSearch, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";

type SortField = 'name' | 'dailyRate' | 'nextWeek' | 'twoWeeks';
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

interface InventoryVariant {
  title: string;
  ordersInPeriod: number;
  dailyRate: number;
  nextWeek: number;
  twoWeeks: number;
}

interface InventoryProduct {
  productId: string;
  name: string;
  image: string;
  ordersInPeriod: number;
  daysInPeriod?: number;
  dailyRate: number;
  nextWeek: number;
  twoWeeks: number;
  hasVariants: boolean;
  variants: InventoryVariant[];
}

export default function InventoryPlanner() {
  const { storeId, loading: storeLoading } = useStoreId();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'dailyRate', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('7days');
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  
  const { startDate, endDate } = getDateRange(dateRange);

  const { data: inventoryData, isLoading } = useQuery({
    queryKey: ["/api/analytics/inventory-planner", storeId, startDate, endDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await fetch(`/api/analytics/inventory-planner?${params}`);
      if (!res.ok) throw new Error("Failed to fetch inventory data");
      return res.json() as Promise<InventoryProduct[]>;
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

  const sortData = (data: InventoryProduct[]): InventoryProduct[] => {
    return [...data].sort((a, b) => {
      const aVal = sort.field === 'name' ? a.name : a[sort.field];
      const bVal = sort.field === 'name' ? b.name : b[sort.field];
      const modifier = sort.direction === 'asc' ? 1 : -1;
      if (typeof aVal === 'string') return aVal.localeCompare(bVal as string) * modifier;
      return ((aVal || 0) - (bVal as number || 0)) * modifier;
    });
  };

  const toggleExpanded = (productId: string) => {
    const newExpanded = new Set(expandedProducts);
    if (newExpanded.has(productId)) {
      newExpanded.delete(productId);
    } else {
      newExpanded.add(productId);
    }
    setExpandedProducts(newExpanded);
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
      <div className="space-y-6 p-1">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold font-display" data-testid="page-title">Inventory Planner</h1>
            <p className="text-muted-foreground text-sm">Track product velocity and plan restocking</p>
          </div>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <PackageSearch className="h-5 w-5 text-primary" />
                  Inventory Forecast
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Daily rate based on recent {dateRange === '7days' ? '7-day' : dateRange === '30days' ? '30-day' : dateRange === 'thisMonth' ? 'this month' : dateRange === 'lastMonth' ? 'last month' : 'all-time'} order trends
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
            ) : !inventoryData || inventoryData.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <PackageSearch className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No inventory data available</p>
                <p className="text-xs mt-1">Start by syncing orders from Shopify</p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-lg text-xs font-medium text-muted-foreground">
                  <span className="w-8"></span>
                  <span className="min-w-[180px] flex-1">Product</span>
                  <SortButton field="dailyRate" label="Daily Rate" />
                  <SortButton field="nextWeek" label="Next Week" />
                  <SortButton field="twoWeeks" label="2 Weeks" />
                </div>
                <ScrollArea className="h-[500px]">
                  <div className="space-y-1">
                    {sortData(inventoryData).map((product, idx) => (
                      <div key={product.productId}>
                        <div
                          className={cn(
                            "flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-muted/50 transition-colors",
                            product.hasVariants && "cursor-pointer"
                          )}
                          onClick={() => product.hasVariants && toggleExpanded(product.productId)}
                          data-testid={`inventory-row-${idx}`}
                        >
                          <div className="w-8 flex items-center justify-center">
                            {product.hasVariants ? (
                              <ChevronRight 
                                className={cn(
                                  "h-4 w-4 text-muted-foreground transition-transform",
                                  expandedProducts.has(product.productId) && "rotate-90"
                                )} 
                              />
                            ) : (
                              <div className="w-4" />
                            )}
                          </div>
                          
                          <div className="flex items-center gap-3 min-w-[180px] flex-1">
                            {product.image ? (
                              <img src={product.image} alt="" className="h-10 w-10 rounded-lg object-cover flex-shrink-0" />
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
                              <div className="flex items-center gap-2">
                                {product.hasVariants && (
                                  <span className="text-xs text-muted-foreground">
                                    {product.variants.length} variants
                                  </span>
                                )}
                                <span className="text-xs text-muted-foreground">
                                  {product.ordersInPeriod} orders
                                </span>
                              </div>
                            </div>
                          </div>
                          
                          <div className="text-sm text-center w-24">
                            <span className="font-semibold text-primary">{product.dailyRate}</span>
                            <span className="text-xs text-muted-foreground ml-1">/day</span>
                          </div>
                          
                          <div className="text-sm text-center w-24">
                            <span className="font-semibold">{product.nextWeek}</span>
                            <span className="text-xs text-muted-foreground ml-1">units</span>
                          </div>
                          
                          <div className="text-sm text-center w-24">
                            <span className="font-semibold">{product.twoWeeks}</span>
                            <span className="text-xs text-muted-foreground ml-1">units</span>
                          </div>
                        </div>
                        
                        {product.hasVariants && expandedProducts.has(product.productId) && (
                          <div className="ml-11 mr-3 mb-2 pl-4 border-l-2 border-muted space-y-1">
                            {product.variants.map((variant, vIdx) => (
                              <div
                                key={vIdx}
                                className="flex items-center gap-3 px-3 py-2 rounded-lg bg-muted/30 text-sm"
                                data-testid={`variant-row-${idx}-${vIdx}`}
                              >
                                <div className="min-w-[180px] flex-1">
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="text-muted-foreground truncate block max-w-[180px]">
                                        {truncateText(variant.title, 25)}
                                      </span>
                                    </TooltipTrigger>
                                    {variant.title.length > 25 && (
                                      <TooltipContent side="top">
                                        <p>{variant.title}</p>
                                      </TooltipContent>
                                    )}
                                  </Tooltip>
                                </div>
                                
                                <div className="text-center w-24">
                                  <span className="font-medium">{variant.dailyRate}</span>
                                  <span className="text-xs text-muted-foreground ml-1">/day</span>
                                </div>
                                
                                <div className="text-center w-24">
                                  <span className="font-medium">{variant.nextWeek}</span>
                                </div>
                                
                                <div className="text-center w-24">
                                  <span className="font-medium">{variant.twoWeeks}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </TooltipProvider>
  );
}
