import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Package, Loader2, ChevronUp, ChevronDown, ArrowUpDown, Calendar } from "lucide-react";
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

interface ProductData {
  productId: string;
  name: string;
  image: string;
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
}

export default function ProductPerformance() {
  const { storeId, loading: storeLoading } = useStoreId();
  const [sort, setSort] = useState<{ field: SortField; direction: SortDirection }>({ field: 'netProfit', direction: 'desc' });
  const [dateRange, setDateRange] = useState<DateRange>('30days');
  const [searchQuery, setSearchQuery] = useState('');
  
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
    <div className="space-y-6 p-1">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold font-display" data-testid="page-title">Product Performance</h1>
          <p className="text-muted-foreground text-sm">Analyze delivery performance by product</p>
        </div>
      </div>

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
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-[180px] h-9"
                data-testid="input-product-search"
              />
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
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 rounded-lg text-xs font-medium text-muted-foreground">
                <SortButton field="name" label="Product" />
                <div className="flex-1" />
                <SortButton field="delivered" label="Delivered" />
                <SortButton field="rto" label="RTO" />
                <SortButton field="deliveryRate" label="Del %" />
                <SortButton field="netProfit" label="Net Profit" />
              </div>
              <ScrollArea className="h-[500px]">
                <div className="space-y-1">
                  {sortData(filteredData).map((product, idx) => (
                    <div
                      key={product.productId}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 transition-colors"
                      data-testid={`product-row-${idx}`}
                    >
                      <div className="flex items-center gap-2 min-w-[200px] max-w-[300px]">
                        {product.image ? (
                          <img src={product.image} alt="" className="h-8 w-8 rounded object-cover" />
                        ) : (
                          <div className="h-8 w-8 rounded bg-muted flex items-center justify-center">
                            <Package className="h-4 w-4 text-muted-foreground" />
                          </div>
                        )}
                        <span className="font-medium text-sm truncate" title={product.name}>{product.name}</span>
                      </div>
                      <div className="flex-1" />
                      <div className="text-sm text-center w-16">
                        <span className="text-green-600 dark:text-green-400 font-medium">{product.delivered}</span>
                      </div>
                      <div className="text-sm text-center w-16">
                        <span className="text-red-600 dark:text-red-400 font-medium">{product.rto}</span>
                      </div>
                      <div className="text-sm text-center w-16">
                        <span className={cn(
                          "font-medium",
                          product.deliveryRate >= 70 ? "text-green-600 dark:text-green-400" :
                          product.deliveryRate >= 50 ? "text-yellow-600 dark:text-yellow-400" :
                          "text-red-600 dark:text-red-400"
                        )}>
                          {product.deliveryRate.toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-sm text-right w-24">
                        <span className={cn(
                          "font-medium",
                          product.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                        )}>
                          {formatIndianNumber(product.netProfit)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
