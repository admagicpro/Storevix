import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { updateProductCogs } from "@/lib/api";
import { Package, MapPin, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, ChevronRight, CheckCircle, AlertTriangle, Check, X } from "lucide-react";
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

interface StateBreakdown {
  state: string;
  delivered: number;
  rto: number;
  ndr: number;
  total: number;
  deliveryRate: number;
  netProfit: number;
}

interface ProductData {
  productId: string;
  name: string;
  image: string;
  cogs: string | null;
  created: number;
  manifested: number;
  inTransit: number;
  delivered: number;
  rto: number;
  ndr: number;
  cancelled: number;
  lost: number;
  total: number;
  deliveryRate: number;
  rtoRate: number;
  ndrRate: number;
  lostRate: number;
  profit: number;
  loss: number;
  netProfit: number;
  states: StateBreakdown[];
}

interface CogsEditState {
  value: string;
  isSaving: boolean;
  showSuccess: boolean;
  lastChange: number;
}

export default function ProductPerformance() {
  const { storeId, loading: storeLoading } = useStoreId();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('30days');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  const [editingCogs, setEditingCogs] = useState<Record<string, CogsEditState>>({});
  const saveTimeouts = useRef<Record<string, NodeJS.Timeout>>({});
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);
  
  const { startDate, endDate } = getDateRange(dateRange);

  const { data: productData, isLoading } = useQuery({
    queryKey: ["/api/analytics/product-performance", storeId, startDate, endDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await fetch(`/api/analytics/product-performance?${params}`);
      if (!res.ok) throw new Error("Failed to fetch product performance");
      return res.json() as Promise<ProductData[]>;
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
    mutationFn: async ({ productId, cogs, name, image }: { productId: string; cogs: string; name?: string; image?: string }) => {
      // Use new endpoint that creates product if not exists
      const res = await fetch(`/api/products/by-product-id/${productId}?storeId=${storeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cogs, name, image }),
      });
      if (!res.ok) throw new Error("Failed to update COGS");
      return res.json();
    },
    onSuccess: (_, variables) => {
      // Optimistically update the cache FIRST so the new value is shown immediately
      queryClient.setQueryData(
        ["/api/analytics/product-performance", storeId, startDate, endDate],
        (oldData: ProductData[] | undefined) => {
          if (!oldData) return oldData;
          return oldData.map(p => 
            p.productId === variables.productId 
              ? { ...p, cogs: variables.cogs }
              : p
          );
        }
      );
      
      // Show success state
      setEditingCogs(prev => ({
        ...prev,
        [variables.productId]: { ...prev[variables.productId], isSaving: false, showSuccess: true }
      }));
      toast.success("COGS saved!", { duration: 2000 });
      
      // Clear editing state after animation
      setTimeout(() => {
        setEditingCogs(prev => {
          const newState = { ...prev };
          delete newState[variables.productId];
          return newState;
        });
      }, 1200);
      
      // Invalidate other related queries in background (not blocking)
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/inventory-planner", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-delivery", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
      
      // Invalidate orders after a short delay to allow background recalculation to complete
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
      }, 1500);
    },
    onError: (error: Error, variables) => {
      setEditingCogs(prev => ({
        ...prev,
        [variables.productId]: { ...prev[variables.productId], isSaving: false }
      }));
      toast.error(error.message || "Failed to update COGS");
    }
  });

  const saveCogs = useCallback((productId: string) => {
    const editState = editingCogs[productId];
    if (!editState || editState.isSaving || !editState.value) return;
    
    if (saveTimeouts.current[productId]) {
      clearTimeout(saveTimeouts.current[productId]);
      delete saveTimeouts.current[productId];
    }
    
    setEditingCogs(prev => ({
      ...prev,
      [productId]: { ...prev[productId], isSaving: true }
    }));
    
    // Find product data to pass name and image for creating if needed
    const product = productData?.find(p => p.productId === productId);
    updateCogsMutation.mutate({ 
      productId, 
      cogs: editState.value,
      name: product?.name,
      image: product?.image
    });
  }, [editingCogs, updateCogsMutation, productData]);

  const handleCogsChange = useCallback((productId: string, value: string) => {
    // Just update the value - no auto-save, user must click checkmark or press Enter
    setEditingCogs(prev => ({
      ...prev,
      [productId]: { value, isSaving: false, showSuccess: false, lastChange: Date.now() }
    }));
  }, []);

  const startEditing = useCallback((productId: string, currentCogs: string | null) => {
    setEditingCogs(prev => ({
      ...prev,
      [productId]: { value: currentCogs || '', isSaving: false, showSuccess: false, lastChange: Date.now() }
    }));
  }, []);

  useEffect(() => {
    return () => {
      Object.values(saveTimeouts.current).forEach(timeout => clearTimeout(timeout));
    };
  }, []);

  const handleSort = (field: SortField) => {
    if (sort.field === field) {
      setSort({ field, direction: sort.direction === 'asc' ? 'desc' : 'asc' });
    } else {
      setSort({ field, direction: 'desc' });
    }
  };

  const sortData = (data: ProductData[]): ProductData[] => {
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

  const filteredData = productData?.filter(p => 
    !searchQuery || p.name.toLowerCase().includes(searchQuery.toLowerCase())
  ) || [];

  return (
    <TooltipProvider>
    <div className="space-y-3 sm:space-y-4 p-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-display" data-testid="page-title">Intelligent Insights</h1>
          <p className="text-muted-foreground text-xs sm:text-sm">Product-wise delivery performance analysis</p>
        </div>
        <IntelligenceNav />
      </div>

      <Card>
        <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <Package className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              Product Performance
            </CardTitle>
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <Input
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-[100px] sm:w-[140px] h-8 text-xs"
                data-testid="input-product-search"
              />
              <Select value={sort.field + '-' + sort.direction} onValueChange={(v) => {
                const [field, direction] = v.split('-') as [SortField, 'asc' | 'desc'];
                setSort({ field, direction });
              }}>
                <SelectTrigger className="h-8 w-[100px] sm:w-[130px] text-xs" data-testid="select-sort">
                  <ArrowUpDown className="h-3 w-3 mr-1" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="total-desc">Total (High)</SelectItem>
                  <SelectItem value="total-asc">Total (Low)</SelectItem>
                  <SelectItem value="delivered-desc">Delivered (High)</SelectItem>
                  <SelectItem value="rto-desc">RTO (High)</SelectItem>
                  <SelectItem value="deliveryRate-desc">Del% (High)</SelectItem>
                  <SelectItem value="deliveryRate-asc">Del% (Low)</SelectItem>
                  <SelectItem value="netProfit-desc">Profit (High)</SelectItem>
                  <SelectItem value="netProfit-asc">Profit (Low)</SelectItem>
                  <SelectItem value="name-asc">Name (A-Z)</SelectItem>
                </SelectContent>
              </Select>
              <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRange)}>
                <SelectTrigger className="h-8 w-[100px] sm:w-[130px] text-xs" data-testid="select-date-range">
                  <Calendar className="h-3 w-3 mr-1" />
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
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : !productData || productData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Package className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p>No product performance data available</p>
            </div>
          ) : (
            <div className="space-y-2 overflow-x-auto">
              <div className="flex items-center gap-2 px-2 py-1.5 bg-muted/50 rounded-lg text-[10px] font-medium text-muted-foreground min-w-[700px]">
                <span className="w-5 flex-shrink-0"></span>
                <span className="w-[130px] flex-shrink-0">Product</span>
                <span className="w-16 text-center flex-shrink-0">COGS</span>
                <div className="flex-1 min-w-[20px]" />
                <span className="w-10 text-center flex-shrink-0">Total</span>
                <span className="w-10 text-center text-slate-500 flex-shrink-0">Created</span>
                <span className="w-10 text-center text-purple-600 dark:text-purple-400 flex-shrink-0">Manifest</span>
                <span className="w-10 text-center text-blue-600 dark:text-blue-400 flex-shrink-0">Transit</span>
                <span className="w-10 text-center text-green-600 dark:text-green-400 flex-shrink-0">Delivered</span>
                <span className="w-8 text-center text-red-600 dark:text-red-400 flex-shrink-0">RTO</span>
                <span className="w-8 text-center text-orange-600 dark:text-orange-400 flex-shrink-0">NDR</span>
                <span className="w-10 text-center text-gray-500 flex-shrink-0">Cancel</span>
                <span className="w-10 text-center flex-shrink-0">Del%</span>
                <span className="w-14 text-center flex-shrink-0">Profit</span>
              </div>
              <ScrollArea className="h-[400px] sm:h-[500px]">
                <div className="space-y-1">
                  {sortData(filteredData).map((product, idx) => (
                    <div key={product.productId}>
                      <div
                        className={cn(
                          "flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer min-w-[700px]",
                          expandedProducts.has(product.productId) && "bg-muted/30"
                        )}
                        onClick={() => toggleExpanded(product.productId)}
                        data-testid={`product-row-${idx}`}
                      >
                        <div className="w-5 flex items-center justify-center flex-shrink-0">
                          <ChevronRight 
                            className={cn(
                              "h-3 w-3 text-muted-foreground transition-transform",
                              expandedProducts.has(product.productId) && "rotate-90"
                            )} 
                          />
                        </div>
                        <div className="flex items-center gap-2 w-[130px] flex-shrink-0">
                          {product.image ? (
                            <img 
                              src={product.image} 
                              alt="" 
                              className="h-7 w-7 rounded object-cover flex-shrink-0 cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all" 
                              onClick={(e) => { e.stopPropagation(); setZoomedImage({ url: product.image, name: product.name }); }}
                            />
                          ) : (
                            <div className="h-7 w-7 rounded bg-muted flex items-center justify-center flex-shrink-0">
                              <Package className="h-3.5 w-3.5 text-muted-foreground" />
                            </div>
                          )}
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="font-medium text-xs truncate max-w-[80px]">{truncateText(product.name, 10)}</span>
                            </TooltipTrigger>
                            {product.name.length > 10 && (
                              <TooltipContent side="top" className="max-w-[280px]">
                                <p className="text-xs">{product.name}</p>
                              </TooltipContent>
                            )}
                          </Tooltip>
                        </div>
                        <div className="w-16 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                          {editingCogs[product.productId] ? (
                            <div className={cn(
                              "flex items-center gap-1 rounded-lg transition-all duration-300",
                              editingCogs[product.productId].showSuccess && "bg-green-100 dark:bg-green-900/30"
                            )}>
                              {editingCogs[product.productId].showSuccess ? (
                                <div className="flex items-center gap-1 px-2 py-1 text-green-600 dark:text-green-400">
                                  <Check className="h-3 w-3" />
                                  <span className="text-xs font-medium">₹{Math.round(parseFloat(editingCogs[product.productId].value || '0'))}</span>
                                </div>
                              ) : (
                                <>
                                  <div className="relative flex-1">
                                    <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">₹</span>
                                    <Input
                                      type="number"
                                      value={editingCogs[product.productId].value}
                                      onChange={(e) => handleCogsChange(product.productId, e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          saveCogs(product.productId);
                                        } else if (e.key === 'Escape') {
                                          setEditingCogs(prev => {
                                            const newState = { ...prev };
                                            delete newState[product.productId];
                                            return newState;
                                          });
                                        }
                                      }}
                                      className="h-7 w-full text-xs pl-4 pr-1"
                                      placeholder="Cost"
                                      autoFocus
                                      disabled={editingCogs[product.productId].isSaving}
                                    />
                                  </div>
                                  {editingCogs[product.productId].isSaving ? (
                                    <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0 hover:bg-green-100 dark:hover:bg-green-900/30"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        saveCogs(product.productId);
                                      }}
                                    >
                                      <Check className="h-3 w-3 text-green-600" />
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                startEditing(product.productId, product.cogs);
                              }}
                              className={cn(
                                "text-xs hover:bg-muted px-2 py-1 rounded border transition-colors w-full text-center",
                                product.cogs ? "border-transparent font-medium bg-muted/50" : "border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary"
                              )}
                            >
                              {product.cogs ? `₹${Math.round(parseFloat(product.cogs))}` : '+ Add COGS'}
                            </button>
                          )}
                        </div>
                        <div className="flex-1 min-w-[20px]" />
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="font-semibold">{product.total}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="text-slate-500 font-semibold">{product.created || 0}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="text-purple-600 dark:text-purple-400 font-semibold">{product.manifested || 0}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="text-blue-600 dark:text-blue-400 font-semibold">{product.inTransit || 0}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="text-green-600 dark:text-green-400 font-semibold">{product.delivered}</span>
                        </div>
                        <div className="w-8 text-xs text-center flex-shrink-0">
                          <span className="text-red-600 dark:text-red-400 font-semibold">{product.rto}</span>
                        </div>
                        <div className="w-8 text-xs text-center flex-shrink-0">
                          <span className="text-orange-600 dark:text-orange-400 font-semibold">{product.ndr}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className="text-gray-500 font-semibold">{product.cancelled || 0}</span>
                        </div>
                        <div className="w-10 text-xs text-center flex-shrink-0">
                          <span className={cn(
                            "font-semibold",
                            product.deliveryRate >= 70 ? "text-green-600 dark:text-green-400" :
                            product.deliveryRate >= 50 ? "text-yellow-600 dark:text-yellow-400" :
                            "text-red-600 dark:text-red-400"
                          )}>
                            {product.deliveryRate.toFixed(0)}%
                          </span>
                        </div>
                        <div className="w-14 text-xs text-center flex-shrink-0">
                          <span className={cn(
                            "font-semibold",
                            product.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                          )}>
                            {formatIndianNumber(product.netProfit)}
                          </span>
                        </div>
                      </div>
                      
                      {expandedProducts.has(product.productId) && (
                        <div className="ml-9 mr-3 mb-2 pl-4 border-l-2 border-muted space-y-2">
                          {product.ndr > 0 && (
                            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-50 dark:bg-orange-900/20">
                              <AlertTriangle className="h-4 w-4 text-orange-500" />
                              <span className="text-xs text-orange-700 dark:text-orange-300">
                                {product.ndr} orders in NDR ({product.ndrRate.toFixed(1)}% of total)
                              </span>
                            </div>
                          )}
                          
                          {product.states && product.states.length > 0 && (
                            <>
                              <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground">
                                <span>State</span>
                                <div className="flex-1" />
                                <span className="w-14 text-center">Del</span>
                                <span className="w-14 text-center">RTO</span>
                                <span className="w-14 text-center">NDR</span>
                                <span className="w-24 text-center">Del %</span>
                                <span className="w-20 text-center">Profit</span>
                              </div>
                              {product.states.map((state, sIdx) => (
                                <div
                                  key={state.state}
                                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/30 text-sm"
                                  data-testid={`state-row-${idx}-${sIdx}`}
                                >
                                  <div className="flex items-center gap-2 min-w-[100px]">
                                    <MapPin className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                                    <span className="truncate text-xs font-medium">{state.state}</span>
                                  </div>
                                  <div className="flex-1" />
                                  <span className="w-14 text-center text-green-600 dark:text-green-400 text-xs font-medium">{state.delivered}</span>
                                  <span className="w-14 text-center text-red-600 dark:text-red-400 text-xs font-medium">{state.rto}</span>
                                  <span className="w-14 text-center text-orange-600 dark:text-orange-400 text-xs font-medium">{state.ndr}</span>
                                  <div className="w-24 flex flex-col gap-0.5">
                                    <span className={cn(
                                      "text-xs font-medium text-center",
                                      state.deliveryRate >= 70 ? "text-green-600" : state.deliveryRate >= 50 ? "text-yellow-600" : "text-red-600"
                                    )}>
                                      {state.deliveryRate.toFixed(1)}%
                                    </span>
                                    <Progress 
                                      value={state.deliveryRate} 
                                      className={cn(
                                        "h-1",
                                        state.deliveryRate >= 70 ? "[&>div]:bg-green-500" :
                                        state.deliveryRate >= 50 ? "[&>div]:bg-yellow-500" :
                                        "[&>div]:bg-red-500"
                                      )}
                                    />
                                  </div>
                                  <span className={cn(
                                    "w-20 text-center text-xs font-medium",
                                    state.netProfit >= 0 ? "text-green-600" : "text-red-600"
                                  )}>
                                    {formatIndianNumber(state.netProfit)}
                                  </span>
                                </div>
                              ))}
                            </>
                          )}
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
