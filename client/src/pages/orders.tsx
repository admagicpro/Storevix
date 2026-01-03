import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Separator } from "@/components/ui/separator";
import { Search, RefreshCw, ShoppingCart, Loader2, ChevronLeft, ChevronRight, Calendar as CalendarIcon, ExternalLink, X, Info, ArrowUpDown, ArrowUp, ArrowDown, Package, Truck, DollarSign, TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrders, fetchProducts } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth, formatDistanceToNow, isToday, isYesterday } from "date-fns";
import { DateRange } from "react-day-picker";
import { formatIndianNumber } from "@/lib/formatters";

function formatShopifyDate(date: Date): string {
  const timeStr = format(date, 'h:mm a').toLowerCase();
  if (isToday(date)) {
    return `Today at ${timeStr}`;
  }
  if (isYesterday(date)) {
    return `Yesterday at ${timeStr}`;
  }
  return `${format(date, 'd MMM')} at ${timeStr}`;
}

type DatePreset = 'bfcm2025' | 'today' | 'yesterday' | 'last30mins' | 'last12hours' | 'last7days' | 'last30days' | 'last90days' | 'last365days' | 'last12months' | 'lastWeek' | 'lastMonth' | 'lastQuarter' | 'lastYear' | 'weekToDate' | 'monthToDate' | 'quarterToDate' | 'yearToDate' | 'thisMonth' | 'custom' | 'all';

type SortField = 'orderNumber' | 'orderDate' | 'status' | 'statusUpdatedAt' | 'sellingPrice' | 'cogs' | 'profit' | 'paymentMethod';
type SortDirection = 'asc' | 'desc';

interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

function getDateRange(preset: DatePreset): { from: Date; to: Date } | null {
  if (preset === 'all') return null;
  
  const today = new Date();
  const yesterday = subDays(today, 1);
  
  // Helper for quarter calculations
  const getQuarterStart = (date: Date): Date => {
    const month = date.getMonth();
    const quarterStartMonth = Math.floor(month / 3) * 3;
    return new Date(date.getFullYear(), quarterStartMonth, 1);
  };
  
  const getQuarterEnd = (date: Date): Date => {
    const month = date.getMonth();
    const quarterEndMonth = Math.floor(month / 3) * 3 + 2;
    return endOfMonth(new Date(date.getFullYear(), quarterEndMonth, 1));
  };
  
  // Get start of week (Monday)
  const getWeekStart = (date: Date): Date => {
    const day = date.getDay();
    const diff = day === 0 ? 6 : day - 1;
    return startOfDay(subDays(date, diff));
  };
  
  switch (preset) {
    case 'bfcm2025':
      return { from: new Date(2025, 10, 28), to: endOfDay(new Date(2025, 11, 2)) };
    case 'today':
      return { from: startOfDay(today), to: endOfDay(today) };
    case 'yesterday':
      return { from: startOfDay(yesterday), to: endOfDay(yesterday) };
    case 'last30mins':
      return { from: new Date(today.getTime() - 30 * 60 * 1000), to: today };
    case 'last12hours':
      return { from: new Date(today.getTime() - 12 * 60 * 60 * 1000), to: today };
    case 'last7days':
      return { from: startOfDay(subDays(today, 6)), to: endOfDay(today) };
    case 'last30days':
      return { from: startOfDay(subDays(today, 29)), to: endOfDay(today) };
    case 'last90days':
      return { from: startOfDay(subDays(today, 89)), to: endOfDay(today) };
    case 'last365days':
      return { from: startOfDay(subDays(today, 364)), to: endOfDay(today) };
    case 'last12months':
      return { from: startOfDay(subMonths(today, 12)), to: endOfDay(today) };
    case 'lastWeek':
      const lastWeekEnd = subDays(getWeekStart(today), 1);
      const lastWeekStart = subDays(lastWeekEnd, 6);
      return { from: startOfDay(lastWeekStart), to: endOfDay(lastWeekEnd) };
    case 'lastMonth':
      const lastMonthDate = subMonths(today, 1);
      return { from: startOfMonth(lastMonthDate), to: endOfMonth(lastMonthDate) };
    case 'lastQuarter':
      const lastQuarterDate = subMonths(today, 3);
      return { from: getQuarterStart(lastQuarterDate), to: getQuarterEnd(lastQuarterDate) };
    case 'lastYear':
      const lastYearDate = new Date(today.getFullYear() - 1, 0, 1);
      return { from: lastYearDate, to: new Date(today.getFullYear() - 1, 11, 31, 23, 59, 59) };
    case 'weekToDate':
      return { from: getWeekStart(today), to: endOfDay(today) };
    case 'monthToDate':
      return { from: startOfMonth(today), to: endOfDay(today) };
    case 'quarterToDate':
      return { from: getQuarterStart(today), to: endOfDay(today) };
    case 'yearToDate':
      return { from: new Date(today.getFullYear(), 0, 1), to: endOfDay(today) };
    case 'thisMonth':
      return { from: startOfMonth(today), to: endOfDay(today) };
    default:
      return null;
  }
}

export default function Orders() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [datePreset, setDatePreset] = useState<DatePreset>('last30days');
  const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{url: string; name: string} | null>(null);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ field: 'orderDate', direction: 'desc' });
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [syncProgress, setSyncProgress] = useState<{ message: string; percentage: number } | null>(null);
  const [newOrderCount, setNewOrderCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // WebSocket for sync progress and real-time order updates
  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    try {
      const ws = new WebSocket(wsUrl);
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.data?.storeId !== storeId) return;
          
          if (data.type === 'sync_progress') {
            if (data.data.phase === 'complete') {
              setSyncProgress(null);
            } else {
              setSyncProgress({
                message: data.data.courier || data.data.phase,
                percentage: data.data.percentage,
              });
            }
          } else if (data.type === 'new_order_row') {
            setNewOrderCount(prev => prev + 1);
          } else if (data.type === 'orders_synced') {
            queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
            setTimeout(() => {
              setNewOrderCount(0);
              setIsSyncing(false);
            }, 1500);
          }
        } catch (e) {
          // ignore parse errors
        }
      };
      
      ws.onclose = () => {
        wsRef.current = null;
      };
      
      wsRef.current = ws;
    } catch (e) {
      // ignore connection errors
    }
    
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [storeId, queryClient]);

  const { data: orders = [], isLoading, dataUpdatedAt } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId!),
    enabled: !!storeId,
    refetchInterval: 5 * 60 * 1000,
    refetchIntervalInBackground: true,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products", storeId],
    queryFn: () => fetchProducts(storeId!),
    enabled: !!storeId,
  });

  const { data: syncTimes } = useQuery({
    queryKey: ["syncTimes", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/sync-times?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 30000,
    refetchInterval: 60000, // Auto-refresh every minute to show latest sync time
  });

  // Fetch pending courier status count
  const { data: pendingStatus } = useQuery({
    queryKey: ["pendingCourierStatus", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/orders/pending-courier-status?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 60000,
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
      setNewOrderCount(0);
      setIsSyncing(true);
      const res = await fetch("/api/sync-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
      toast.success(data.message || "Synced from all sources");
      // Always clear syncing state after sync completes
      setTimeout(() => {
        setIsSyncing(false);
        setNewOrderCount(0);
      }, 1000);
    },
    onError: (error: any) => {
      setIsSyncing(false);
      setNewOrderCount(0);
      toast.error(error.message || "Failed to sync");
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
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync order");
    },
  });

  // Check Shiprocket connection status
  const { data: shiprocketStatus } = useQuery({
    queryKey: ["/api/shiprocket/status", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shiprocket/status?storeId=${storeId}`);
      if (!res.ok) return { connected: false };
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 60000,
  });

  // Auto-sync Shiprocket tracking on page load
  const shiprocketSyncedRef = useRef(false);
  
  useEffect(() => {
    if (shiprocketStatus?.connected && storeId && !shiprocketSyncedRef.current) {
      shiprocketSyncedRef.current = true;
      
      fetch("/api/shiprocket/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      })
        .then(res => res.json())
        .then(data => {
          if (data.synced > 0) {
            queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
            queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
            toast.success(`Auto-synced ${data.synced} orders from Shiprocket`);
          }
        })
        .catch(() => {
          // Silent fail for auto-sync
        });
    }
  }, [shiprocketStatus?.connected, storeId, queryClient]);

  // Handle column sorting
  const handleSort = (field: SortField) => {
    setSortConfig(prev => ({
      field,
      direction: prev.field === field && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  // Get sort icon for a column
  const getSortIcon = (field: SortField) => {
    if (sortConfig.field !== field) {
      return <ArrowUpDown className="h-3 w-3 text-muted-foreground/50" />;
    }
    return sortConfig.direction === 'asc' 
      ? <ArrowUp className="h-3 w-3 text-primary" />
      : <ArrowDown className="h-3 w-3 text-primary" />;
  };

  // Calculate profit/loss for sorting
  const getOrderProfitValue = (order: any) => {
    const status = order.status.toLowerCase();
    const shippingCost = Number(order.shippingCost);
    const adCost = Number(order.adCost);
    
    if (status === 'delivered') {
      return Number(order.profit);
    }
    if (status === 'rto') {
      return -(shippingCost + adCost);
    }
    if (status === 'cancelled') {
      return -adCost;
    }
    if (['in transit', 'ndr', 'created', 'manifested'].includes(status)) {
      return -(shippingCost + adCost);
    }
    return 0;
  };

  const filteredOrders = useMemo(() => {
    // Clone array before sorting to avoid mutating React Query cache
    return [...enrichedOrders]
      .filter((order: any) => {
        const matchesStatus = statusFilter === "all" || order.status.toLowerCase() === statusFilter;
        const searchLower = searchQuery.toLowerCase();
        const matchesOrderNumber = order.orderNumber.toLowerCase().includes(searchLower);
        const matchesTracking = order.trackingNumber && order.trackingNumber.toLowerCase().includes(searchLower);
        const matchesProduct = order.items?.some((item: any) => 
          item.name?.toLowerCase().includes(searchLower) || 
          item.sku?.toLowerCase().includes(searchLower)
        );
        const matchesSearch = matchesOrderNumber || matchesTracking || matchesProduct;
        
        // Source filter logic
        let matchesSource = true;
        if (sourceFilter !== "all") {
          const source = order.statusSource || 'shopify';
          const orderStatus = (order.status || '').toLowerCase();
          const isShopifyOnly = source === 'shopify';
          const isCourierUpdated = ['shiprocket', 'delhivery', 'expressfly', 'ithinklogistics', 'webhook'].includes(source);
          const isCsvUpdated = source === 'csv_import';
          
          // Pending = Shopify-only orders that are NOT cancelled or created (matching API logic)
          // Cancelled and created orders should NOT appear in pending - they don't need courier/CSV updates
          const isCancelledOrCreated = ['cancelled', 'created'].includes(orderStatus);
          const isPending = isShopifyOnly && !isCancelledOrCreated;
          
          if (sourceFilter === "shopify") matchesSource = isShopifyOnly;
          else if (sourceFilter === "courier") matchesSource = isCourierUpdated;
          else if (sourceFilter === "csv") matchesSource = isCsvUpdated;
          else if (sourceFilter === "pending") matchesSource = isPending;
        }
        
        return matchesStatus && matchesSearch && matchesSource;
      })
      .sort((a: any, b: any) => {
        const direction = sortConfig.direction === 'asc' ? 1 : -1;
        
        switch (sortConfig.field) {
          case 'orderNumber':
            return direction * a.orderNumber.localeCompare(b.orderNumber, undefined, { numeric: true });
          case 'orderDate':
            return direction * (new Date(a.orderDate).getTime() - new Date(b.orderDate).getTime());
          case 'status':
            return direction * a.status.localeCompare(b.status);
          case 'statusUpdatedAt':
            // Nulls always sort to bottom regardless of direction
            const aHasUpdated = !!a.statusUpdatedAt;
            const bHasUpdated = !!b.statusUpdatedAt;
            if (!aHasUpdated && !bHasUpdated) return 0;
            if (!aHasUpdated) return 1; // a goes to bottom
            if (!bHasUpdated) return -1; // b goes to bottom
            const aUpdated = new Date(a.statusUpdatedAt).getTime();
            const bUpdated = new Date(b.statusUpdatedAt).getTime();
            return direction * (aUpdated - bUpdated);
          case 'sellingPrice':
            return direction * (Number(a.sellingPrice) - Number(b.sellingPrice));
          case 'cogs':
            const aCogs = Number(a.cogs) + Number(a.shippingCost) + Number(a.adCost);
            const bCogs = Number(b.cogs) + Number(b.shippingCost) + Number(b.adCost);
            return direction * (aCogs - bCogs);
          case 'profit':
            return direction * (getOrderProfitValue(a) - getOrderProfitValue(b));
          default:
            return 0;
        }
      });
  }, [enrichedOrders, statusFilter, sourceFilter, searchQuery, sortConfig]);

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
      } else if (status === 'lost') {
        // Lost = complete loss (COGS + shipping + ads)
        const cogs = Number(order.cogs);
        totalLoss += cogs + shippingCost + adCost;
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
    if (statusLower === 'lost') return 'badge-danger';
    if (statusLower === 'cancelled') return 'badge-warning';
    if (statusLower === 'created') return 'badge-secondary';
    if (statusLower === 'manifested') return 'badge-info';
    return 'badge-info';
  };

  // Reset to page 1 when filters, sorting, or items per page change
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery, itemsPerPage, datePreset, customDateRange, sortConfig]);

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
    const total = enrichedOrders.length;
    const codOrders = enrichedOrders.filter((o: any) => {
      const payment = (o.paymentMethod || '').toLowerCase();
      return payment.includes('cod') || payment.includes('cash');
    }).length;
    const prepaidOrders = total - codOrders;
    
    return {
      created: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'created').length,
      manifested: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'manifested').length,
      delivered: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'delivered').length,
      rto: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'rto').length,
      lost: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'lost').length,
      ndr: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'ndr').length,
      cancelled: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'cancelled').length,
      inTransit: enrichedOrders.filter((o: any) => o.status.toLowerCase() === 'in transit').length,
      cod: codOrders,
      prepaid: prepaidOrders,
      codPercent: total > 0 ? ((codOrders / total) * 100).toFixed(1) : '0',
      prepaidPercent: total > 0 ? ((prepaidOrders / total) * 100).toFixed(1) : '0',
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
    bfcm2025: 'BFCM 2025',
    today: 'Today',
    yesterday: 'Yesterday',
    last30mins: 'Last 30 minutes',
    last12hours: 'Last 12 hours',
    last7days: 'Last 7 days',
    last30days: 'Last 30 days',
    last90days: 'Last 90 days',
    last365days: 'Last 365 days',
    last12months: 'Last 12 months',
    lastWeek: 'Last week',
    lastMonth: 'Last month',
    lastQuarter: 'Last quarter',
    lastYear: 'Last year',
    weekToDate: 'Week to date',
    monthToDate: 'Month to date',
    quarterToDate: 'Quarter to date',
    yearToDate: 'Year to date',
    thisMonth: 'This month',
    custom: 'Custom range',
    all: 'All Time'
  };

  return (
    <div className="space-y-3" data-testid="orders-container">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div className="flex items-center gap-1.5">
          <ShoppingCart className="h-4 w-4 text-primary" />
          <h1 className="text-lg font-bold font-display">Orders</h1>
          <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0">{enrichedOrders.length}</Badge>
          {pendingStatus && pendingStatus.pending > 0 && (
            <Badge variant="outline" className="ml-1 text-[10px] px-1.5 py-0 text-amber-600 border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-700">
              <Truck className="h-2.5 w-2.5 mr-0.5" />
              {pendingStatus.pending} pending status
            </Badge>
          )}
        </div>
        
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
          <Select value={datePreset} onValueChange={handlePresetChange}>
            <SelectTrigger className="w-[100px] sm:w-[120px] h-8 sm:h-7 text-xs" data-testid="date-preset-select">
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bfcm2025" className="text-xs">BFCM 2025</SelectItem>
              <SelectItem value="today" className="text-xs">Today</SelectItem>
              <SelectItem value="yesterday" className="text-xs">Yesterday</SelectItem>
              <SelectItem value="last30mins" className="text-xs">Last 30 mins</SelectItem>
              <SelectItem value="last12hours" className="text-xs">Last 12 hours</SelectItem>
              <SelectItem value="last7days" className="text-xs">Last 7 days</SelectItem>
              <SelectItem value="last30days" className="text-xs">Last 30 days</SelectItem>
              <SelectItem value="last90days" className="text-xs">Last 90 days</SelectItem>
              <SelectItem value="last365days" className="text-xs">Last 365 days</SelectItem>
              <SelectItem value="last12months" className="text-xs">Last 12 months</SelectItem>
              <SelectItem value="lastWeek" className="text-xs">Last week</SelectItem>
              <SelectItem value="lastMonth" className="text-xs">Last month</SelectItem>
              <SelectItem value="lastQuarter" className="text-xs">Last quarter</SelectItem>
              <SelectItem value="lastYear" className="text-xs">Last year</SelectItem>
              <SelectItem value="weekToDate" className="text-xs">Week to date</SelectItem>
              <SelectItem value="monthToDate" className="text-xs">Month to date</SelectItem>
              <SelectItem value="quarterToDate" className="text-xs">Quarter to date</SelectItem>
              <SelectItem value="yearToDate" className="text-xs">Year to date</SelectItem>
              <SelectItem value="custom" className="text-xs">Custom</SelectItem>
              <SelectItem value="all" className="text-xs">All Time</SelectItem>
            </SelectContent>
          </Select>

          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1 h-8 sm:h-7 text-xs px-2" data-testid="date-range-button">
                <CalendarIcon className="h-3 w-3" />
                <span className="hidden sm:inline">
                  {dateRange ? `${format(dateRange.from, 'dd MMM')} - ${format(dateRange.to, 'dd MMM')}` : 'All'}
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

      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 w-full">
        <div className="relative flex-1 min-w-[120px] sm:min-w-[140px] max-w-[180px] sm:max-w-[200px]">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
          <Input 
            type="search" 
            placeholder="Search..." 
            className="pl-7 h-8 sm:h-7 text-xs"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            data-testid="input-search-orders"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[80px] sm:w-[100px] h-8 sm:h-7 text-xs" data-testid="select-status-filter">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All Status</SelectItem>
            <SelectItem value="created" className="text-xs">Created</SelectItem>
            <SelectItem value="manifested" className="text-xs">Manifested</SelectItem>
            <SelectItem value="in transit" className="text-xs">In Transit</SelectItem>
            <SelectItem value="delivered" className="text-xs">Delivered</SelectItem>
            <SelectItem value="rto" className="text-xs">RTO</SelectItem>
            <SelectItem value="lost" className="text-xs">Lost</SelectItem>
            <SelectItem value="ndr" className="text-xs">NDR</SelectItem>
            <SelectItem value="cancelled" className="text-xs">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sourceFilter} onValueChange={setSourceFilter}>
          <SelectTrigger className="w-[90px] sm:w-[110px] h-8 sm:h-7 text-xs" data-testid="select-source-filter">
            <SelectValue placeholder="Source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All Sources</SelectItem>
            <SelectItem value="pending" className="text-xs">⏳ Pending Update</SelectItem>
            <SelectItem value="courier" className="text-xs">📦 Courier Updated</SelectItem>
            <SelectItem value="csv" className="text-xs">📄 CSV Updated</SelectItem>
            <SelectItem value="shopify" className="text-xs">🛒 Shopify Only</SelectItem>
          </SelectContent>
        </Select>
        <Select value={itemsPerPage.toString()} onValueChange={(v) => setItemsPerPage(Number(v))}>
          <SelectTrigger className="w-[60px] sm:w-[70px] h-8 sm:h-7 text-xs" data-testid="select-items-per-page">
            <SelectValue placeholder="Show" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="10" className="text-xs">10</SelectItem>
            <SelectItem value="50" className="text-xs">50</SelectItem>
            <SelectItem value="100" className="text-xs">100</SelectItem>
            <SelectItem value="1000" className="text-xs">1000</SelectItem>
          </SelectContent>
        </Select>
        {syncTimes?.shopify && (
          <span className="text-[10px] text-muted-foreground hidden sm:inline">
            Last: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
          </span>
        )}
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending || isSyncing}
                variant="outline"
                size="sm"
                className="gap-1 h-8 sm:h-7 text-xs px-2"
                data-testid="button-sync-orders"
              >
                <RefreshCw className={cn("h-3 w-3", (syncMutation.isPending || isSyncing) && "animate-spin")} />
                <span className="hidden sm:inline">
                  {(syncMutation.isPending || isSyncing)
                    ? (newOrderCount > 0 
                        ? `+${newOrderCount} new orders`
                        : (syncProgress 
                            ? `${syncProgress.message} ${syncProgress.percentage}%` 
                            : "Syncing..."))
                    : "Sync"}
                </span>
                {newOrderCount > 0 && isSyncing && (
                  <span className="sm:hidden text-[10px] font-bold text-green-600">+{newOrderCount}</span>
                )}
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" title="Live updates enabled" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              <div className="flex flex-col gap-0.5">
                <span className="text-muted-foreground">Last synced: {dataUpdatedAt ? format(new Date(dataUpdatedAt), 'HH:mm:ss') : 'Never'}</span>
                <span className="text-green-500 text-[10px]">Auto-refresh every 5 min + Live webhooks</span>
              </div>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {/* Status Counts - Compact */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 sm:gap-1.5 w-full">
        <div className={cn(
          "bg-gradient-to-br from-indigo-500/10 to-indigo-500/5 border border-indigo-200/50 dark:border-indigo-800/50 rounded p-1 sm:p-1.5",
          isSyncing && newOrderCount > 0 && "ring-2 ring-green-500/50 animate-pulse"
        )}>
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Total</div>
          <div className="flex items-center gap-1">
            <span className="text-xs sm:text-sm font-bold text-indigo-600 dark:text-indigo-400" data-testid="total-orders-count">
              {enrichedOrders.length}
            </span>
            {isSyncing && newOrderCount > 0 && (
              <span className="text-[10px] font-bold text-green-600 dark:text-green-400 animate-pulse">
                +{newOrderCount}
              </span>
            )}
          </div>
        </div>
        <div className="bg-gradient-to-br from-slate-500/10 to-slate-500/5 border border-slate-200/50 dark:border-slate-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Created</div>
          <div className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-400">{statusCounts.created}</div>
        </div>
        <div className="bg-gradient-to-br from-cyan-500/10 to-cyan-500/5 border border-cyan-200/50 dark:border-cyan-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Manifested</div>
          <div className="text-xs sm:text-sm font-bold text-cyan-600 dark:text-cyan-400" data-testid="manifested-orders-count">{statusCounts.manifested}</div>
        </div>
        <div className="bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-200/50 dark:border-emerald-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Delivered</div>
          <div className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">{statusCounts.delivered}</div>
        </div>
        <div className="bg-gradient-to-br from-rose-500/10 to-rose-500/5 border border-rose-200/50 dark:border-rose-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">RTO</div>
          <div className="text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400">{statusCounts.rto}</div>
        </div>
        {statusCounts.lost > 0 && (
          <div className="bg-gradient-to-br from-red-500/10 to-red-500/5 border border-red-200/50 dark:border-red-800/50 rounded p-1 sm:p-1.5">
            <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Lost</div>
            <div className="text-xs sm:text-sm font-bold text-red-600 dark:text-red-400">{statusCounts.lost}</div>
          </div>
        )}
        <div className="bg-gradient-to-br from-orange-500/10 to-orange-500/5 border border-orange-200/50 dark:border-orange-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">NDR</div>
          <div className="text-xs sm:text-sm font-bold text-orange-600 dark:text-orange-400">{statusCounts.ndr}</div>
        </div>
        <div className="bg-gradient-to-br from-yellow-500/10 to-yellow-500/5 border border-yellow-200/50 dark:border-yellow-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Cancelled</div>
          <div className="text-xs sm:text-sm font-bold text-yellow-600 dark:text-yellow-400">{statusCounts.cancelled}</div>
        </div>
        <div className="bg-gradient-to-br from-blue-500/10 to-blue-500/5 border border-blue-200/50 dark:border-blue-800/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">In Transit</div>
          <div className="text-xs sm:text-sm font-bold text-blue-600 dark:text-blue-400">{statusCounts.inTransit}</div>
        </div>
        <div className="bg-gradient-to-br from-orange-500/10 to-orange-500/5 border border-orange-200/50 dark:border-orange-700/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">COD</div>
          <div className="text-xs sm:text-sm font-bold text-orange-600 dark:text-orange-400">{statusCounts.codPercent}%</div>
        </div>
        <div className="bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-200/50 dark:border-emerald-700/50 rounded p-1 sm:p-1.5">
          <div className="text-[8px] sm:text-[9px] font-medium text-muted-foreground uppercase">Prepaid</div>
          <div className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">{statusCounts.prepaidPercent}%</div>
        </div>
      </div>

      <Card className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="text-xs min-w-[700px]">
            <TableHeader>
              <TableRow className="text-[10px]">
                <TableHead 
                  className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('orderNumber')}
                  data-testid="sort-order"
                >
                  <div className="flex items-center gap-1">
                    Order
                    {getSortIcon('orderNumber')}
                  </div>
                </TableHead>
                <TableHead className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2">Products</TableHead>
                <TableHead 
                  className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 hidden sm:table-cell cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('orderDate')}
                  data-testid="sort-date"
                >
                  <div className="flex items-center gap-1">
                    Date
                    {getSortIcon('orderDate')}
                  </div>
                </TableHead>
                <TableHead 
                  className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('status')}
                  data-testid="sort-status"
                >
                  <div className="flex items-center gap-1">
                    Status
                    {getSortIcon('status')}
                  </div>
                </TableHead>
                <TableHead 
                  className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 hidden sm:table-cell cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('paymentMethod')}
                  data-testid="sort-payment"
                >
                  <div className="flex items-center gap-1">
                    Payment
                    {getSortIcon('paymentMethod')}
                  </div>
                </TableHead>
                <TableHead 
                  className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 hidden lg:table-cell cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('statusUpdatedAt')}
                  data-testid="sort-status-updated"
                >
                  <div className="flex items-center gap-1">
                    Updated
                    {getSortIcon('statusUpdatedAt')}
                  </div>
                </TableHead>
                <TableHead className="font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 hidden xl:table-cell">
                  AWB / Tracking
                </TableHead>
                <TableHead 
                  className="text-right font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('sellingPrice')}
                  data-testid="sort-revenue"
                >
                  <div className="flex items-center justify-end gap-1">
                    Revenue
                    {getSortIcon('sellingPrice')}
                  </div>
                </TableHead>
                <TableHead 
                  className="text-right font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 hidden md:table-cell cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('cogs')}
                  data-testid="sort-costs"
                >
                  <div className="flex items-center justify-end gap-1">
                    Costs
                    {getSortIcon('cogs')}
                  </div>
                </TableHead>
                <TableHead 
                  className="text-right font-semibold py-1 sm:py-1.5 px-1.5 sm:px-2 cursor-pointer hover:bg-muted/50 transition-colors select-none"
                  onClick={() => handleSort('profit')}
                  data-testid="sort-profit"
                >
                  <div className="flex items-center justify-end gap-1">
                    Profit
                    {getSortIcon('profit')}
                  </div>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center py-6 text-muted-foreground text-xs">
                    {searchQuery || statusFilter !== 'all' ? 'No orders match filters' : 'No orders yet'}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedOrders.map((order: any) => {
                  return (
                    <TableRow 
                      key={order.id} 
                      data-testid={`order-row-${order.id}`} 
                      className="text-xs cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => setSelectedOrder(order)}
                    >
                      <TableCell className="font-medium py-1 sm:py-1.5 px-1.5 sm:px-2 text-[10px] sm:text-[11px]">
                        {order.orderNumber}
                      </TableCell>
                      <TableCell className="py-1 px-1.5 sm:px-2">
                        <div className="flex items-center gap-0.5">
                          {order.items.slice(0, 3).map((item: any, idx: number) => (
                            item.image ? (
                              <button
                                key={idx}
                                onClick={(e) => { e.stopPropagation(); setZoomedImage({ url: item.image, name: item.name }); }}
                                className="h-7 w-7 rounded overflow-hidden bg-muted border border-border/50 hover:ring-1 hover:ring-primary transition-all cursor-zoom-in flex-shrink-0"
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
                              <div key={idx} className="h-7 w-7 rounded bg-muted border border-border/50 flex items-center justify-center flex-shrink-0">
                                <ShoppingCart className="h-3 w-3 text-muted-foreground" />
                              </div>
                            )
                          ))}
                          {order.items.length > 3 && (
                            <div className="h-7 w-7 rounded bg-muted/50 border border-border/50 flex items-center justify-center flex-shrink-0 text-[9px] font-medium text-muted-foreground">
                              +{order.items.length - 3}
                            </div>
                          )}
                        </div>
                      </TableCell>
                    <TableCell className="text-muted-foreground py-1 sm:py-1.5 px-1.5 sm:px-2 text-[10px] hidden sm:table-cell whitespace-nowrap">
                      {formatShopifyDate(new Date(order.orderDate))}
                    </TableCell>
                    <TableCell className="py-1 sm:py-1.5 px-1.5 sm:px-2">
                      {(() => {
                        const statusLower = order.status.toLowerCase();
                        let displayStatus = order.status;
                        if (statusLower === 'rto') displayStatus = 'RTO';
                        if (statusLower === 'lost') displayStatus = 'Lost';
                        if (statusLower === 'ndr') displayStatus = 'NDR';
                        
                        return (
                          <span className={cn("badge text-[9px] px-1.5 py-0.5", getStatusBadge(order.status))}>
                            {displayStatus}
                          </span>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="py-1 sm:py-1.5 px-1.5 sm:px-2 hidden sm:table-cell">
                      {(() => {
                        const payment = (order.paymentMethod || '').toLowerCase();
                        const isCOD = payment.includes('cod') || payment.includes('cash');
                        const isPrepaid = payment.includes('prepaid') || payment.includes('paid') || payment.includes('card') || payment.includes('upi') || payment.includes('online') || payment.includes('razorpay') || payment.includes('paytm') || payment.includes('phonepe');
                        
                        if (isCOD) {
                          return (
                            <span className="inline-flex items-center text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300">
                              COD
                            </span>
                          );
                        } else if (isPrepaid || payment) {
                          return (
                            <span className="inline-flex items-center text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                              Prepaid
                            </span>
                          );
                        }
                        return <span className="text-[9px] text-muted-foreground">-</span>;
                      })()}
                    </TableCell>
                    <TableCell className="text-muted-foreground py-1 sm:py-1.5 px-1.5 sm:px-2 text-[10px] hidden lg:table-cell">
                      <div className="space-y-0.5">
                        {order.statusUpdatedAt ? (
                          <div>
                            {new Date(order.statusUpdatedAt).toLocaleString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </div>
                        ) : (
                          <span className="text-amber-500 text-[9px]">Sync only</span>
                        )}
                        {(order.trackingCompany || order.trackingUrl) && (
                          <div className="flex items-center gap-1">
                            {order.trackingCompany && (
                              <span className="text-[9px] text-foreground/70">{order.trackingCompany}</span>
                            )}
                            {order.trackingUrl && (
                              <a 
                                href={order.trackingUrl} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[9px] text-primary hover:underline"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <ExternalLink className="h-2.5 w-2.5" />
                                Track
                              </a>
                            )}
                          </div>
                        )}
                        {(() => {
                          const source = order.statusSource || 'shopify';
                          // Pending = Shopify-only orders that are NOT cancelled or created (matching API logic)
                          const isPending = source === 'shopify' && !['cancelled', 'created'].includes(order.status.toLowerCase());
                          
                          return (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className={cn(
                                    "inline-flex items-center gap-0.5 text-[8px] px-1 py-0.5 rounded font-medium",
                                    source === 'csv_import' && "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300",
                                    source === 'shiprocket' && "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300",
                                    source === 'delhivery' && "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300",
                                    source === 'expressfly' && "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300",
                                    source === 'ithinklogistics' && "bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300",
                                    source === 'webhook' && "bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300",
                                    source === 'shopify' && isPending && "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 animate-pulse",
                                    source === 'shopify' && !isPending && "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                                  )}>
                                    {isPending ? '⏳' : null}
                                    {source === 'csv_import' ? 'CSV' : 
                                     source === 'shiprocket' ? 'SR' :
                                     source === 'delhivery' ? 'DLV' :
                                     source === 'expressfly' ? 'EF' :
                                     source === 'ithinklogistics' ? 'iTL' :
                                     source === 'webhook' ? 'WH' :
                                     source === 'shopify' ? (isPending ? 'Pending' : 'Shop') :
                                     source}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">
                                  {isPending ? 'Awaiting courier/CSV update' : `Status from: ${
                                    source === 'csv_import' ? 'CSV Import' : 
                                    source === 'shiprocket' ? 'Shiprocket' :
                                    source === 'delhivery' ? 'Delhivery' :
                                    source === 'expressfly' ? 'ExpressFly' :
                                    source === 'ithinklogistics' ? 'iThink Logistics' :
                                    source === 'webhook' ? 'Webhook' :
                                    source === 'shopify' ? 'Shopify' :
                                    source
                                  }`}
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          );
                        })()}
                      </div>
                    </TableCell>
                    <TableCell className="py-1 sm:py-1.5 px-1.5 sm:px-2 hidden xl:table-cell">
                      {order.trackingNumber ? (
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-medium">{order.trackingNumber}</div>
                          {order.trackingCompany && (
                            <div className="text-[9px] text-muted-foreground">{order.trackingCompany}</div>
                          )}
                          {order.trackingUrl && (
                            <a 
                              href={order.trackingUrl} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-[9px] text-primary hover:underline"
                              onClick={(e) => e.stopPropagation()}
                            >
                              Track
                            </a>
                          )}
                        </div>
                      ) : (
                        <span className="text-[9px] text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium py-1 sm:py-1.5 px-1.5 sm:px-2 text-[10px] sm:text-[11px]">
                      {formatIndianNumber(Number(order.sellingPrice))}
                    </TableCell>
                    <TableCell className="text-right py-1 sm:py-1.5 px-1.5 sm:px-2 hidden md:table-cell">
                      <div className="text-[9px] leading-tight text-muted-foreground space-y-0.5">
                        <div>COGS: {formatIndianNumber(Number(order.cogs)).replace('₹','')}</div>
                        <div>Shipping: {formatIndianNumber(Number(order.shippingCost)).replace('₹','')}</div>
                        <div>Ads: {formatIndianNumber(Number(order.adCost)).replace('₹','')}</div>
                      </div>
                    </TableCell>
                    <TableCell className={cn(
                      "text-right font-bold py-1 sm:py-1.5 px-1.5 sm:px-2 text-[10px] sm:text-[11px]",
                      (() => {
                        const status = order.status.toLowerCase();
                        if (status === 'delivered') {
                          return Number(order.profit) >= 0 
                            ? "text-emerald-600 dark:text-emerald-400" 
                            : "text-rose-600 dark:text-rose-400";
                        }
                        if (status === 'rto' || status === 'lost') {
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
                        if (status === 'lost') {
                          // Lost = complete loss (COGS + shipping + ads)
                          const cogs = Number(order.cogs);
                          const loss = cogs + shippingCost + adCost;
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
                  </TableRow>
                );
                })
              )}
            </TableBody>
          </Table>
        </div>
        
        {/* Pagination Controls - Compact */}
        {filteredOrders.length > 0 && (
          <div className="flex items-center justify-between gap-1 sm:gap-2 p-2 sm:p-3 border-t text-xs">
            <div className="text-[10px] text-muted-foreground">
              {startIndex + 1}-{Math.min(endIndex, filteredOrders.length)} of {filteredOrders.length}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                data-testid="button-prev-page"
                className="h-6 px-2 text-[10px]"
              >
                <ChevronLeft className="h-3 w-3" />
              </Button>
              <span className="text-[10px] px-1">{currentPage}/{totalPages}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                data-testid="button-next-page"
                className="h-6 px-2 text-[10px]"
              >
                <ChevronRight className="h-3 w-3" />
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

      {/* Order Details Sheet */}
      <Sheet open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto" data-testid="order-details-sheet">
          <SheetHeader className="pb-4">
            <SheetTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              Order {selectedOrder?.orderNumber}
            </SheetTitle>
            <SheetDescription>
              {selectedOrder && new Date(selectedOrder.orderDate).toLocaleString('en-IN', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </SheetDescription>
          </SheetHeader>

          {selectedOrder && (
            <div className="space-y-6">
              {/* Status Section */}
              <div className="space-y-2">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Info className="h-4 w-4" />
                  Status
                </h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={cn("badge text-xs px-2 py-1", getStatusBadge(selectedOrder.status))}>
                    {selectedOrder.status.toUpperCase()}
                  </span>
                  {selectedOrder.statusSource && (
                    <span className={cn(
                      "text-xs px-2 py-1 rounded font-medium",
                      selectedOrder.statusSource === 'csv_import' && "bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300",
                      selectedOrder.statusSource === 'shiprocket' && "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300",
                      selectedOrder.statusSource === 'delhivery' && "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300",
                      selectedOrder.statusSource === 'expressfly' && "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300",
                      selectedOrder.statusSource === 'ithinklogistics' && "bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300",
                      selectedOrder.statusSource === 'webhook' && "bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300",
                      selectedOrder.statusSource === 'shopify' && "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                    )}>
                      via {
                        selectedOrder.statusSource === 'csv_import' ? 'CSV Import' : 
                        selectedOrder.statusSource === 'shiprocket' ? 'Shiprocket' :
                        selectedOrder.statusSource === 'delhivery' ? 'Delhivery' :
                        selectedOrder.statusSource === 'expressfly' ? 'ExpressFly' :
                        selectedOrder.statusSource === 'ithinklogistics' ? 'iThink Logistics' :
                        selectedOrder.statusSource === 'webhook' ? 'Webhook' :
                        selectedOrder.statusSource === 'shopify' ? 'Shopify' :
                        selectedOrder.statusSource
                      }
                    </span>
                  )}
                </div>
                {selectedOrder.statusUpdatedAt && (
                  <p className="text-xs text-muted-foreground">
                    Updated: {new Date(selectedOrder.statusUpdatedAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </p>
                )}
              </div>

              <Separator />

              {/* Tracking Section */}
              {selectedOrder.trackingNumber && (
                <>
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <Truck className="h-4 w-4" />
                      Shipping & Tracking
                    </h3>
                    <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-muted-foreground">AWB Number</span>
                        <span className="text-sm font-mono font-medium">{selectedOrder.trackingNumber}</span>
                      </div>
                      {selectedOrder.trackingCompany && (
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-muted-foreground">Courier</span>
                          <span className="text-sm font-medium">{selectedOrder.trackingCompany}</span>
                        </div>
                      )}
                      {selectedOrder.trackingUrl && (
                        <a
                          href={selectedOrder.trackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs text-primary hover:underline mt-2"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Track Shipment
                        </a>
                      )}
                    </div>
                  </div>
                  <Separator />
                </>
              )}

              {/* Products Section */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4" />
                  Products ({selectedOrder.items.length})
                </h3>
                <div className="space-y-2">
                  {selectedOrder.items.map((item: any, idx: number) => (
                    <div key={idx} className="flex gap-3 p-2 bg-muted/30 rounded-lg">
                      {item.image ? (
                        <img 
                          src={item.image} 
                          alt={item.name}
                          className="h-14 w-14 rounded object-cover border"
                        />
                      ) : (
                        <div className="h-14 w-14 rounded bg-muted border flex items-center justify-center">
                          <ShoppingCart className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Qty: {item.quantity} × {formatIndianNumber(Number(item.price))}
                        </p>
                        {item.sku && (
                          <p className="text-xs text-muted-foreground">SKU: {item.sku}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Profit Breakdown Section */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  Profit Breakdown
                </h3>
                <div className="bg-muted/30 rounded-lg p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Selling Price</span>
                    <span className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                      +{formatIndianNumber(Number(selectedOrder.sellingPrice))}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">COGS</span>
                    <span className="text-sm font-medium text-rose-600 dark:text-rose-400">
                      -{formatIndianNumber(Number(selectedOrder.cogs))}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Shipping Cost</span>
                    <span className="text-sm font-medium text-rose-600 dark:text-rose-400">
                      -{formatIndianNumber(Number(selectedOrder.shippingCost))}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Ad Cost</span>
                    <span className="text-sm font-medium text-rose-600 dark:text-rose-400">
                      -{formatIndianNumber(Number(selectedOrder.adCost))}
                    </span>
                  </div>
                  <Separator />
                  
                  {/* Net Profit/Loss */}
                  {(() => {
                    const status = selectedOrder.status.toLowerCase();
                    const sellingPrice = Number(selectedOrder.sellingPrice);
                    const cogs = Number(selectedOrder.cogs);
                    const shippingCost = Number(selectedOrder.shippingCost);
                    const adCost = Number(selectedOrder.adCost);
                    
                    let netValue = 0;
                    let label = 'Net Profit';
                    let isProfit = true;
                    let description = '';

                    if (status === 'delivered') {
                      netValue = sellingPrice - cogs - shippingCost - adCost;
                      isProfit = netValue >= 0;
                      label = isProfit ? 'Net Profit' : 'Net Loss';
                      description = 'Order delivered successfully';
                    } else if (status === 'rto') {
                      netValue = shippingCost + adCost;
                      isProfit = false;
                      label = 'Total Loss';
                      description = 'Product returned - shipping & ad costs lost';
                    } else if (status === 'cancelled') {
                      netValue = adCost;
                      isProfit = false;
                      label = 'Ad Cost Lost';
                      description = 'Order cancelled before shipping';
                    } else {
                      netValue = shippingCost + adCost;
                      isProfit = false;
                      label = 'Costs at Risk';
                      description = 'Order in transit - profit not yet realized';
                    }

                    return (
                      <div className="pt-2">
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-2">
                            {isProfit ? (
                              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <TrendingDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                            )}
                            <span className="text-sm font-semibold">{label}</span>
                          </div>
                          <span className={cn(
                            "text-lg font-bold",
                            isProfit ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                          )}>
                            {isProfit && netValue > 0 ? '+' : netValue > 0 ? '-' : ''}{formatIndianNumber(Math.abs(netValue))}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{description}</p>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Sync Button */}
              <div className="pt-4">
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    if (selectedOrder.orderId) {
                      syncSingleMutation.mutate(selectedOrder.orderId);
                    } else {
                      toast.error("Order ID not available");
                    }
                  }}
                  disabled={syncSingleMutation.isPending}
                  data-testid="sheet-sync-order"
                >
                  {syncSingleMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Syncing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Sync from Shopify
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
