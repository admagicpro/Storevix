import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Search, RefreshCw, ShoppingCart, Loader2, ChevronLeft, ChevronRight, Calendar as CalendarIcon, ExternalLink, X, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrders, fetchProducts } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth } from "date-fns";
import { DateRange } from "react-day-picker";
import { formatIndianNumber } from "@/lib/formatters";

type DatePreset = 'today' | 'yesterday' | 'last7days' | 'last30days' | 'thisMonth' | 'lastMonth' | 'custom' | 'all';

function getDateRange(preset: DatePreset): { from: Date; to: Date } | null {
  if (preset === 'all') return null;
  
  const today = new Date();
  switch (preset) {
    case 'today':
      return { from: startOfDay(today), to: endOfDay(today) };
    case 'yesterday':
      const yesterday = subDays(today, 1);
      return { from: startOfDay(yesterday), to: endOfDay(yesterday) };
    case 'last7days':
      return { from: startOfDay(subDays(today, 6)), to: endOfDay(today) };
    case 'last30days':
      return { from: startOfDay(subDays(today, 29)), to: endOfDay(today) };
    case 'thisMonth':
      return { from: startOfMonth(today), to: endOfDay(today) };
    case 'lastMonth':
      const lastMonth = subMonths(today, 1);
      return { from: startOfMonth(lastMonth), to: endOfMonth(lastMonth) };
    default:
      return null;
  }
}

export default function Orders() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [datePreset, setDatePreset] = useState<DatePreset>('last30days');
  const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId),
    enabled: !!storeId,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products", storeId],
    queryFn: () => fetchProducts(storeId),
    enabled: !!storeId,
  });

  // Create a map of product images for enrichment
  const productImageMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p: any) => {
      if (p.productId && p.imageUrl) {
        map.set(p.productId, p.imageUrl);
      }
    });
    return map;
  }, [products]);

  // Get date range
  const dateRange = useMemo(() => {
    if (datePreset === 'custom' && customDateRange?.from && customDateRange?.to) {
      return { from: customDateRange.from, to: customDateRange.to };
    }
    return getDateRange(datePreset);
  }, [datePreset, customDateRange]);

  // Enrich orders with product images and apply date filter
  const enrichedOrders = useMemo(() => {
    let filtered = orders.map((order: any) => {
      const enrichedItems = order.items.map((item: any) => {
        // If item doesn't have image, try to get it from products
        if (!item.image || item.image.includes('placehold')) {
          const productImage = productImageMap.get(item.productId);
          if (productImage) {
            return { ...item, image: productImage };
          }
        }
        return item;
      });
      return { ...order, items: enrichedItems };
    });

    // Apply date filter
    if (dateRange) {
      filtered = filtered.filter((o: any) => {
        const orderDate = new Date(o.orderDate);
        return orderDate >= dateRange.from && orderDate <= dateRange.to;
      });
    }

    return filtered;
  }, [orders, productImageMap, dateRange]);

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/sync-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync orders");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync orders");
    },
  });

  const syncSingleMutation = useMutation({
    mutationFn: async (shopifyOrderId: string) => {
      const res = await fetch("/api/shopify/sync-order-single", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, shopifyOrderId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync order");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync order");
    },
  });

  const filteredOrders = enrichedOrders.filter((order: any) => {
    const matchesStatus = statusFilter === "all" || order.status.toLowerCase() === statusFilter;
    const matchesSearch = order.orderNumber.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  // Pagination
  const totalPages = Math.ceil(filteredOrders.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedOrders = filteredOrders.slice(startIndex, endIndex);

  // Calculate totals for displayed page
  const pageStats = useMemo(() => {
    let totalSales = 0;
    let totalProfit = 0;
    let totalLoss = 0;
    let unutilizedCosts = 0;

    paginatedOrders.forEach((order: any) => {
      totalSales += Number(order.sellingPrice);
      const status = order.status.toLowerCase();
      const shippingCost = Number(order.shippingCost);
      const adCost = Number(order.adCost);

      if (status === 'delivered') {
        totalProfit += Number(order.profit);
      } else if (status === 'rto') {
        totalLoss += shippingCost + adCost;
      } else if (['cancelled', 'in transit', 'ndr', 'created', 'manifested'].includes(status)) {
        unutilizedCosts += shippingCost + adCost;
      }
    });

    const netProfit = totalProfit - totalLoss - unutilizedCosts;

    return { totalSales, totalProfit, totalLoss, unutilizedCosts, netProfit };
  }, [paginatedOrders]);

  const getStatusBadge = (status: string) => {
    const statusLower = status.toLowerCase();
    if (statusLower === 'delivered') return 'badge-success';
    if (statusLower === 'rto') return 'badge-danger';
    if (statusLower === 'cancelled') return 'badge-warning';
    if (statusLower === 'created') return 'badge-secondary';
    if (statusLower === 'manifested') return 'badge-info';
    return 'badge-info';
  };

  // Reset to page 1 when filters or items per page change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery, itemsPerPage, datePreset, customDateRange]);

  const handlePresetChange = (value: string) => {
    if (value === 'custom') {
      setCalendarOpen(true);
    }
    setDatePreset(value as DatePreset);
  };

  const handleDateSelect = (range: DateRange | undefined) => {
    setCustomDateRange(range);
    if (range?.from && range?.to) {
      setCalendarOpen(false);
    }
  };

  // Calculate status counts
  const statusCounts = useMemo(() => {
    return {
      created: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'created').length,
      manifested: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'manifested').length,
      delivered: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'delivered').length,
      rto: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'rto').length,
      ndr: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'ndr').length,
      cancelled: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'cancelled').length,
      inTransit: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'in transit').length,
    };
  }, [enrichedOrders]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">Loading orders...</p>
        </div>
      </div>
    );
  }

  const presetLabels: Record<DatePreset, string> = {
    today: 'Today',
    yesterday: 'Yesterday',
    last7days: 'Last 7 days',
    last30days: 'Last 30 days',
    thisMonth: 'This month',
    lastMonth: 'Last month',
    custom: 'Custom range',
    all: 'All Time'
  };

  return (
    <div className="space-y-6" data-testid="orders-container">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex items-center gap-2">
          <ShoppingCart className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold font-display">Orders</h1>
          <Badge variant="secondary" className="ml-2">{enrichedOrders.length}</Badge>
        </div>
        
        <div className="flex items-center gap-2">
          <Select value={datePreset} onValueChange={handlePresetChange}>
            <SelectTrigger className="w-[160px]" data-testid="date-preset-select">
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="last7days">Last 7 days</SelectItem>
              <SelectItem value="last30days">Last 30 days</SelectItem>
              <SelectItem value="thisMonth">This month</SelectItem>
              <SelectItem value="lastMonth">Last month</SelectItem>
              <SelectItem value="custom">Custom range</SelectItem>
              <SelectItem value="all">All Time</SelectItem>
            </SelectContent>
          </Select>

          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="date-range-button">
                <CalendarIcon className="h-4 w-4" />
                <span className="hidden sm:inline text-sm">
                  {dateRange ? `${format(dateRange.from, 'dd MMM')} - ${format(dateRange.to, 'dd MMM')}` : 'All Time'}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="range"
                selected={customDateRange}
                onSelect={handleDateSelect}
                numberOfMonths={2}
                defaultMonth={subMonths(new Date(), 1)}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full">
        <div className="relative flex-1 lg:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input 
            type="search" 
            placeholder="Search orders..." 
            className="pl-9"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="input-search-orders"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[140px]" data-testid="select-status-filter">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="created">Created</SelectItem>
            <SelectItem value="manifested">Manifested</SelectItem>
            <SelectItem value="in transit">In Transit</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="rto">RTO</SelectItem>
            <SelectItem value="ndr">NDR</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={itemsPerPage.toString()} onValueChange={(v) => setItemsPerPage(Number(v))}>
          <SelectTrigger className="w-full sm:w-[100px]" data-testid="select-items-per-page">
            <SelectValue placeholder="Show" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="10">10</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
            <SelectItem value="1000">1000</SelectItem>
          </SelectContent>
        </Select>
        <Button
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          variant="outline"
          className="gap-2"
          data-testid="button-sync-orders"
        >
          <RefreshCw className={cn("h-4 w-4", syncMutation.isPending && "animate-spin")} />
          {syncMutation.isPending ? "Syncing..." : "Sync Orders"}
        </Button>
      </div>

      {/* Status Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-8 gap-3 w-full">
        <div className="bg-gradient-to-br from-indigo-500/10 to-indigo-500/5 border border-indigo-200 dark:border-indigo-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Orders</div>
          <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1" data-testid="total-orders-count">{enrichedOrders.length}</div>
        </div>
        <div className="bg-gradient-to-br from-slate-500/10 to-slate-500/5 border border-slate-200 dark:border-slate-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Created</div>
          <div className="text-2xl font-bold text-slate-600 dark:text-slate-400 mt-1">{statusCounts.created}</div>
        </div>
        <div className="bg-gradient-to-br from-cyan-500/10 to-cyan-500/5 border border-cyan-200 dark:border-cyan-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Manifested</div>
          <div className="text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-1" data-testid="manifested-orders-count">{statusCounts.manifested}</div>
        </div>
        <div className="bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Delivered</div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{statusCounts.delivered}</div>
        </div>
        <div className="bg-gradient-to-br from-rose-500/10 to-rose-500/5 border border-rose-200 dark:border-rose-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">RTO</div>
          <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">{statusCounts.rto}</div>
        </div>
        <div className="bg-gradient-to-br from-orange-500/10 to-orange-500/5 border border-orange-200 dark:border-orange-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">NDR</div>
          <div className="text-2xl font-bold text-orange-600 dark:text-orange-400 mt-1">{statusCounts.ndr}</div>
        </div>
        <div className="bg-gradient-to-br from-yellow-500/10 to-yellow-500/5 border border-yellow-200 dark:border-yellow-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Cancelled</div>
          <div className="text-2xl font-bold text-yellow-600 dark:text-yellow-400 mt-1">{statusCounts.cancelled}</div>
        </div>
        <div className="bg-gradient-to-br from-blue-500/10 to-blue-500/5 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
          <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">In Transit</div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1">{statusCounts.inTransit}</div>
        </div>
      </div>

      <Card className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-semibold">Order</TableHead>
                <TableHead className="font-semibold">Customer</TableHead>
                <TableHead className="font-semibold">Products</TableHead>
                <TableHead className="font-semibold">Date</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Tracking</TableHead>
                <TableHead className="text-right font-semibold">Revenue</TableHead>
                <TableHead className="text-right font-semibold">Costs</TableHead>
                <TableHead className="text-right font-semibold">Profit</TableHead>
                <TableHead className="font-semibold">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                    {searchQuery || statusFilter !== 'all' ? 'No orders match your filters' : 'No orders yet'}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedOrders.map((order: any) => {
                  return (
                    <TableRow key={order.id} data-testid={`order-row-${order.id}`}>
                      <TableCell className="font-medium">
                        {order.orderNumber}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-medium" data-testid={`text-customer-${order.id}`}>{order.customer}</span>
                          <div className="flex flex-col text-xs text-muted-foreground gap-0.5">
                            {order.customerPhone && <span data-testid={`text-phone-${order.id}`}>{order.customerPhone}</span>}
                            {(order.customerCity || order.customerState) && (
                              <span data-testid={`text-location-${order.id}`}>
                                {[order.customerCity, order.customerState].filter(Boolean).join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-2">
                          <div className="flex items-center gap-1">
                            {order.items.slice(0, 4).map((item: any, idx: number) => (
                              item.image ? (
                                <button
                                  key={idx}
                                  onClick={() => setZoomedImage({ url: item.image, name: item.name })}
                                  className="h-10 w-10 rounded-md overflow-hidden bg-muted border border-border hover:ring-2 hover:ring-primary transition-all cursor-zoom-in flex-shrink-0"
                                  title={item.name}
                                  data-testid={`button-zoom-image-${order.id}-${idx}`}
                                >
                                  <img 
                                    src={item.image} 
                                    alt={item.name}
                                    className="h-full w-full object-cover" 
                                  />
                                </button>
                              ) : (
                                <div key={idx} className="h-10 w-10 rounded-md bg-muted border border-border flex items-center justify-center flex-shrink-0">
                                  <ShoppingCart className="h-4 w-4 text-muted-foreground" />
                                </div>
                              )
                            ))}
                            {order.items.length > 4 && (
                              <div className="h-10 w-10 rounded-md bg-muted/50 border border-border flex items-center justify-center flex-shrink-0 text-xs font-medium text-muted-foreground">
                                +{order.items.length - 4}
                              </div>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {order.items.length === 1 
                              ? `${order.items[0]?.name?.substring(0, 25) || 'Product'}${order.items[0]?.name?.length > 25 ? '...' : ''}`
                              : `${order.items.length} items`
                            }
                          </div>
                        </div>
                      </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(order.orderDate).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </TableCell>
                    <TableCell>
                      {(() => {
                        const statusLower = order.status.toLowerCase();
                        let displayStatus = order.status;
                        if (statusLower === 'rto') displayStatus = 'RTO';
                        if (statusLower === 'ndr') displayStatus = 'NDR';
                        
                        return (
                          <span className={cn("badge", getStatusBadge(order.status))}>
                            {displayStatus}
                          </span>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      {order.trackingUrl ? (
                        <a
                          href={order.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          title={order.trackingNumber || 'Track'}
                          data-testid={`link-tracking-${order.id}`}
                        >
                          <span className="max-w-[80px] truncate">{order.trackingNumber || 'Track'}</span>
                          <ExternalLink className="h-3 w-3 flex-shrink-0" />
                        </a>
                      ) : order.trackingNumber ? (
                        <span className="text-xs text-muted-foreground max-w-[80px] truncate block" data-testid={`text-tracking-${order.id}`}>{order.trackingNumber}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground" data-testid={`text-no-tracking-${order.id}`}>-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {formatIndianNumber(Number(order.sellingPrice))}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="text-xs space-y-0.5 text-muted-foreground">
                        <div>COGS: {formatIndianNumber(Number(order.cogs))}</div>
                        <div>Ship: {formatIndianNumber(Number(order.shippingCost))}</div>
                        <div>Ad: {formatIndianNumber(Number(order.adCost))}</div>
                      </div>
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-bold",
                      (() => {
                        const status = order.status.toLowerCase();
                        if (status === 'delivered') {
                          return Number(order.profit) >= 0 
                            ? "text-emerald-600 dark:text-emerald-400" 
                            : "text-rose-600 dark:text-rose-400";
                        }
                        if (status === 'rto') {
                          return "text-rose-600 dark:text-rose-400";
                        }
                        if (['cancelled', 'in transit', 'ndr', 'created', 'manifested'].includes(status)) {
                          return "text-amber-600 dark:text-amber-400";
                        }
                        return "text-muted-foreground";
                      })()
                    )}>
                      {(() => {
                        const status = order.status.toLowerCase();
                        const shippingCost = Number(order.shippingCost);
                        const adCost = Number(order.adCost);
                        
                        if (status === 'delivered') {
                          const profit = Number(order.profit);
                          return `${profit >= 0 ? '+' : ''}${formatIndianNumber(profit)}`;
                        }
                        if (status === 'rto') {
                          const loss = shippingCost + adCost;
                          return `-${formatIndianNumber(loss)}`;
                        }
                        if (status === 'cancelled') {
                          return adCost > 0 ? `-${formatIndianNumber(adCost)}` : '₹0';
                        }
                        if (['in transit', 'ndr', 'created', 'manifested'].includes(status)) {
                          const unutilized = shippingCost + adCost;
                          return unutilized > 0 ? `-${formatIndianNumber(unutilized)}` : '₹0';
                        }
                        return '₹0';
                      })()}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (order.orderId) {
                            syncSingleMutation.mutate(order.orderId);
                          } else {
                            toast.error("Order ID not available");
                          }
                        }}
                        disabled={syncSingleMutation.isPending}
                        data-testid={`sync-order-${order.id}`}
                        className="h-8"
                      >
                        {syncSingleMutation.isPending ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            Syncing
                          </>
                        ) : (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                            Sync
                          </>
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
                })
              )}
            </TableBody>
          </Table>
        </div>
        
        {/* Pagination Controls */}
        {filteredOrders.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 border-t">
            <div className="text-sm text-muted-foreground">
              Showing {startIndex + 1}-{Math.min(endIndex, filteredOrders.length)} of {filteredOrders.length} orders
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                data-testid="button-prev-page"
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Previous
              </Button>
              <div className="flex items-center gap-1 px-2">
                <span className="text-sm font-medium">Page {currentPage}</span>
                <span className="text-sm text-muted-foreground">of {totalPages}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                data-testid="button-next-page"
              >
                Next
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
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
  );
}
