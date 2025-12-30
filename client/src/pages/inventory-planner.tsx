import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, PackageSearch, ChevronRight, CheckCircle, X, Check } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { IntelligenceNav } from "@/components/intelligence-nav";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { updateProductCogs } from "@/lib/api";
import { toast } from "sonner";

type SortField = 'name' | 'ordersInPeriod' | 'dailyRate' | 'nextWeek' | 'twoWeeks';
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
  cogs?: string | null;
}

interface CogsEditState {
  value: string;
  isSaving: boolean;
  showSuccess: boolean;
}

export default function InventoryPlanner() {
  const { storeId, loading: storeLoading } = useStoreId();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'dailyRate', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('7days');
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  const [editingCogs, setEditingCogs] = useState<Record<string, CogsEditState>>({});
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);
  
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

  const { data: dbProducts } = useQuery({
    queryKey: ["/api/products", storeId],
    queryFn: async () => {
      if (!storeId) return [];
      const res = await fetch(`/api/products?storeId=${storeId}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!storeId,
  });

  const updateCogsMutation = useMutation({
    mutationFn: async ({ productId, cogs }: { productId: string; cogs: string }) => {
      const dbProduct = dbProducts?.find((p: any) => String(p.productId) === String(productId));
      if (!dbProduct) {
        console.error("Product not found. Looking for:", productId, "Available:", dbProducts?.map((p: any) => p.productId));
        throw new Error("Product not found in database");
      }
      return updateProductCogs(dbProduct.id, cogs);
    },
    onMutate: ({ productId }) => {
      setEditingCogs(prev => ({
        ...prev,
        [productId]: { ...prev[productId], isSaving: true }
      }));
    },
    onSuccess: (_, { productId, cogs }) => {
      // Optimistically update the cache FIRST so the new value is shown immediately
      queryClient.setQueryData(
        ["/api/analytics/inventory-planner", storeId, startDate, endDate],
        (oldData: InventoryProduct[] | undefined) => {
          if (!oldData) return oldData;
          return oldData.map(p => 
            p.productId === productId 
              ? { ...p, cogs }
              : p
          );
        }
      );
      
      // Show success state
      setEditingCogs(prev => ({
        ...prev,
        [productId]: { value: cogs, isSaving: false, showSuccess: true }
      }));
      toast.success("COGS saved!", { duration: 2000 });
      
      // Clear editing state after animation
      setTimeout(() => {
        setEditingCogs(prev => {
          const newState = { ...prev };
          delete newState[productId];
          return newState;
        });
      }, 1200);
      
      // Invalidate other related queries in background
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-delivery", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
      
      // Invalidate orders after delay to allow background recalculation
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
      }, 1500);
    },
    onError: (error: Error, { productId }) => {
      setEditingCogs(prev => ({
        ...prev,
        [productId]: { ...prev[productId], isSaving: false }
      }));
      toast.error(error.message || "Failed to update COGS");
    }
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
      <div className="space-y-3 sm:space-y-4 p-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-display" data-testid="page-title">Intelligent Insights</h1>
            <p className="text-muted-foreground text-xs sm:text-sm">Inventory planning and restocking forecasts</p>
          </div>
          <IntelligenceNav />
        </div>

        <Card>
          <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                  <PackageSearch className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
                  Inventory Forecast
                </CardTitle>
                <p className="text-[10px] sm:text-xs text-muted-foreground mt-1">
                  Daily rate based on recent {dateRange === '7days' ? '7-day' : dateRange === '30days' ? '30-day' : dateRange === 'thisMonth' ? 'this month' : dateRange === 'lastMonth' ? 'last month' : 'all-time'} order trends
                </p>
              </div>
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
            ) : !inventoryData || inventoryData.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <PackageSearch className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p>No inventory data available</p>
                <p className="text-xs mt-1">Start by syncing orders from Shopify</p>
              </div>
            ) : (
              <div className="space-y-2 overflow-x-auto">
                <div className="min-w-[600px]">
                  <div className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 bg-muted/50 rounded-lg text-[10px] sm:text-xs font-medium text-muted-foreground">
                    <span className="w-5 sm:w-6"></span>
                    <SortButton field="name" label="Product" />
                    <div className="flex-1" />
                    <span className="w-12 sm:w-16 text-center"><SortButton field="ordersInPeriod" label="Orders" /></span>
                    <span className="w-14 sm:w-20 text-center"><SortButton field="dailyRate" label="Rate" /></span>
                    <span className="w-12 sm:w-16 text-center"><SortButton field="nextWeek" label="7 Days" /></span>
                    <span className="w-12 sm:w-16 text-center"><SortButton field="twoWeeks" label="14 Days" /></span>
                    <span className="w-24 sm:w-32 text-center">COGS</span>
                  </div>
                  <ScrollArea className="h-[400px] sm:h-[500px]">
                    <div className="space-y-1">
                      {sortData(inventoryData).map((product, idx) => (
                        <div key={product.productId}>
                          <div
                            className={cn(
                              "flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 sm:py-3 rounded-lg hover:bg-muted/50 transition-colors",
                              product.hasVariants && "cursor-pointer"
                            )}
                            onClick={() => product.hasVariants && toggleExpanded(product.productId)}
                            data-testid={`inventory-row-${idx}`}
                          >
                            <div className="w-5 sm:w-6 flex items-center justify-center">
                              {product.hasVariants ? (
                                <ChevronRight 
                                  className={cn(
                                    "h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground transition-transform",
                                    expandedProducts.has(product.productId) && "rotate-90"
                                  )} 
                                />
                              ) : (
                                <div className="w-3 sm:w-4" />
                              )}
                            </div>
                            
                            <div className="flex items-center gap-2 sm:gap-3 min-w-[120px] sm:min-w-[160px]">
                              {product.image ? (
                                <img 
                                  src={product.image} 
                                  alt="" 
                                  className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg object-cover flex-shrink-0 cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" 
                                  onClick={(e) => { e.stopPropagation(); setZoomedImage({ url: product.image, name: product.name }); }}
                                />
                              ) : (
                                <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                                  <Package className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="font-medium text-xs sm:text-sm block truncate max-w-[100px] sm:max-w-[150px]">
                                      {truncateText(product.name, 16)}
                                    </span>
                                  </TooltipTrigger>
                                  {product.name.length > 16 && (
                                    <TooltipContent side="top" className="max-w-[300px]">
                                      <p>{product.name}</p>
                                    </TooltipContent>
                                  )}
                                </Tooltip>
                                {product.hasVariants && (
                                  <span className="text-[10px] sm:text-xs text-muted-foreground">
                                    {product.variants.length} variants
                                  </span>
                                )}
                              </div>
                            </div>
                            
                            <div className="flex-1" />
                            
                            <div className="w-12 sm:w-16 text-xs sm:text-sm text-center">
                              <span className="font-semibold text-primary">{product.ordersInPeriod}</span>
                            </div>
                            
                            <div className="w-14 sm:w-20 text-xs sm:text-sm text-center">
                              <span className="font-semibold">{product.dailyRate}</span>
                              <span className="text-[10px] sm:text-xs text-muted-foreground">/d</span>
                            </div>
                            
                            <div className="w-12 sm:w-16 text-xs sm:text-sm text-center">
                              <span className="font-semibold">{product.nextWeek}</span>
                            </div>
                            
                            <div className="w-12 sm:w-16 text-xs sm:text-sm text-center">
                              <span className="font-semibold">{product.twoWeeks}</span>
                            </div>
                            
                            <div className="w-24 sm:w-32" onClick={(e) => e.stopPropagation()}>
                              {editingCogs[product.productId] ? (
                                <div className={cn(
                                  "flex items-center gap-1 rounded-lg px-1 transition-all duration-300",
                                  editingCogs[product.productId].showSuccess && "bg-green-100 dark:bg-green-900/30"
                                )}>
                                  {editingCogs[product.productId].showSuccess ? (
                                    <div className="flex items-center gap-1 px-1.5 sm:px-2 py-1 text-green-600 dark:text-green-400">
                                      <Check className="h-3 w-3 sm:h-4 sm:w-4 animate-pulse" />
                                      <span className="text-xs sm:text-sm font-medium">₹{editingCogs[product.productId].value}</span>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="relative flex-1">
                                        <span className="absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-[10px] sm:text-xs">₹</span>
                                        <Input
                                          type="number"
                                          value={editingCogs[product.productId].value}
                                          onChange={(e) => setEditingCogs({ ...editingCogs, [product.productId]: { ...editingCogs[product.productId], value: e.target.value } })}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              updateCogsMutation.mutate({ productId: product.productId, cogs: editingCogs[product.productId].value });
                                            }
                                          }}
                                          className="h-7 sm:h-8 w-full text-xs sm:text-sm pl-4 sm:pl-5 pr-1"
                                          placeholder="Enter"
                                          autoFocus
                                          disabled={editingCogs[product.productId].isSaving}
                                        />
                                      </div>
                                      {editingCogs[product.productId].isSaving ? (
                                        <Loader2 className="h-3 w-3 sm:h-4 sm:w-4 animate-spin text-muted-foreground flex-shrink-0" />
                                      ) : (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 w-6 sm:h-7 sm:w-7 p-0 flex-shrink-0 hover:bg-green-100 dark:hover:bg-green-900/30"
                                          onClick={() => {
                                            updateCogsMutation.mutate({ productId: product.productId, cogs: editingCogs[product.productId].value });
                                          }}
                                        >
                                          <Check className="h-3 w-3 sm:h-4 sm:w-4 text-green-600" />
                                        </Button>
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingCogs({ ...editingCogs, [product.productId]: { value: product.cogs || '', isSaving: false, showSuccess: false } });
                                  }}
                                  className={cn(
                                    "text-xs sm:text-sm hover:bg-muted px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg border transition-colors w-full text-center",
                                    product.cogs ? "border-transparent font-medium bg-muted/50" : "border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary"
                                  )}
                                >
                                  {product.cogs ? `₹${product.cogs}` : '+ COGS'}
                                </button>
                              )}
                            </div>
                          </div>
                          
                          {product.hasVariants && expandedProducts.has(product.productId) && (
                            <div className="ml-6 sm:ml-9 mr-2 sm:mr-3 mb-2 pl-3 sm:pl-4 border-l-2 border-muted space-y-1">
                              <div className="grid grid-cols-[minmax(80px,140px)_45px_45px_45px_45px] sm:grid-cols-[minmax(120px,180px)_60px_60px_60px_60px] gap-1 sm:gap-2 px-2 sm:px-3 py-1 sm:py-1.5 text-[10px] sm:text-xs text-muted-foreground items-center">
                                <span>Variant</span>
                                <span className="text-center">Orders</span>
                                <span className="text-center">Rate</span>
                                <span className="text-center">7 Days</span>
                                <span className="text-center">14 Days</span>
                              </div>
                              {product.variants.map((variant, vIdx) => (
                                <div
                                  key={vIdx}
                                  className="grid grid-cols-[minmax(80px,140px)_45px_45px_45px_45px] sm:grid-cols-[minmax(120px,180px)_60px_60px_60px_60px] gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-muted/30 text-xs sm:text-sm items-center"
                                  data-testid={`variant-row-${idx}-${vIdx}`}
                                >
                                  <div className="min-w-0">
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="text-muted-foreground truncate block text-[10px] sm:text-xs">
                                          {truncateText(variant.title, 14)}
                                        </span>
                                      </TooltipTrigger>
                                      {variant.title.length > 14 && (
                                        <TooltipContent side="top">
                                          <p>{variant.title}</p>
                                        </TooltipContent>
                                      )}
                                    </Tooltip>
                                  </div>
                                  
                                  <div className="text-center text-[10px] sm:text-xs">
                                    <span className="font-medium">{variant.ordersInPeriod}</span>
                                  </div>
                                  
                                  <div className="text-center text-[10px] sm:text-xs">
                                    <span className="font-medium">{variant.dailyRate}</span>
                                  </div>
                                  
                                  <div className="text-center text-[10px] sm:text-xs">
                                    <span className="font-medium">{variant.nextWeek}</span>
                                  </div>
                                  
                                  <div className="text-center text-[10px] sm:text-xs">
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
