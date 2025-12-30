import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { toast } from "sonner";
import { updateProductCogs } from "@/lib/api";
import { 
  Package, 
  MapPin, 
  TrendingUp, 
  TrendingDown,
  ArrowUpDown,
  Loader2,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Calendar,
  BarChart3
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";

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

export default function Analytics() {
  const [activeTab, setActiveTab] = useState("deliveryRates");
  const [productSort, setProductSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [deliverySort, setDeliverySort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [stateSort, setStateSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  
  // Filters for delivery rates tab
  const [dateRange, setDateRange] = useState<DateRange>('all');
  
  // Filters for products tab
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productDateRange, setProductDateRange] = useState<DateRange>('30days');
  
  // Filters for states tab
  const [stateDateRange, setStateDateRange] = useState<DateRange>('30days');
  
  // Expanded products for delivery rates tab
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  
  // Expanded states for states tab
  const [expandedStates, setExpandedStates] = useState<Set<string>>(new Set());
  
  // COGS editing state
  const [editingCogs, setEditingCogs] = useState<Record<string, string>>({});

  const { storeId, loading: storeLoading } = useStoreId();
  const queryClient = useQueryClient();
  
  // Fallback COGS state
  const [fallbackCogs, setFallbackCogs] = useState("");
  const [fallbackCogsType, setFallbackCogsType] = useState("percentage");
  const [cogsSaving, setCogsSaving] = useState(false);
  
  // COGS update mutation
  const updateCogsMutation = useMutation({
    mutationFn: ({ id, cogs }: { id: number; cogs: string }) => {
      const numVal = parseFloat(cogs);
      if (isNaN(numVal) || numVal < 0) {
        throw new Error("Invalid COGS value");
      }
      return updateProductCogs(id, cogs);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-delivery", storeId, startDate, endDate] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/inventory-planner", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
      toast.success("COGS updated");
      setEditingCogs({});
      
      // Invalidate orders after delay to allow background recalculation
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
      }, 1500);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to update COGS");
    }
  });

  const { data: kpiData, isLoading } = useQuery({
    queryKey: ["/api/dashboard/kpis", storeId],
    queryFn: async () => {
      if (!storeId) return null;
      const res = await fetch(`/api/dashboard/kpis?storeId=${storeId}`);
      return res.json();
    },
    enabled: !!storeId,
  });

  // Fetch cost settings
  const { data: costSettings } = useQuery({
    queryKey: ["/api/cost-settings", storeId],
    queryFn: async () => {
      if (!storeId) return null;
      const res = await fetch(`/api/cost-settings?storeId=${storeId}`);
      return res.json();
    },
    enabled: !!storeId,
  });

  // Fetch products to get COGS values
  const { data: productsData } = useQuery({
    queryKey: ["products", storeId],
    queryFn: async () => {
      if (!storeId) return [];
      const res = await fetch(`/api/products?storeId=${storeId}`);
      return res.json();
    },
    enabled: !!storeId,
  });

  // Initialize fallback COGS from settings when loaded
  if (costSettings && !fallbackCogs) {
    setFallbackCogs(costSettings.fallbackCogs || "30");
    setFallbackCogsType(costSettings.fallbackCogsType || "percentage");
  }

  // Auto-save fallback COGS
  const saveFallbackCogs = async (value: string, type: string) => {
    if (!storeId) return;
    setCogsSaving(true);
    try {
      await fetch(`/api/cost-settings?storeId=${storeId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fallbackCogs: value,
          fallbackCogsType: type,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/cost-settings", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/kpis", storeId] });
      toast.success("COGS saved");
    } catch {
      toast.error("Failed to save COGS");
    } finally {
      setCogsSaving(false);
    }
  };
  
  // Delivery rates query with date filter
  const { startDate, endDate } = getDateRange(dateRange);
  const { data: deliveryData, isLoading: deliveryLoading } = useQuery({
    queryKey: ["/api/analytics/product-delivery", storeId, startDate, endDate],
    queryFn: async () => {
      if (!storeId) return null;
      let url = `/api/analytics/product-delivery?storeId=${storeId}`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;
      const res = await fetch(url);
      return res.json();
    },
    enabled: !!storeId,
  });
  
  // Products tab query with separate date filter
  const { startDate: productStartDate, endDate: productEndDate } = getDateRange(productDateRange);
  const { data: productData, isLoading: productLoading } = useQuery({
    queryKey: ["/api/analytics/product-delivery", storeId, productStartDate, productEndDate, "products"],
    queryFn: async () => {
      if (!storeId) return null;
      let url = `/api/analytics/product-delivery?storeId=${storeId}`;
      if (productStartDate) url += `&startDate=${productStartDate}`;
      if (productEndDate) url += `&endDate=${productEndDate}`;
      const res = await fetch(url);
      return res.json();
    },
    enabled: !!storeId,
  });
  
  // States tab query with separate date filter
  const { startDate: stateStartDate, endDate: stateEndDate } = getDateRange(stateDateRange);
  const { data: stateData, isLoading: stateLoading } = useQuery({
    queryKey: ["/api/analytics/product-delivery", storeId, stateStartDate, stateEndDate, "states"],
    queryFn: async () => {
      if (!storeId) return null;
      let url = `/api/analytics/product-delivery?storeId=${storeId}`;
      if (stateStartDate) url += `&startDate=${stateStartDate}`;
      if (stateEndDate) url += `&endDate=${stateEndDate}`;
      const res = await fetch(url);
      return res.json();
    },
    enabled: !!storeId,
  });
  
  const toggleProductExpand = (productId: string) => {
    setExpandedProducts(prev => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };
  
  const toggleStateExpand = (stateName: string) => {
    setExpandedStates(prev => {
      const next = new Set(prev);
      if (next.has(stateName)) {
        next.delete(stateName);
      } else {
        next.add(stateName);
      }
      return next;
    });
  };

  const handleSort = (field: SortField, sortType: 'product' | 'delivery' | 'state') => {
    if (sortType === 'product') {
      setProductSort(prev => ({
        field,
        direction: prev.field === field && prev.direction === 'desc' ? 'asc' : 'desc'
      }));
    } else if (sortType === 'delivery') {
      setDeliverySort(prev => ({
        field,
        direction: prev.field === field && prev.direction === 'desc' ? 'asc' : 'desc'
      }));
    } else {
      setStateSort(prev => ({
        field,
        direction: prev.field === field && prev.direction === 'desc' ? 'asc' : 'desc'
      }));
    }
  };

  const sortData = (data: any[], sort: { field: SortField; direction: SortDirection }, isProduct: boolean) => {
    if (!data) return [];
    return [...data].sort((a, b) => {
      let aVal, bVal;
      if (sort.field === 'name') {
        aVal = isProduct ? a.name : a.state;
        bVal = isProduct ? b.name : b.state;
        return sort.direction === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      aVal = a[sort.field] || 0;
      bVal = b[sort.field] || 0;
      return sort.direction === 'asc' ? aVal - bVal : bVal - aVal;
    });
  };

  // Create a map of product COGS from productsData for quick lookup
  const productCogsMap = new Map<string, { cogs: string; id: number }>();
  if (productsData && Array.isArray(productsData)) {
    productsData.forEach((p: any) => {
      // Match by shopifyProductId or title
      if (p.shopifyProductId) {
        productCogsMap.set(String(p.shopifyProductId), { cogs: p.cogs || '', id: p.id });
      }
      if (p.title) {
        productCogsMap.set(p.title, { cogs: p.cogs || '', id: p.id });
      }
    });
  }

  // Products tab - Merge COGS data into product analytics from productData query
  const productsWithCogs = (productData?.products || []).map((p: any) => {
    const cogsData = productCogsMap.get(p.productId) || productCogsMap.get(p.productTitle);
    const netProfit = (p.profit || 0) - (p.loss || 0);
    return {
      ...p,
      name: p.productTitle,
      image: p.imageUrl,
      cogs: cogsData?.cogs || p.cogs || '',
      id: cogsData?.id || p.dbProductId || null,
      netProfit,
    };
  });

  const sortedProductsForTab = sortData(productsWithCogs, productSort, true);
  
  // Filter products by search
  const filteredProducts = sortedProductsForTab.filter((p: any) => {
    const matchesSearch = p.name?.toLowerCase().includes(productSearchQuery.toLowerCase()) || 
                          p.productId?.toString().includes(productSearchQuery) || 
                          false;
    return matchesSearch;
  });
  
  // Aggregate states from stateData query with products per state
  const aggregatedStates = (() => {
    const stateMap = new Map<string, { 
      state: string; 
      delivered: number; 
      rto: number; 
      ndr: number; 
      profit: number; 
      loss: number;
      products: Array<{
        productId: string;
        productTitle: string;
        imageUrl: string;
        delivered: number;
        rto: number;
        ndr: number;
        profit: number;
        loss: number;
        deliveryRate: number;
        netProfit: number;
      }>;
    }>();
    const products = stateData?.products || [];
    
    for (const product of products) {
      for (const s of product.states || []) {
        const existing = stateMap.get(s.state) || { 
          state: s.state, 
          delivered: 0, 
          rto: 0, 
          ndr: 0, 
          profit: 0, 
          loss: 0,
          products: [] as Array<{
            productId: string;
            productTitle: string;
            imageUrl: string;
            delivered: number;
            rto: number;
            ndr: number;
            profit: number;
            loss: number;
            deliveryRate: number;
            netProfit: number;
          }>
        };
        existing.delivered += s.delivered || 0;
        existing.rto += s.rto || 0;
        existing.ndr += s.ndr || 0;
        existing.profit += s.profit || 0;
        existing.loss += s.loss || 0;
        existing.products.push({
          productId: product.productId,
          productTitle: product.productTitle,
          imageUrl: product.imageUrl,
          delivered: s.delivered || 0,
          rto: s.rto || 0,
          ndr: s.ndr || 0,
          profit: s.profit || 0,
          loss: s.loss || 0,
          deliveryRate: (s.delivered + s.rto) > 0 ? Math.round((s.delivered / (s.delivered + s.rto)) * 100) : 0,
          netProfit: (s.profit || 0) - (s.loss || 0),
        });
        stateMap.set(s.state, existing);
      }
    }
    
    return Array.from(stateMap.values()).map(s => ({
      ...s,
      netProfit: s.profit - s.loss,
      deliveryRate: (s.delivered + s.rto) > 0 ? Math.round((s.delivered / (s.delivered + s.rto)) * 100) : 0,
    }));
  })();
  
  const sortedStates = sortData(aggregatedStates, stateSort, false);

  const SortButton = ({ field, current, sortType }: { field: SortField; current: { field: SortField; direction: SortDirection }; sortType: 'product' | 'delivery' | 'state' }) => (
    <Button 
      variant="ghost" 
      size="sm" 
      className="h-5 w-5 p-0 hover:bg-slate-200 dark:hover:bg-slate-700"
      onClick={() => handleSort(field, sortType)}
      data-testid={`sort-${field}-${sortType}`}
    >
      {current.field === field ? (
        current.direction === 'desc' ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />
      ) : (
        <ArrowUpDown className="h-3 w-3 text-slate-400" />
      )}
    </Button>
  );

  if (storeLoading || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  const totalProductProfit = filteredProducts.reduce((acc: number, p: any) => acc + (p.netProfit || 0), 0);
  const totalStateProfit = sortedStates.reduce((acc: number, s: any) => acc + (s.netProfit || 0), 0);
  const lossProducts = filteredProducts.filter((p: any) => p.netProfit < 0);
  const lossStates = sortedStates.filter((s: any) => s.netProfit < 0);

  return (
    <div className="space-y-3 sm:space-y-4 p-2 sm:p-4 md:p-6" data-testid="analytics-page">
      <div className="space-y-2 sm:space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
          <div>
            <h1 className="text-lg sm:text-xl md:text-2xl font-bold">Product Performance</h1>
            <p className="text-[10px] sm:text-xs text-muted-foreground">COGS management, delivery analytics, and state-wise profitability</p>
          </div>
        </div>
        
        {/* Fallback COGS Configuration */}
        <div className="flex flex-wrap items-center gap-2 bg-muted/50 rounded-lg px-3 py-2 w-fit">
          <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Fallback COGS:</span>
          <Select 
            value={fallbackCogsType} 
            onValueChange={(v) => {
              setFallbackCogsType(v);
              saveFallbackCogs(fallbackCogs, v);
            }}
          >
            <SelectTrigger className="w-20 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="percentage">%</SelectItem>
              <SelectItem value="fixed">₹</SelectItem>
            </SelectContent>
          </Select>
          <Input
            type="number"
            value={fallbackCogs}
            onChange={(e) => setFallbackCogs(e.target.value)}
            onBlur={() => saveFallbackCogs(fallbackCogs, fallbackCogsType)}
            className="w-16 h-7 text-xs text-center"
            placeholder={fallbackCogsType === "percentage" ? "30" : "100"}
          />
          {cogsSaving && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <Card className="bg-gradient-to-br from-indigo-500 to-indigo-600 text-white border-0">
          <CardContent className="p-2 sm:p-3">
            <div className="flex items-center gap-2">
              <Package className="h-3.5 w-3.5 sm:h-4 sm:w-4 opacity-80" />
              <span className="text-[10px] sm:text-xs opacity-90">Total Products</span>
            </div>
            <p className="text-base sm:text-lg font-bold mt-1" data-testid="total-products">{filteredProducts.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white border-0">
          <CardContent className="p-2 sm:p-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 opacity-80" />
              <span className="text-[10px] sm:text-xs opacity-90">Total States</span>
            </div>
            <p className="text-base sm:text-lg font-bold mt-1" data-testid="total-states">{sortedStates.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-rose-500 to-rose-600 text-white border-0">
          <CardContent className="p-2 sm:p-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 sm:h-4 sm:w-4 opacity-80" />
              <span className="text-[10px] sm:text-xs opacity-90">Loss-Making Products</span>
            </div>
            <p className="text-base sm:text-lg font-bold mt-1" data-testid="loss-products">{lossProducts.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-amber-500 to-amber-600 text-white border-0">
          <CardContent className="p-2 sm:p-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 sm:h-4 sm:w-4 opacity-80" />
              <span className="text-[10px] sm:text-xs opacity-90">Loss-Making States</span>
            </div>
            <p className="text-base sm:text-lg font-bold mt-1" data-testid="loss-states">{lossStates.length}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3 h-9">
          <TabsTrigger value="deliveryRates" className="text-xs" data-testid="tab-delivery-rates">
            <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
            Delivery Rates
          </TabsTrigger>
          <TabsTrigger value="products" className="text-xs" data-testid="tab-products">
            <Package className="h-3.5 w-3.5 mr-1.5" />
            Products
          </TabsTrigger>
          <TabsTrigger value="states" className="text-xs" data-testid="tab-states">
            <MapPin className="h-3.5 w-3.5 mr-1.5" />
            States
          </TabsTrigger>
        </TabsList>

        {/* Delivery Rates Tab - Product with State Breakdown */}
        <TabsContent value="deliveryRates" className="mt-2 sm:mt-3">
          <Card className="border-0 shadow-md">
            <CardHeader className="pb-2 pt-2 sm:pt-3 px-2 sm:px-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <CardTitle className="text-xs sm:text-sm">Product Delivery Rates by State</CardTitle>
                <Select value={dateRange} onValueChange={(v) => setDateRange(v as DateRange)}>
                  <SelectTrigger className="w-[100px] sm:w-[130px] h-8 text-xs">
                    <Calendar className="h-3 w-3 mr-1" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="7days">Last 7 Days</SelectItem>
                    <SelectItem value="30days">Last 30 Days</SelectItem>
                    <SelectItem value="thisMonth">This Month</SelectItem>
                    <SelectItem value="lastMonth">Last Month</SelectItem>
                    <SelectItem value="all">All Time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1 hidden sm:block">Click on a product to see state-wise delivery breakdown</p>
            </CardHeader>
            <CardContent className="px-1 sm:px-2 pb-2 sm:pb-3">
              {deliveryLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
                </div>
              ) : deliveryData?.products?.length > 0 ? (
                <div className="overflow-x-auto">
                  <div className="min-w-[700px]">
                  {/* Table Header - Same as Products Tab */}
                  <div className="grid grid-cols-16 gap-1 px-2 py-2 sm:py-2.5 bg-slate-100 dark:bg-slate-800 rounded text-[10px] sm:text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                    <div className="col-span-3 flex items-center gap-1 h-8">
                      Product
                      <SortButton field="name" current={deliverySort} sortType="delivery" />
                    </div>
                    <div className="col-span-2 text-center flex items-center justify-center h-8">COGS</div>
                    <div className="col-span-1 text-center flex items-center justify-center h-8">Total</div>
                    <div className="col-span-2 text-center flex items-center justify-center h-8">
                      Delivered
                      <SortButton field="delivered" current={deliverySort} sortType="delivery" />
                    </div>
                    <div className="col-span-2 text-center flex items-center justify-center h-8">
                      RTO
                      <SortButton field="rto" current={deliverySort} sortType="delivery" />
                    </div>
                    <div className="col-span-2 text-center flex items-center justify-center h-8 text-amber-600 dark:text-amber-400">
                      NDR
                      <SortButton field="deliveryRate" current={deliverySort} sortType="delivery" />
                    </div>
                    <div className="col-span-2 text-center flex items-center justify-center h-8">
                      Del %
                      <SortButton field="deliveryRate" current={deliverySort} sortType="delivery" />
                    </div>
                    <div className="col-span-2 text-right flex items-center justify-end h-8 pr-2">
                      Net Profit
                      <SortButton field="netProfit" current={deliverySort} sortType="delivery" />
                    </div>
                  </div>

                  <ScrollArea className="h-[400px]">
                    <div className="space-y-1">
                      {sortData(deliveryData.products, deliverySort, false).map((product: any, idx: number) => {
                        const productTotal = (product.delivered || 0) + (product.rto || 0) + (product.ndr || 0);
                        const productNetProfit = (product.profit || 0) - (product.loss || 0);
                        return (
                          <Collapsible
                            key={product.productId}
                            open={expandedProducts.has(product.productId)}
                            onOpenChange={() => toggleProductExpand(product.productId)}
                          >
                            <CollapsibleTrigger className="w-full">
                              <div className={cn(
                                "grid grid-cols-16 gap-1 px-2 py-2.5 rounded transition-colors cursor-pointer",
                                productNetProfit < 0 
                                  ? "bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900"
                                  : "hover:bg-slate-50 dark:hover:bg-slate-800/50",
                                expandedProducts.has(product.productId) && "bg-slate-100 dark:bg-slate-800"
                              )}
                              data-testid={`delivery-row-${idx}`}
                            >
                                <div className="col-span-3 flex items-center gap-2">
                                  <ChevronRight className={cn(
                                    "h-4 w-4 text-slate-400 transition-transform flex-shrink-0",
                                    expandedProducts.has(product.productId) && "rotate-90"
                                  )} />
                                  <div className="h-10 w-10 rounded bg-slate-100 dark:bg-slate-700 flex-shrink-0 overflow-hidden">
                                    {product.imageUrl ? (
                                      <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                      <div className="h-full w-full flex items-center justify-center">
                                        <Package className="h-4 w-4 text-slate-400" />
                                      </div>
                                    )}
                                  </div>
                                  <p className="text-sm font-medium truncate" title={product.productTitle}>
                                    {product.productTitle?.length > 18 ? product.productTitle.slice(0, 18) + '...' : product.productTitle}
                                  </p>
                                </div>
                                <div className="col-span-2 flex items-center justify-center">
                                  <Input 
                                    className="w-24 h-8 text-sm px-2 text-right" 
                                    placeholder="₹0" 
                                    type="number"
                                    value={editingCogs[product.productId] ?? (product.cogs || '')} 
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setEditingCogs({ ...editingCogs, [product.productId]: e.target.value });
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && product.dbProductId) {
                                        e.stopPropagation();
                                        const cogsValue = editingCogs[product.productId] ?? product.cogs;
                                        if (cogsValue && cogsValue !== product.cogs) {
                                          updateCogsMutation.mutate({ id: product.dbProductId, cogs: cogsValue });
                                        }
                                      }
                                    }}
                                    onBlur={() => {
                                      const cogsValue = editingCogs[product.productId];
                                      if (product.dbProductId && cogsValue && cogsValue !== product.cogs) {
                                        updateCogsMutation.mutate({ id: product.dbProductId, cogs: cogsValue });
                                      }
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    data-testid={`input-cogs-delivery-${product.productId}`}
                                  />
                                </div>
                                <div className="col-span-1 flex items-center justify-center">
                                  <span className="text-sm font-bold text-indigo-600">{productTotal}</span>
                                </div>
                                <div className="col-span-2 flex items-center justify-center">
                                  <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                                    {product.delivered || 0}
                                  </span>
                                </div>
                                <div className="col-span-2 flex items-center justify-center">
                                  <span className="text-sm font-semibold text-rose-500">
                                    {product.rto || 0}
                                  </span>
                                </div>
                                <div className="col-span-2 flex items-center justify-center">
                                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                                    {product.ndr || 0}
                                  </span>
                                </div>
                                <div className="col-span-2 flex items-center justify-center">
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                      <div 
                                        className={cn(
                                          "h-full rounded-full",
                                          product.deliveryRate >= 70 ? "bg-emerald-500" : product.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                                        )}
                                        style={{ width: `${Math.min(product.deliveryRate || 0, 100)}%` }}
                                      />
                                    </div>
                                    <span className="text-sm font-medium">{product.deliveryRate?.toFixed(0) || 0}%</span>
                                  </div>
                                </div>
                                <div className="col-span-2 flex items-center justify-end">
                                  <div className="flex items-center gap-1">
                                    {productNetProfit >= 0 ? (
                                      <TrendingUp className="h-4 w-4 text-emerald-500" />
                                    ) : (
                                      <TrendingDown className="h-4 w-4 text-rose-500" />
                                    )}
                                    <span className={cn(
                                      "text-sm font-bold",
                                      productNetProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                                    )}>
                                      {formatIndianNumber(productNetProfit)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="ml-6 mr-2 mt-1 mb-2 bg-slate-50 dark:bg-slate-800/30 rounded-lg p-2">
                                <div className="grid grid-cols-16 gap-1 px-2 py-2.5 h-8 text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-200 dark:bg-slate-700/50 border-b border-slate-300 dark:border-slate-600 mb-1 rounded">
                                  <div className="col-span-3 flex items-center gap-1 h-full">
                                    State
                                    <SortButton field="name" current={stateSort} sortType="state" />
                                  </div>
                                  <div className="col-span-2 text-center flex items-center justify-center h-full">COGS</div>
                                  <div className="col-span-1 text-center flex items-center justify-center h-full">Total</div>
                                  <div className="col-span-2 text-center flex items-center justify-center h-full">
                                    Delivered
                                    <SortButton field="delivered" current={stateSort} sortType="state" />
                                  </div>
                                  <div className="col-span-2 text-center flex items-center justify-center h-full">
                                    RTO
                                    <SortButton field="rto" current={stateSort} sortType="state" />
                                  </div>
                                  <div className="col-span-2 text-center flex items-center justify-center h-full text-amber-600 dark:text-amber-400">
                                    NDR
                                  </div>
                                  <div className="col-span-2 text-center flex items-center justify-center h-full">
                                    Del %
                                    <SortButton field="deliveryRate" current={stateSort} sortType="state" />
                                  </div>
                                  <div className="col-span-2 text-right flex items-center justify-end h-full pr-2">
                                    Net Profit
                                    <SortButton field="netProfit" current={stateSort} sortType="state" />
                                  </div>
                                </div>
                                {product.states?.length > 0 ? (
                                  <div className="space-y-0.5 max-h-[200px] overflow-y-auto">
                                    {sortData(product.states, stateSort, false).map((state: any, stateIdx: number) => {
                                      const stateTotal = (state.delivered || 0) + (state.rto || 0) + (state.ndr || 0);
                                      const stateNetProfit = (state.profit || 0) - (state.loss || 0);
                                      return (
                                        <div key={stateIdx} className="grid grid-cols-16 gap-1 px-2 py-2.5 rounded transition-colors hover:bg-white dark:hover:bg-slate-800" data-testid={`state-row-${stateIdx}`}>
                                          <div className="col-span-3 flex items-center gap-2">
                                            <MapPin className="h-5 w-5 text-slate-400 flex-shrink-0" />
                                            <span className="text-sm font-medium truncate">{state.state}</span>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-center">
                                            <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{state.cogs || '—'}</span>
                                          </div>
                                          <div className="col-span-1 flex items-center justify-center">
                                            <span className="text-sm font-bold text-indigo-600">{stateTotal}</span>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-center">
                                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">{state.delivered || 0}</span>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-center">
                                            <span className="text-sm font-semibold text-rose-500">{state.rto || 0}</span>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-center">
                                            <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">{state.ndr || 0}</span>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-center">
                                            <div className="flex items-center gap-1.5">
                                              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                                <div 
                                                  className={cn(
                                                    "h-full rounded-full",
                                                    state.deliveryRate >= 70 ? "bg-emerald-500" : state.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                                                  )}
                                                  style={{ width: `${Math.min(state.deliveryRate || 0, 100)}%` }}
                                                />
                                              </div>
                                              <span className="text-sm font-medium">{state.deliveryRate?.toFixed(0) || 0}%</span>
                                            </div>
                                          </div>
                                          <div className="col-span-2 flex items-center justify-end">
                                            <div className="flex items-center gap-1">
                                              {stateNetProfit >= 0 ? (
                                                <TrendingUp className="h-4 w-4 text-emerald-500" />
                                              ) : (
                                                <TrendingDown className="h-4 w-4 text-rose-500" />
                                              )}
                                              <span className={cn(
                                                "text-sm font-bold",
                                                stateNetProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                                              )}>
                                                {formatIndianNumber(stateNetProfit)}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="text-[10px] text-muted-foreground text-center py-2">No state data available</p>
                                )}
                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        );
                      })}
                    </div>
                  </ScrollArea>
                  </div>
                </div>
              ) : (
                <div className="text-center py-12">
                  <BarChart3 className="h-12 w-12 text-slate-300 mx-auto mb-4" />
                  <p className="text-sm font-medium text-muted-foreground">No delivery data available</p>
                  <p className="text-xs text-muted-foreground mt-2">
                    Import orders with delivery status (Delivered/RTO) and state information to see product-wise delivery rates.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Products Tab */}
        <TabsContent value="products" className="mt-2 sm:mt-3">
          <Card className="border-0 shadow-md">
            <CardHeader className="pb-2 sm:pb-3 pt-2 sm:pt-3 px-2 sm:px-4">
              <CardTitle className="text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:mb-3 text-slate-700 dark:text-slate-300 font-semibold">
                <span>Product-wise Profitability</span>
                <span className={cn(
                  "text-xs font-semibold",
                  totalProductProfit >= 0 ? "text-emerald-600" : "text-rose-500"
                )}>
                  Net: {formatIndianNumber(totalProductProfit)}
                </span>
              </CardTitle>
              
              {/* Search and Date Filter */}
              <div className="flex flex-col sm:flex-row gap-2 mt-2 sm:mt-0">
                <Input
                  placeholder="Search products..."
                  value={productSearchQuery}
                  onChange={(e) => setProductSearchQuery(e.target.value)}
                  className="h-8 text-xs"
                  data-testid="input-product-search"
                />
                <Select value={productDateRange} onValueChange={(val) => setProductDateRange(val as DateRange)}>
                  <SelectTrigger className="h-8 w-full sm:w-[100px] md:w-[130px] text-xs" data-testid="select-product-date-range">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today" className="text-xs">Today</SelectItem>
                    <SelectItem value="yesterday" className="text-xs">Yesterday</SelectItem>
                    <SelectItem value="7days" className="text-xs">Last 7 days</SelectItem>
                    <SelectItem value="30days" className="text-xs">Last 30 days</SelectItem>
                    <SelectItem value="thisMonth" className="text-xs">This Month</SelectItem>
                    <SelectItem value="lastMonth" className="text-xs">Last Month</SelectItem>
                    <SelectItem value="all" className="text-xs">All Time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="px-1 sm:px-2 pb-2 sm:pb-3">
              <div className="overflow-x-auto">
                <div className="min-w-[700px]">
              {/* Table Header */}
              <div className="grid grid-cols-16 gap-1 px-2 py-2 sm:py-2.5 bg-slate-100 dark:bg-slate-800 rounded text-[10px] sm:text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 h-8">
                <div className="col-span-3 flex items-center gap-1 h-full">
                  Product
                  <SortButton field="name" current={productSort} sortType="product" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center h-full">
                  COGS
                </div>
                <div className="col-span-1 text-center flex items-center justify-center h-full">
                  Total
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  Delivered
                  <SortButton field="delivered" current={productSort} sortType="product" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  RTO
                  <SortButton field="rto" current={productSort} sortType="product" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center h-full text-amber-600 dark:text-amber-400">
                  NDR
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  Del %
                  <SortButton field="deliveryRate" current={productSort} sortType="product" />
                </div>
                <div className="col-span-2 text-right flex items-center justify-end gap-0.5 h-full pr-2">
                  Net Profit
                  <SortButton field="netProfit" current={productSort} sortType="product" />
                </div>
              </div>

              <ScrollArea className="h-[400px]">
                <div className="space-y-1">
                  {filteredProducts.map((product: any, idx: number) => (
                    <div 
                      key={product.productId || idx} 
                      className={cn(
                        "grid grid-cols-16 gap-1 px-2 py-2.5 rounded transition-colors",
                        product.netProfit < 0 
                          ? "bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      )}
                      data-testid={`product-row-${idx}`}
                    >
                      <div className="col-span-3 flex items-center gap-2">
                        <div className="h-10 w-10 rounded bg-slate-100 dark:bg-slate-700 flex-shrink-0 overflow-hidden">
                          {product.image ? (
                            <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <Package className="h-4 w-4 text-slate-400" />
                            </div>
                          )}
                        </div>
                        <p className="text-sm font-medium truncate" title={product.name}>
                          {product.name?.length > 18 ? product.name.slice(0, 18) + '...' : product.name}
                        </p>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <Input 
                          className="w-24 h-8 text-sm px-2 text-right" 
                          placeholder="₹0" 
                          type="number"
                          value={editingCogs[product.productId] ?? (product.cogs || '')} 
                          onChange={(e) => setEditingCogs({ ...editingCogs, [product.productId]: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && product.id) {
                              e.stopPropagation();
                              const cogsValue = editingCogs[product.productId] ?? product.cogs;
                              if (cogsValue && cogsValue !== String(product.cogs)) {
                                updateCogsMutation.mutate({ id: product.id, cogs: cogsValue });
                              }
                            }
                          }}
                          onBlur={() => {
                            const cogsValue = editingCogs[product.productId];
                            if (product.id && cogsValue && cogsValue !== String(product.cogs)) {
                              updateCogsMutation.mutate({ id: product.id, cogs: cogsValue });
                            }
                          }}
                          data-testid={`input-cogs-product-${product.productId}`}
                        />
                      </div>
                      <div className="col-span-1 flex items-center justify-center">
                        <span className="text-sm font-bold text-indigo-600">
                          {(product.delivered || 0) + (product.rto || 0) + (product.ndr || 0)}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                          {product.delivered}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-sm font-semibold text-rose-500">
                          {product.rto}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                          {product.ndr || 0}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <div className="flex items-center gap-1.5">
                          <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div 
                              className={cn(
                                "h-full rounded-full",
                                product.deliveryRate >= 70 ? "bg-emerald-500" : product.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                              )}
                              style={{ width: `${Math.min(product.deliveryRate || 0, 100)}%` }}
                            />
                          </div>
                          <span className="text-sm font-medium">{product.deliveryRate?.toFixed(0)}%</span>
                        </div>
                      </div>
                      <div className="col-span-2 flex items-center justify-end">
                        <div className="flex items-center gap-1">
                          {product.netProfit >= 0 ? (
                            <TrendingUp className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <TrendingDown className="h-4 w-4 text-rose-500" />
                          )}
                          <span className={cn(
                            "text-sm font-bold",
                            product.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                          )}>
                            {formatIndianNumber(product.netProfit)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>

              </div>
              </div>
              {filteredProducts.length === 0 && (
                <div className="text-center py-12">
                  <Package className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">{productSearchQuery || productDateRange !== 'all' ? 'No matching products found' : 'No product data available'}</p>
                  <p className="text-xs text-muted-foreground mt-1">Sync orders from Shopify to see analytics</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* States Tab */}
        <TabsContent value="states" className="mt-2 sm:mt-3">
          <Card className="border-0 shadow-md">
            <CardHeader className="pb-2 pt-2 sm:pt-3 px-2 sm:px-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <CardTitle className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-semibold">State-wise Profitability</CardTitle>
                <div className="flex items-center gap-2">
                  <span className={cn(
                    "text-xs font-semibold",
                    totalStateProfit >= 0 ? "text-emerald-600" : "text-rose-500"
                  )}>
                    Net: {formatIndianNumber(totalStateProfit)}
                  </span>
                  <Select value={stateDateRange} onValueChange={(v) => setStateDateRange(v as DateRange)}>
                    <SelectTrigger className="w-[100px] sm:w-[130px] h-8 text-xs">
                      <Calendar className="h-3 w-3 mr-1" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="today">Today</SelectItem>
                      <SelectItem value="yesterday">Yesterday</SelectItem>
                      <SelectItem value="7days">Last 7 Days</SelectItem>
                      <SelectItem value="30days">Last 30 Days</SelectItem>
                      <SelectItem value="thisMonth">This Month</SelectItem>
                      <SelectItem value="lastMonth">Last Month</SelectItem>
                      <SelectItem value="all">All Time</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-1 sm:px-2 pb-2 sm:pb-3">
              <div className="overflow-x-auto">
                <div className="min-w-[700px]">
              {/* Table Header */}
              <div className="grid grid-cols-16 gap-1 px-2 py-2 sm:py-2.5 bg-slate-100 dark:bg-slate-800 rounded text-[10px] sm:text-xs font-bold text-slate-600 dark:text-slate-400 mb-1 h-8">
                <div className="col-span-3 flex items-center gap-1 h-full">
                  State
                  <SortButton field="name" current={stateSort} sortType="state" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center h-full">Total</div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  Delivered
                  <SortButton field="delivered" current={stateSort} sortType="state" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  RTO
                  <SortButton field="rto" current={stateSort} sortType="state" />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center h-full text-amber-600 dark:text-amber-400">NDR</div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5 h-full">
                  Del %
                  <SortButton field="deliveryRate" current={stateSort} sortType="state" />
                </div>
                <div className="col-span-2 text-right flex items-center justify-end gap-0.5 h-full pr-2">
                  Net Profit
                  <SortButton field="netProfit" current={stateSort} sortType="state" />
                </div>
              </div>

              <ScrollArea className="h-[400px]">
                <div className="space-y-1">
                  {sortedStates.map((state: any, idx: number) => {
                    const stateTotal = (state.delivered || 0) + (state.rto || 0) + (state.ndr || 0);
                    return (
                    <Collapsible
                      key={state.state || idx}
                      open={expandedStates.has(state.state)}
                      onOpenChange={() => toggleStateExpand(state.state)}
                    >
                      <CollapsibleTrigger className="w-full">
                        <div 
                          className={cn(
                            "grid grid-cols-16 gap-1 px-2 py-2.5 rounded transition-colors cursor-pointer",
                            state.netProfit < 0 
                              ? "bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/50",
                            expandedStates.has(state.state) && "bg-slate-100 dark:bg-slate-800"
                          )}
                          data-testid={`state-row-${idx}`}
                        >
                          <div className="col-span-3 flex items-center gap-2">
                            <ChevronRight className={cn(
                              "h-4 w-4 text-slate-400 transition-transform flex-shrink-0",
                              expandedStates.has(state.state) && "rotate-90"
                            )} />
                            <MapPin className="h-4 w-4 text-slate-400 flex-shrink-0" />
                            <p className="text-sm font-medium truncate" title={state.state}>
                              {state.state}
                            </p>
                          </div>
                          <div className="col-span-2 flex items-center justify-center">
                            <span className="text-sm font-bold text-indigo-600">{stateTotal}</span>
                          </div>
                          <div className="col-span-2 flex items-center justify-center">
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                              {state.delivered || 0}
                            </span>
                          </div>
                          <div className="col-span-2 flex items-center justify-center">
                            <span className="text-sm font-semibold text-rose-500">
                              {state.rto || 0}
                            </span>
                          </div>
                          <div className="col-span-2 flex items-center justify-center">
                            <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                              {state.ndr || 0}
                            </span>
                          </div>
                          <div className="col-span-2 flex items-center justify-center">
                            <div className="flex items-center gap-1.5">
                              <div className="w-10 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                <div 
                                  className={cn(
                                    "h-full rounded-full",
                                    state.deliveryRate >= 70 ? "bg-emerald-500" : state.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                                  )}
                                  style={{ width: `${Math.min(state.deliveryRate || 0, 100)}%` }}
                                />
                              </div>
                              <span className="text-sm font-medium">{state.deliveryRate?.toFixed(0) || 0}%</span>
                            </div>
                          </div>
                          <div className="col-span-2 flex items-center justify-end">
                            <div className="flex items-center gap-1">
                              {state.netProfit >= 0 ? (
                                <TrendingUp className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <TrendingDown className="h-4 w-4 text-rose-500" />
                              )}
                              <span className={cn(
                                "text-sm font-bold",
                                state.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                              )}>
                                {formatIndianNumber(state.netProfit)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="ml-6 mr-2 mt-1 mb-2 bg-slate-50 dark:bg-slate-800/30 rounded-lg p-2">
                          <div className="grid grid-cols-16 gap-1 px-2 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-200 dark:bg-slate-700/50 border-b border-slate-300 dark:border-slate-600 mb-1 rounded">
                            <div className="col-span-4 flex items-center h-full">Product</div>
                            <div className="col-span-2 text-center flex items-center justify-center h-full">Total</div>
                            <div className="col-span-2 text-center flex items-center justify-center h-full">Delivered</div>
                            <div className="col-span-2 text-center flex items-center justify-center h-full">RTO</div>
                            <div className="col-span-2 text-center flex items-center justify-center h-full text-amber-600 dark:text-amber-400">NDR</div>
                            <div className="col-span-2 text-center flex items-center justify-center h-full">Del %</div>
                            <div className="col-span-2 text-right flex items-center justify-end h-full pr-2">Net Profit</div>
                          </div>
                          {state.products?.length > 0 ? (
                            <div className="space-y-0.5 max-h-[200px] overflow-y-auto">
                              {state.products.map((product: any, pIdx: number) => {
                                const productTotal = (product.delivered || 0) + (product.rto || 0) + (product.ndr || 0);
                                return (
                                  <div 
                                    key={`${state.state}-${product.productId}-${pIdx}`}
                                    className={cn(
                                      "grid grid-cols-16 gap-1 px-2 py-1.5 rounded text-xs",
                                      product.netProfit < 0 
                                        ? "bg-rose-50/50 dark:bg-rose-950/10" 
                                        : "hover:bg-slate-100 dark:hover:bg-slate-700/30"
                                    )}
                                  >
                                    <div className="col-span-4 flex items-center gap-2">
                                      <div className="h-7 w-7 rounded bg-slate-100 dark:bg-slate-700 flex-shrink-0 overflow-hidden">
                                        {product.imageUrl ? (
                                          <img src={product.imageUrl} alt="" className="h-full w-full object-cover" />
                                        ) : (
                                          <div className="h-full w-full flex items-center justify-center">
                                            <Package className="h-3 w-3 text-slate-400" />
                                          </div>
                                        )}
                                      </div>
                                      <span className="truncate" title={product.productTitle}>
                                        {product.productTitle?.length > 20 ? product.productTitle.slice(0, 20) + '...' : product.productTitle}
                                      </span>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-center">
                                      <span className="font-bold text-indigo-600">{productTotal}</span>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-center">
                                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{product.delivered || 0}</span>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-center">
                                      <span className="font-semibold text-rose-500">{product.rto || 0}</span>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-center">
                                      <span className="font-semibold text-amber-600 dark:text-amber-400">{product.ndr || 0}</span>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-center">
                                      <div className="flex items-center gap-1">
                                        <div className="w-8 h-1 bg-slate-200 dark:bg-slate-600 rounded-full overflow-hidden">
                                          <div 
                                            className={cn(
                                              "h-full rounded-full",
                                              product.deliveryRate >= 70 ? "bg-emerald-500" : product.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                                            )}
                                            style={{ width: `${Math.min(product.deliveryRate || 0, 100)}%` }}
                                          />
                                        </div>
                                        <span className="font-medium">{product.deliveryRate || 0}%</span>
                                      </div>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-end">
                                      <span className={cn(
                                        "font-bold",
                                        product.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                                      )}>
                                        {formatIndianNumber(product.netProfit)}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="text-center py-3 text-xs text-muted-foreground">
                              No product data for this state
                            </div>
                          )}
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                    );
                  })}
                </div>
              </ScrollArea>
                </div>
              </div>

              {sortedStates.length === 0 && (
                <div className="text-center py-12">
                  <MapPin className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">No state data available</p>
                  <p className="text-xs text-muted-foreground mt-1">Import delivery status via CSV with state info</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>
    </div>
  );
}
