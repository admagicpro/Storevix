import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { updateProductCogs } from "@/lib/api";
import { 
  MapPin, 
  Package,
  TrendingUp, 
  TrendingDown,
  ArrowUpDown,
  Loader2,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Calendar,
  BarChart3,
  PackageSearch,
  AlertCircle,
  CheckCircle,
  Check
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

type SortField = 'name' | 'delivered' | 'rto' | 'deliveryRate' | 'netProfit' | 'dailyRate' | 'daysLeft';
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

interface StateBreakdown {
  state: string;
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
  products?: ProductBreakdown[];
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
  states?: StateBreakdown[];
}

interface InventoryProduct {
  id: number;
  productId: string;
  name: string;
  image: string;
  cogs: string | null;
  price: string;
  ordersLast30Days: number;
  dailyRate: number;
  currentStock: number;
  daysOfStock: number;
  reorderPoint: number;
  status: 'critical' | 'low' | 'ok' | 'overstocked';
}

interface CogsEditState {
  value: string;
  isSaving: boolean;
  showSuccess: boolean;
}

export default function Intelligence() {
  const [activeTab, setActiveTab] = useState("statePerformance");
  const { storeId, loading: storeLoading } = useStoreId();
  const queryClient = useQueryClient();
  
  const [stateSort, setStateSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [productSort, setProductSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [inventorySort, setInventorySort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'dailyRate', direction: 'desc' });
  
  const [stateDateRange, setStateDateRange] = useState<DateRange>('30days');
  const [productDateRange, setProductDateRange] = useState<DateRange>('30days');
  const [inventoryDateRange, setInventoryDateRange] = useState<DateRange>('30days');
  
  const [expandedStates, setExpandedStates] = useState<Set<string>>(new Set());
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  const [productSearchQuery, setProductSearchQuery] = useState('');
  
  const [editingCogs, setEditingCogs] = useState<Record<string, CogsEditState>>({});
  
  const { startDate: stateStartDate, endDate: stateEndDate } = getDateRange(stateDateRange);
  const { startDate: productStartDate, endDate: productEndDate } = getDateRange(productDateRange);
  const { startDate: inventoryStartDate, endDate: inventoryEndDate } = getDateRange(inventoryDateRange);

  const { data: stateData, isLoading: stateLoading } = useQuery({
    queryKey: ["/api/analytics/state-performance", storeId, stateStartDate, stateEndDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (stateStartDate) params.append('startDate', stateStartDate);
      if (stateEndDate) params.append('endDate', stateEndDate);
      const res = await fetch(`/api/analytics/state-performance?${params}`);
      if (!res.ok) throw new Error("Failed to fetch state performance");
      return res.json() as Promise<StateData[]>;
    },
    enabled: !!storeId && activeTab === "statePerformance",
  });

  const { data: productData, isLoading: productLoading } = useQuery({
    queryKey: ["/api/analytics/product-performance", storeId, productStartDate, productEndDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (productStartDate) params.append('startDate', productStartDate);
      if (productEndDate) params.append('endDate', productEndDate);
      const res = await fetch(`/api/analytics/product-performance?${params}`);
      if (!res.ok) throw new Error("Failed to fetch product performance");
      return res.json() as Promise<ProductData[]>;
    },
    enabled: !!storeId && activeTab === "productPerformance",
  });

  const { data: inventoryData, isLoading: inventoryLoading } = useQuery({
    queryKey: ["/api/analytics/inventory-planner", storeId, inventoryStartDate, inventoryEndDate],
    queryFn: async () => {
      if (!storeId) return [];
      const params = new URLSearchParams({ storeId: storeId.toString() });
      if (inventoryStartDate) params.append('startDate', inventoryStartDate);
      if (inventoryEndDate) params.append('endDate', inventoryEndDate);
      const res = await fetch(`/api/analytics/inventory-planner?${params}`);
      if (!res.ok) throw new Error("Failed to fetch inventory data");
      return res.json() as Promise<InventoryProduct[]>;
    },
    enabled: !!storeId && activeTab === "inventoryPlanner",
  });

  const updateCogsMutation = useMutation({
    mutationFn: ({ id, cogs, productId }: { id: number; cogs: string; productId: string }) => {
      const numVal = parseFloat(cogs);
      if (isNaN(numVal) || numVal < 0) {
        throw new Error("Invalid COGS value");
      }
      return updateProductCogs(id, cogs);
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
        ["/api/analytics/inventory-planner", storeId, inventoryStartDate, inventoryEndDate],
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
    },
    onError: (error: Error, { productId }) => {
      setEditingCogs(prev => ({
        ...prev,
        [productId]: { ...prev[productId], isSaving: false }
      }));
      toast.error(error.message || "Failed to update COGS");
    }
  });

  const handleSort = (field: SortField, currentSort: { field: SortField; direction: SortDirection }, setSort: (sort: { field: SortField; direction: SortDirection }) => void) => {
    if (currentSort.field === field) {
      setSort({ field, direction: currentSort.direction === 'asc' ? 'desc' : 'asc' });
    } else {
      setSort({ field, direction: 'desc' });
    }
  };

  const sortData = <T extends Record<string, any>>(data: T[], sort: { field: SortField; direction: SortDirection }): T[] => {
    return [...data].sort((a, b) => {
      const aVal = a[sort.field];
      const bVal = b[sort.field];
      const modifier = sort.direction === 'asc' ? 1 : -1;
      if (typeof aVal === 'string') return aVal.localeCompare(bVal) * modifier;
      return ((aVal || 0) - (bVal || 0)) * modifier;
    });
  };

  const getStatusBadge = (status: InventoryProduct['status']) => {
    switch (status) {
      case 'critical':
        return <Badge variant="destructive" className="text-xs">Critical</Badge>;
      case 'low':
        return <Badge variant="secondary" className="bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 text-xs">Low Stock</Badge>;
      case 'ok':
        return <Badge variant="secondary" className="bg-green-500/20 text-green-600 dark:text-green-400 text-xs">OK</Badge>;
      case 'overstocked':
        return <Badge variant="secondary" className="bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs">Overstocked</Badge>;
    }
  };

  const SortButton = ({ field, label, currentSort, onSort }: { field: SortField; label: string; currentSort: { field: SortField; direction: SortDirection }; onSort: (field: SortField) => void }) => (
    <Button
      variant="ghost"
      size="sm"
      className="h-8 px-2 text-xs font-medium"
      onClick={() => onSort(field)}
    >
      {label}
      {currentSort.field === field && (
        currentSort.direction === 'asc' ? <ChevronUp className="ml-1 h-3 w-3" /> : <ChevronDown className="ml-1 h-3 w-3" />
      )}
      {currentSort.field !== field && <ArrowUpDown className="ml-1 h-3 w-3 opacity-50" />}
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
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold font-display" data-testid="page-title">Intelligent Insights</h1>
          <p className="text-muted-foreground text-sm">Data-driven insights for smarter decisions</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="statePerformance" className="flex items-center gap-2" data-testid="tab-state-performance">
            <MapPin className="h-4 w-4" />
            <span className="hidden sm:inline">State Performance</span>
            <span className="sm:hidden">States</span>
          </TabsTrigger>
          <TabsTrigger value="productPerformance" className="flex items-center gap-2" data-testid="tab-product-performance">
            <Package className="h-4 w-4" />
            <span className="hidden sm:inline">Product Performance</span>
            <span className="sm:hidden">Products</span>
          </TabsTrigger>
          <TabsTrigger value="inventoryPlanner" className="flex items-center gap-2" data-testid="tab-inventory-planner">
            <PackageSearch className="h-4 w-4" />
            <span className="hidden sm:inline">Inventory Planner</span>
            <span className="sm:hidden">Inventory</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="statePerformance" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-primary" />
                  State-wise Performance
                </CardTitle>
                <Select value={stateDateRange} onValueChange={(v) => setStateDateRange(v as DateRange)}>
                  <SelectTrigger className="w-[140px]" data-testid="select-state-date-range">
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
              {stateLoading ? (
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
                  <div className="min-w-[650px]">
                    <div className="flex items-center gap-1 px-2 py-2 bg-muted/50 rounded-lg text-[10px] sm:text-xs font-medium text-muted-foreground">
                      <span className="w-5"></span>
                      <SortButton field="name" label="State" currentSort={stateSort} onSort={(f) => handleSort(f, stateSort, setStateSort)} />
                      <div className="flex-1" />
                      <span className="w-11 text-center">Orders</span>
                      <span className="w-11 text-center text-green-600">Del</span>
                      <span className="w-11 text-center text-red-600">RTO</span>
                      <span className="w-11 text-center text-blue-600">Transit</span>
                      <span className="w-11 text-center text-orange-600">NDR</span>
                      <span className="w-14 text-center">Del %</span>
                      <span className="w-16 text-center">Profit</span>
                    </div>
                    <ScrollArea className="h-[500px]">
                      <div className="space-y-1">
                        {sortData(stateData, stateSort).map((state) => (
                          <div key={state.state}>
                            <div
                              className={cn(
                                "flex items-center gap-1 px-2 py-2.5 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer",
                                expandedStates.has(state.state) && "bg-muted/30"
                              )}
                              onClick={() => {
                                setExpandedStates(prev => {
                                  const next = new Set(prev);
                                  if (next.has(state.state)) next.delete(state.state);
                                  else next.add(state.state);
                                  return next;
                                });
                              }}
                            >
                              <div className="w-5 flex items-center justify-center">
                                <ChevronRight className={cn(
                                  "h-3.5 w-3.5 text-muted-foreground transition-transform",
                                  expandedStates.has(state.state) && "rotate-90"
                                )} />
                              </div>
                              <div className="flex items-center gap-1.5 min-w-[100px]">
                                <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="font-medium text-xs truncate">{state.state}</span>
                              </div>
                              <div className="flex-1" />
                              <div className="w-11 text-xs text-center">
                                <span className="font-semibold">{state.total || (state.delivered + state.rto + (state.ndr || 0) + (state.lost || 0))}</span>
                              </div>
                              <div className="w-11 text-xs text-center">
                                <span className="text-green-600 dark:text-green-400 font-semibold">{state.delivered}</span>
                              </div>
                              <div className="w-11 text-xs text-center">
                                <span className="text-red-600 dark:text-red-400 font-semibold">{state.rto}</span>
                              </div>
                              <div className="w-11 text-xs text-center">
                                <span className="text-blue-600 dark:text-blue-400 font-semibold">{state.lost || 0}</span>
                              </div>
                              <div className="w-11 text-xs text-center">
                                <span className="text-orange-600 dark:text-orange-400 font-semibold">{state.ndr || 0}</span>
                              </div>
                              <div className="w-14 text-xs text-center">
                                <span className={cn(
                                  "font-semibold",
                                  state.deliveryRate >= 70 ? "text-green-600 dark:text-green-400" :
                                  state.deliveryRate >= 50 ? "text-yellow-600 dark:text-yellow-400" :
                                  "text-red-600 dark:text-red-400"
                                )}>
                                  {state.deliveryRate.toFixed(1)}%
                                </span>
                              </div>
                              <div className="w-16 text-xs text-center">
                                <span className={cn(
                                  "font-semibold",
                                  state.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                                )}>
                                  {formatIndianNumber(state.netProfit)}
                                </span>
                              </div>
                            </div>
                            {expandedStates.has(state.state) && state.products && state.products.length > 0 && (
                              <div className="ml-7 mr-2 mb-2 pl-3 border-l-2 border-muted space-y-1">
                                <div className="flex items-center gap-1 px-2 py-1.5 text-[10px] text-muted-foreground">
                                  <span className="min-w-[100px]">Product</span>
                                  <div className="flex-1" />
                                  <span className="w-10 text-center">Del</span>
                                  <span className="w-10 text-center">RTO</span>
                                  <span className="w-10 text-center">NDR</span>
                                  <span className="w-14 text-center">Del %</span>
                                  <span className="w-16 text-center">Profit</span>
                                </div>
                                {state.products.map((product) => (
                                  <div
                                    key={product.productId}
                                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-muted/30 text-xs"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-[100px]">
                                      {product.image ? (
                                        <img src={product.image} alt="" className="h-6 w-6 rounded object-cover" />
                                      ) : (
                                        <div className="h-6 w-6 rounded bg-muted flex items-center justify-center">
                                          <Package className="h-3 w-3 text-muted-foreground" />
                                        </div>
                                      )}
                                      <span className="truncate text-[10px] font-medium max-w-[80px]" title={product.name}>{product.name}</span>
                                    </div>
                                    <div className="flex-1" />
                                    <span className="w-10 text-center text-green-600 dark:text-green-400 text-[10px] font-medium">{product.delivered}</span>
                                    <span className="w-10 text-center text-red-600 dark:text-red-400 text-[10px] font-medium">{product.rto}</span>
                                    <span className="w-10 text-center text-orange-600 dark:text-orange-400 text-[10px] font-medium">{product.ndr || 0}</span>
                                    <span className={cn(
                                      "w-14 text-center text-[10px] font-medium",
                                      product.deliveryRate >= 70 ? "text-green-600" : product.deliveryRate >= 50 ? "text-yellow-600" : "text-red-600"
                                    )}>
                                      {product.deliveryRate.toFixed(1)}%
                                    </span>
                                    <span className={cn(
                                      "w-16 text-center text-[10px] font-medium",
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
        </TabsContent>

        <TabsContent value="productPerformance" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Package className="h-5 w-5 text-primary" />
                  Product Performance
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Search products..."
                    value={productSearchQuery}
                    onChange={(e) => setProductSearchQuery(e.target.value)}
                    className="w-[180px] h-9"
                    data-testid="input-product-search"
                  />
                  <Select value={productDateRange} onValueChange={(v) => setProductDateRange(v as DateRange)}>
                    <SelectTrigger className="w-[140px]" data-testid="select-product-date-range">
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
              </div>
            </CardHeader>
            <CardContent>
              {productLoading ? (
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
                  <div className="min-w-[750px]">
                    <div className="flex items-center gap-1 px-2 py-2 bg-muted/50 rounded-lg text-[10px] font-medium text-muted-foreground">
                      <span className="w-5"></span>
                      <span className="w-[110px]">Product</span>
                      <span className="w-20 text-center">COGS</span>
                      <div className="flex-1" />
                      <span className="w-9 text-center">Total</span>
                      <span className="w-9 text-center text-slate-500">New</span>
                      <span className="w-9 text-center text-purple-600">Manif</span>
                      <span className="w-9 text-center text-blue-600">Transit</span>
                      <span className="w-9 text-center text-green-600">Del</span>
                      <span className="w-8 text-center text-red-600">RTO</span>
                      <span className="w-8 text-center text-orange-600">NDR</span>
                      <span className="w-9 text-center text-gray-500">Cancel</span>
                      <span className="w-10 text-center">Del%</span>
                      <span className="w-14 text-center">Profit</span>
                    </div>
                    <ScrollArea className="h-[500px]">
                      <div className="space-y-1">
                        {sortData(
                          productData.filter(p => 
                            !productSearchQuery || 
                            p.name.toLowerCase().includes(productSearchQuery.toLowerCase())
                          ),
                          productSort
                        ).map((product) => (
                          <div key={product.productId}>
                            <div
                              className={cn(
                                "flex items-center gap-1 px-2 py-2 rounded-lg hover:bg-muted/50 transition-colors cursor-pointer",
                                expandedProducts.has(product.productId) && "bg-muted/30"
                              )}
                              onClick={() => {
                                setExpandedProducts(prev => {
                                  const next = new Set(prev);
                                  if (next.has(product.productId)) next.delete(product.productId);
                                  else next.add(product.productId);
                                  return next;
                                });
                              }}
                            >
                              <div className="w-5 flex items-center justify-center">
                                <ChevronRight className={cn(
                                  "h-3.5 w-3.5 text-muted-foreground transition-transform",
                                  expandedProducts.has(product.productId) && "rotate-90"
                                )} />
                              </div>
                              <div className="flex items-center gap-1.5 w-[110px]">
                                {product.image ? (
                                  <img src={product.image} alt="" className="h-6 w-6 rounded object-cover flex-shrink-0" />
                                ) : (
                                  <div className="h-6 w-6 rounded bg-muted flex items-center justify-center flex-shrink-0">
                                    <Package className="h-3 w-3 text-muted-foreground" />
                                  </div>
                                )}
                                <span className="font-medium text-[10px] truncate" title={product.name}>{product.name}</span>
                              </div>
                              <div className="w-20 text-[10px]" onClick={(e) => e.stopPropagation()}>
                                {editingCogs[product.productId] ? (
                                  <div className={cn(
                                    "flex items-center gap-1 rounded-lg transition-all duration-300",
                                    editingCogs[product.productId].showSuccess && "bg-green-100 dark:bg-green-900/30"
                                  )}>
                                    {editingCogs[product.productId].showSuccess ? (
                                      <div className="flex items-center gap-1 px-2 py-1 text-green-600 dark:text-green-400">
                                        <Check className="h-3 w-3" />
                                        <span className="text-[10px] font-medium">₹{Math.round(parseFloat(editingCogs[product.productId].value || '0'))}</span>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="relative flex-1">
                                          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[10px]">₹</span>
                                          <Input
                                            type="number"
                                            value={editingCogs[product.productId].value}
                                            onChange={(e) => setEditingCogs({ ...editingCogs, [product.productId]: { ...editingCogs[product.productId], value: e.target.value } })}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                const dbProd = productData?.find(p => p.productId === product.productId);
                                                if (dbProd) {
                                                  fetch(`/api/products/by-product-id/${product.productId}?storeId=${storeId}`, {
                                                    method: "PATCH",
                                                    headers: { "Content-Type": "application/json" },
                                                    body: JSON.stringify({ cogs: editingCogs[product.productId].value, name: product.name, image: product.image }),
                                                  }).then(() => {
                                                    setEditingCogs(prev => ({ ...prev, [product.productId]: { ...prev[product.productId], isSaving: false, showSuccess: true } }));
                                                    toast.success("COGS saved!", { duration: 2000 });
                                                    setTimeout(() => {
                                                      setEditingCogs(prev => { const newState = { ...prev }; delete newState[product.productId]; return newState; });
                                                    }, 1200);
                                                    queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
                                                    queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
                                                  });
                                                }
                                              }
                                            }}
                                            className="h-6 w-full text-[10px] pl-4 pr-1"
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
                                            className="h-5 w-5 p-0 hover:bg-green-100 dark:hover:bg-green-900/30"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              fetch(`/api/products/by-product-id/${product.productId}?storeId=${storeId}`, {
                                                method: "PATCH",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({ cogs: editingCogs[product.productId].value, name: product.name, image: product.image }),
                                              }).then(() => {
                                                setEditingCogs(prev => ({ ...prev, [product.productId]: { ...prev[product.productId], isSaving: false, showSuccess: true } }));
                                                toast.success("COGS saved!", { duration: 2000 });
                                                setTimeout(() => {
                                                  setEditingCogs(prev => { const newState = { ...prev }; delete newState[product.productId]; return newState; });
                                                }, 1200);
                                                queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
                                                queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
                                              });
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
                                      setEditingCogs({ ...editingCogs, [product.productId]: { value: product.cogs || '', isSaving: false, showSuccess: false } });
                                    }}
                                    className={cn(
                                      "text-[10px] hover:bg-muted px-2 py-1 rounded border transition-colors w-full text-center",
                                      product.cogs ? "border-transparent font-medium bg-muted/50" : "border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary"
                                    )}
                                  >
                                    {product.cogs ? `₹${Math.round(parseFloat(product.cogs))}` : '+ COGS'}
                                  </button>
                                )}
                              </div>
                              <div className="flex-1" />
                              <div className="w-9 text-[10px] text-center">
                                <span className="font-semibold">{product.total}</span>
                              </div>
                              <div className="w-9 text-[10px] text-center">
                                <span className="text-slate-500 font-semibold">{product.created || 0}</span>
                              </div>
                              <div className="w-9 text-[10px] text-center">
                                <span className="text-purple-600 dark:text-purple-400 font-semibold">{product.manifested || 0}</span>
                              </div>
                              <div className="w-9 text-[10px] text-center">
                                <span className="text-blue-600 dark:text-blue-400 font-semibold">{product.inTransit || 0}</span>
                              </div>
                              <div className="w-9 text-[10px] text-center">
                                <span className="text-green-600 dark:text-green-400 font-semibold">{product.delivered}</span>
                              </div>
                              <div className="w-8 text-[10px] text-center">
                                <span className="text-red-600 dark:text-red-400 font-semibold">{product.rto}</span>
                              </div>
                              <div className="w-8 text-[10px] text-center">
                                <span className="text-orange-600 dark:text-orange-400 font-semibold">{product.ndr || 0}</span>
                              </div>
                              <div className="w-9 text-[10px] text-center">
                                <span className="text-gray-500 font-semibold">{product.cancelled || 0}</span>
                              </div>
                              <div className="w-10 text-[10px] text-center">
                                <span className={cn(
                                  "font-semibold",
                                  product.deliveryRate >= 70 ? "text-green-600 dark:text-green-400" :
                                  product.deliveryRate >= 50 ? "text-yellow-600 dark:text-yellow-400" :
                                  "text-red-600 dark:text-red-400"
                                )}>
                                  {product.deliveryRate.toFixed(0)}%
                                </span>
                              </div>
                              <div className="w-14 text-[10px] text-center">
                                <span className={cn(
                                  "font-semibold",
                                  product.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                                )}>
                                  {formatIndianNumber(product.netProfit)}
                                </span>
                              </div>
                            </div>
                            {expandedProducts.has(product.productId) && product.states && product.states.length > 0 && (
                              <div className="ml-7 mr-2 mb-2 pl-3 border-l-2 border-muted space-y-1">
                                <div className="flex items-center gap-1 px-2 py-1.5 text-[10px] text-muted-foreground">
                                  <span className="min-w-[80px]">State</span>
                                  <div className="flex-1" />
                                  <span className="w-10 text-center">Del</span>
                                  <span className="w-10 text-center">RTO</span>
                                  <span className="w-10 text-center">NDR</span>
                                  <span className="w-12 text-center">Del %</span>
                                  <span className="w-14 text-center">Profit</span>
                                </div>
                                {product.states.map((state) => (
                                  <div
                                    key={state.state}
                                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-muted/30 text-[10px]"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-[80px]">
                                      <MapPin className="h-3 w-3 text-muted-foreground" />
                                      <span className="truncate font-medium">{state.state}</span>
                                    </div>
                                    <div className="flex-1" />
                                    <span className="w-10 text-center text-green-600 dark:text-green-400 font-medium">{state.delivered}</span>
                                    <span className="w-10 text-center text-red-600 dark:text-red-400 font-medium">{state.rto}</span>
                                    <span className="w-10 text-center text-orange-600 dark:text-orange-400 font-medium">{state.ndr || 0}</span>
                                    <span className={cn(
                                      "w-12 text-center font-medium",
                                      state.deliveryRate >= 70 ? "text-green-600" : state.deliveryRate >= 50 ? "text-yellow-600" : "text-red-600"
                                    )}>
                                      {state.deliveryRate.toFixed(1)}%
                                    </span>
                                    <span className={cn(
                                      "w-14 text-center font-medium",
                                      state.netProfit >= 0 ? "text-green-600" : "text-red-600"
                                    )}>
                                      {formatIndianNumber(state.netProfit)}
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
        </TabsContent>

        <TabsContent value="inventoryPlanner" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <PackageSearch className="h-5 w-5 text-primary" />
                    Inventory Planner
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    Based on daily order rate. Reorder point = 7 days lead time.
                  </p>
                </div>
                <Select value={inventoryDateRange} onValueChange={(v) => setInventoryDateRange(v as DateRange)}>
                  <SelectTrigger className="w-[140px]" data-testid="select-inventory-date-range">
                    <Calendar className="h-4 w-4 mr-2" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7days">Last 7 days</SelectItem>
                    <SelectItem value="30days">Last 30 days</SelectItem>
                    <SelectItem value="thisMonth">This month</SelectItem>
                    <SelectItem value="lastMonth">Last month</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {inventoryLoading ? (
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
                    <span className="min-w-[200px]">Product</span>
                    <div className="flex-1" />
                    <SortButton field="dailyRate" label="Daily Rate" currentSort={inventorySort} onSort={(f) => handleSort(f, inventorySort, setInventorySort)} />
                    <span className="w-32 text-center">COGS</span>
                    <span className="w-20 text-center">Status</span>
                  </div>
                  <ScrollArea className="h-[500px]">
                    <div className="space-y-1">
                      {sortData(inventoryData, inventorySort).map((product) => (
                        <div
                          key={product.productId}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-[200px] max-w-[300px]">
                            {product.image ? (
                              <img src={product.image} alt="" className="h-8 w-8 rounded object-cover" />
                            ) : (
                              <div className="h-8 w-8 rounded bg-muted flex items-center justify-center">
                                <Package className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <span className="font-medium text-sm truncate block" title={product.name}>{product.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {product.ordersLast30Days} orders / 30 days
                              </span>
                            </div>
                          </div>
                          <div className="flex-1" />
                          <div className="text-sm text-center w-20">
                            <span className="font-medium">{product.dailyRate.toFixed(1)}</span>
                            <span className="text-xs text-muted-foreground">/day</span>
                          </div>
                          <div className="w-32">
                            {editingCogs[product.productId] ? (
                              <div className={cn(
                                "flex items-center gap-1 rounded-lg px-1 transition-all duration-300",
                                editingCogs[product.productId].showSuccess && "bg-green-100 dark:bg-green-900/30"
                              )}>
                                {editingCogs[product.productId].showSuccess ? (
                                  <div className="flex items-center gap-1 px-2 py-1 text-green-600 dark:text-green-400">
                                    <Check className="h-4 w-4 animate-pulse" />
                                    <span className="text-sm font-medium">₹{editingCogs[product.productId].value}</span>
                                  </div>
                                ) : (
                                  <>
                                    <div className="relative flex-1">
                                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">₹</span>
                                      <Input
                                        type="number"
                                        value={editingCogs[product.productId].value}
                                        onChange={(e) => setEditingCogs({ ...editingCogs, [product.productId]: { ...editingCogs[product.productId], value: e.target.value } })}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            updateCogsMutation.mutate({ id: product.id, cogs: editingCogs[product.productId].value, productId: product.productId });
                                          }
                                        }}
                                        className="h-8 w-full text-sm pl-5 pr-1"
                                        placeholder="Enter"
                                        autoFocus
                                        disabled={editingCogs[product.productId].isSaving}
                                      />
                                    </div>
                                    {editingCogs[product.productId].isSaving ? (
                                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground flex-shrink-0" />
                                    ) : (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 w-7 p-0 flex-shrink-0 hover:bg-green-100 dark:hover:bg-green-900/30"
                                        onClick={() => {
                                          updateCogsMutation.mutate({ id: product.id, cogs: editingCogs[product.productId].value, productId: product.productId });
                                        }}
                                      >
                                        <Check className="h-4 w-4 text-green-600" />
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                            ) : (
                              <button
                                onClick={() => setEditingCogs({ ...editingCogs, [product.productId]: { value: product.cogs || '', isSaving: false, showSuccess: false } })}
                                className={cn(
                                  "text-sm hover:bg-muted px-3 py-1.5 rounded-lg border transition-colors w-full text-center",
                                  product.cogs ? "border-transparent font-medium bg-muted/50" : "border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary"
                                )}
                              >
                                {product.cogs ? `₹${product.cogs}` : '+ Add COGS'}
                              </button>
                            )}
                          </div>
                          <div className="w-20 text-center">
                            {getStatusBadge(product.status)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-red-500/10">
                    <AlertCircle className="h-5 w-5 text-red-500" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">
                      {inventoryData?.filter(p => p.status === 'critical').length || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">Critical Stock</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-yellow-500/10">
                    <AlertTriangle className="h-5 w-5 text-yellow-500" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">
                      {inventoryData?.filter(p => p.status === 'low').length || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">Low Stock</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-green-500/10">
                    <CheckCircle className="h-5 w-5 text-green-500" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">
                      {inventoryData?.filter(p => p.status === 'ok' || p.status === 'overstocked').length || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">Healthy Stock</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
