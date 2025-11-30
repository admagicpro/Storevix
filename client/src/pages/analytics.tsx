import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Package, 
  MapPin, 
  TrendingUp, 
  TrendingDown,
  ArrowUpDown,
  Loader2,
  ChevronUp,
  ChevronDown,
  AlertTriangle
} from "lucide-react";
import { cn } from "@/lib/utils";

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

export default function Analytics() {
  const [activeTab, setActiveTab] = useState("products");
  const [productSort, setProductSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [stateSort, setStateSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });

  const { data: stores } = useQuery({
    queryKey: ["/api/stores"],
    queryFn: async () => {
      const res = await fetch("/api/stores");
      return res.json();
    },
  });

  const currentStore = stores?.[0];

  const { data: kpiData, isLoading } = useQuery({
    queryKey: ["/api/dashboard/kpis", currentStore?.id],
    queryFn: async () => {
      if (!currentStore?.id) return null;
      const res = await fetch(`/api/dashboard/kpis?storeId=${currentStore.id}`);
      return res.json();
    },
    enabled: !!currentStore?.id,
  });

  const handleSort = (field: SortField, isProduct: boolean) => {
    if (isProduct) {
      setProductSort(prev => ({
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

  const sortedProducts = sortData(kpiData?.productWiseDeliveryAll || [], productSort, true);
  const sortedStates = sortData(kpiData?.stateWiseDeliveryAll || [], stateSort, false);

  const SortButton = ({ field, current, isProduct }: { field: SortField; current: { field: SortField; direction: SortDirection }; isProduct: boolean }) => (
    <Button 
      variant="ghost" 
      size="sm" 
      className="h-5 w-5 p-0 hover:bg-slate-200 dark:hover:bg-slate-700"
      onClick={() => handleSort(field, isProduct)}
      data-testid={`sort-${field}-${isProduct ? 'product' : 'state'}`}
    >
      {current.field === field ? (
        current.direction === 'desc' ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />
      ) : (
        <ArrowUpDown className="h-3 w-3 text-slate-400" />
      )}
    </Button>
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  const totalProductProfit = sortedProducts.reduce((acc: number, p: any) => acc + (p.netProfit || 0), 0);
  const totalStateProfit = sortedStates.reduce((acc: number, s: any) => acc + (s.netProfit || 0), 0);
  const lossProducts = sortedProducts.filter((p: any) => p.netProfit < 0);
  const lossStates = sortedStates.filter((s: any) => s.netProfit < 0);

  return (
    <div className="space-y-4 p-3 md:p-6" data-testid="analytics-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl md:text-2xl font-bold">Delivery Performance</h1>
          <p className="text-xs text-muted-foreground">Deep-dive into product and state-wise profitability</p>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Card className="bg-gradient-to-br from-indigo-500 to-indigo-600 text-white border-0">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 opacity-80" />
              <span className="text-[10px] opacity-90">Total Products</span>
            </div>
            <p className="text-lg font-bold mt-1" data-testid="total-products">{sortedProducts.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white border-0">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 opacity-80" />
              <span className="text-[10px] opacity-90">Total States</span>
            </div>
            <p className="text-lg font-bold mt-1" data-testid="total-states">{sortedStates.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-rose-500 to-rose-600 text-white border-0">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 opacity-80" />
              <span className="text-[10px] opacity-90">Loss-Making Products</span>
            </div>
            <p className="text-lg font-bold mt-1" data-testid="loss-products">{lossProducts.length}</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-amber-500 to-amber-600 text-white border-0">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 opacity-80" />
              <span className="text-[10px] opacity-90">Loss-Making States</span>
            </div>
            <p className="text-lg font-bold mt-1" data-testid="loss-states">{lossStates.length}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 h-9">
          <TabsTrigger value="products" className="text-xs" data-testid="tab-products">
            <Package className="h-3.5 w-3.5 mr-1.5" />
            Products ({sortedProducts.length})
          </TabsTrigger>
          <TabsTrigger value="states" className="text-xs" data-testid="tab-states">
            <MapPin className="h-3.5 w-3.5 mr-1.5" />
            States ({sortedStates.length})
          </TabsTrigger>
        </TabsList>

        {/* Products Tab */}
        <TabsContent value="products" className="mt-3">
          <Card className="border-0 shadow-md">
            <CardHeader className="pb-2 pt-3 px-4">
              <CardTitle className="text-sm flex items-center justify-between">
                <span>Product-wise Profitability</span>
                <span className={cn(
                  "text-xs font-semibold",
                  totalProductProfit >= 0 ? "text-emerald-600" : "text-rose-500"
                )}>
                  Net: {formatIndianNumber(totalProductProfit)}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-2 pb-3">
              {/* Table Header */}
              <div className="grid grid-cols-12 gap-1 px-2 py-1.5 bg-slate-100 dark:bg-slate-800 rounded text-[9px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                <div className="col-span-4 flex items-center gap-1">
                  Product
                  <SortButton field="name" current={productSort} isProduct={true} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  Delivered
                  <SortButton field="delivered" current={productSort} isProduct={true} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  RTO
                  <SortButton field="rto" current={productSort} isProduct={true} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  Del %
                  <SortButton field="deliveryRate" current={productSort} isProduct={true} />
                </div>
                <div className="col-span-2 text-right flex items-center justify-end gap-0.5">
                  Net Profit
                  <SortButton field="netProfit" current={productSort} isProduct={true} />
                </div>
              </div>

              <ScrollArea className="h-[400px]">
                <div className="space-y-1">
                  {sortedProducts.map((product: any, idx: number) => (
                    <div 
                      key={product.productId || idx} 
                      className={cn(
                        "grid grid-cols-12 gap-1 px-2 py-2 rounded transition-colors",
                        product.netProfit < 0 
                          ? "bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      )}
                      data-testid={`product-row-${idx}`}
                    >
                      <div className="col-span-4 flex items-center gap-2">
                        <div className="h-8 w-8 rounded bg-slate-100 dark:bg-slate-700 flex-shrink-0 overflow-hidden">
                          {product.image ? (
                            <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center">
                              <Package className="h-3.5 w-3.5 text-slate-400" />
                            </div>
                          )}
                        </div>
                        <p className="text-[10px] font-medium truncate" title={product.name}>
                          {product.name?.length > 20 ? product.name.slice(0, 20) + '...' : product.name}
                        </p>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {product.delivered}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-[10px] font-semibold text-rose-500">
                          {product.rto}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <div className="flex items-center gap-1">
                          <div className="w-8 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div 
                              className={cn(
                                "h-full rounded-full",
                                product.deliveryRate >= 70 ? "bg-emerald-500" : product.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                              )}
                              style={{ width: `${Math.min(product.deliveryRate || 0, 100)}%` }}
                            />
                          </div>
                          <span className="text-[9px] font-medium">{product.deliveryRate?.toFixed(0)}%</span>
                        </div>
                      </div>
                      <div className="col-span-2 flex items-center justify-end">
                        <div className="flex items-center gap-0.5">
                          {product.netProfit >= 0 ? (
                            <TrendingUp className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <TrendingDown className="h-3 w-3 text-rose-500" />
                          )}
                          <span className={cn(
                            "text-[10px] font-bold",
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

              {sortedProducts.length === 0 && (
                <div className="text-center py-12">
                  <Package className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">No product data available</p>
                  <p className="text-xs text-muted-foreground mt-1">Sync orders from Shopify to see analytics</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* States Tab */}
        <TabsContent value="states" className="mt-3">
          <Card className="border-0 shadow-md">
            <CardHeader className="pb-2 pt-3 px-4">
              <CardTitle className="text-sm flex items-center justify-between">
                <span>State-wise Profitability</span>
                <span className={cn(
                  "text-xs font-semibold",
                  totalStateProfit >= 0 ? "text-emerald-600" : "text-rose-500"
                )}>
                  Net: {formatIndianNumber(totalStateProfit)}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-2 pb-3">
              {/* Table Header */}
              <div className="grid grid-cols-12 gap-1 px-2 py-1.5 bg-slate-100 dark:bg-slate-800 rounded text-[9px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                <div className="col-span-4 flex items-center gap-1">
                  State
                  <SortButton field="name" current={stateSort} isProduct={false} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  Delivered
                  <SortButton field="delivered" current={stateSort} isProduct={false} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  RTO
                  <SortButton field="rto" current={stateSort} isProduct={false} />
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-0.5">
                  Del %
                  <SortButton field="deliveryRate" current={stateSort} isProduct={false} />
                </div>
                <div className="col-span-2 text-right flex items-center justify-end gap-0.5">
                  Net Profit
                  <SortButton field="netProfit" current={stateSort} isProduct={false} />
                </div>
              </div>

              <ScrollArea className="h-[400px]">
                <div className="space-y-1">
                  {sortedStates.map((state: any, idx: number) => (
                    <div 
                      key={state.state || idx} 
                      className={cn(
                        "grid grid-cols-12 gap-1 px-2 py-2 rounded transition-colors",
                        state.netProfit < 0 
                          ? "bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      )}
                      data-testid={`state-row-${idx}`}
                    >
                      <div className="col-span-4 flex items-center gap-2">
                        <div className="h-8 w-8 rounded bg-gradient-to-br from-blue-100 to-blue-200 dark:from-blue-900 dark:to-blue-800 flex-shrink-0 flex items-center justify-center">
                          <MapPin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        </div>
                        <p className="text-[10px] font-medium truncate" title={state.state}>
                          {state.state?.length > 15 ? state.state.slice(0, 15) + '...' : state.state}
                        </p>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {state.delivered}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <span className="text-[10px] font-semibold text-rose-500">
                          {state.rto}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <div className="flex items-center gap-1">
                          <div className="w-8 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                            <div 
                              className={cn(
                                "h-full rounded-full",
                                state.deliveryRate >= 70 ? "bg-emerald-500" : state.deliveryRate >= 50 ? "bg-amber-500" : "bg-rose-500"
                              )}
                              style={{ width: `${Math.min(state.deliveryRate || 0, 100)}%` }}
                            />
                          </div>
                          <span className="text-[9px] font-medium">{state.deliveryRate?.toFixed(0)}%</span>
                        </div>
                      </div>
                      <div className="col-span-2 flex items-center justify-end">
                        <div className="flex items-center gap-0.5">
                          {state.netProfit >= 0 ? (
                            <TrendingUp className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <TrendingDown className="h-3 w-3 text-rose-500" />
                          )}
                          <span className={cn(
                            "text-[10px] font-bold",
                            state.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                          )}>
                            {formatIndianNumber(state.netProfit)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>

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
