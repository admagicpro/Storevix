import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { updateProductCogs } from "@/lib/api";
import { Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar, PackageSearch, AlertCircle, AlertTriangle, CheckCircle } from "lucide-react";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfMonth, endOfMonth, subMonths } from "date-fns";

type SortField = 'name' | 'dailyRate' | 'daysLeft';
type SortDirection = 'asc' | 'desc';
type DateRange = '7days' | '30days' | 'thisMonth' | 'lastMonth';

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
    default:
      return { startDate: format(subDays(today, 30), 'yyyy-MM-dd'), endDate: format(today, 'yyyy-MM-dd') };
  }
};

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

export default function InventoryPlanner() {
  const { storeId, loading: storeLoading } = useStoreId();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'dailyRate', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('30days');
  const [editingCogs, setEditingCogs] = useState<Record<string, string>>({});
  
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

  const updateCogsMutation = useMutation({
    mutationFn: ({ id, cogs }: { id: number; cogs: string }) => {
      const numVal = parseFloat(cogs);
      if (isNaN(numVal) || numVal < 0) {
        throw new Error("Invalid COGS value");
      }
      return updateProductCogs(id, cogs);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/inventory-planner", storeId] });
      toast.success("COGS updated");
      setEditingCogs({});
    },
    onError: (error: Error) => {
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
                Inventory Planner
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Based on daily order rate. Reorder point = 7 days lead time.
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
                <span className="min-w-[200px]">Product</span>
                <div className="flex-1" />
                <SortButton field="dailyRate" label="Daily Rate" />
                <span className="w-20 text-center">COGS</span>
                <span className="w-20 text-center">Status</span>
              </div>
              <ScrollArea className="h-[500px]">
                <div className="space-y-1">
                  {sortData(inventoryData).map((product, idx) => (
                    <div
                      key={product.productId}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 transition-colors"
                      data-testid={`inventory-row-${idx}`}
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
                      <div className="w-20">
                        {editingCogs[product.productId] !== undefined ? (
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              value={editingCogs[product.productId]}
                              onChange={(e) => setEditingCogs({ ...editingCogs, [product.productId]: e.target.value })}
                              className="h-7 w-16 text-xs"
                              placeholder="₹"
                            />
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              onClick={() => {
                                updateCogsMutation.mutate({ id: product.id, cogs: editingCogs[product.productId] });
                              }}
                            >
                              <CheckCircle className="h-3.5 w-3.5 text-green-500" />
                            </Button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setEditingCogs({ ...editingCogs, [product.productId]: product.cogs || '' })}
                            className="text-sm text-center hover:bg-muted px-2 py-1 rounded"
                          >
                            {product.cogs ? `₹${product.cogs}` : <span className="text-muted-foreground">Set</span>}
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
    </div>
  );
}
