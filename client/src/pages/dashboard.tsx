import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis, Line, LineChart } from "recharts";
import { TrendingUp, TrendingDown, Loader2, ShoppingCart, Package, Truck, AlertTriangle, CheckCircle, XCircle, Clock, LucideIcon, Shield, ChevronDown, Check, ArrowRight, MapPin, Target, Info, Wallet, History, CreditCard, Lock, Crown, Calendar as CalendarIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth, formatDistanceToNow } from "date-fns";
import { useState, useMemo, useEffect, useRef } from "react";
import { formatIndianNumber, formatIndianNumberNoSymbol } from "@/lib/formatters";
import { motion } from "framer-motion";
import { OnboardingChecklist } from "@/components/onboarding-checklist";
import { CogsNudgeModal } from "@/components/cogs-nudge-modal";
import { StoreNameNudgeModal } from "@/components/store-name-nudge-modal";
import { Link } from "wouter";
import { SlotMachineNumber } from "@/components/slot-machine-number";
import { ShopifyDatePicker, DatePreset, getDateRangeForPreset } from "@/components/ShopifyDatePicker";
import { UsageAlert } from "@/components/usage-alert";
import { ChatWidget } from "@/components/chat-widget";

type MetricType = 'revenue' | 'netRevenue' | 'profit' | 'orders' | 'aov' | 'rtoLoss' | 'deliveryRate' | 'profitPerOrder';

function AnimatedNumber({ value, formatter, decimals = 0 }: { value: number; formatter?: (n: number) => string; decimals?: number }) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousValueRef = useRef(value);
  
  useEffect(() => {
    const startValue = previousValueRef.current;
    const endValue = value;
    
    if (startValue === endValue) return;
    
    const duration = 800;
    const startTime = performance.now();
    let animationFrame: number;
    
    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      const easeOutQuart = 1 - Math.pow(1 - progress, 4);
      const current = startValue + (endValue - startValue) * easeOutQuart;
      
      setDisplayValue(current);
      
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate);
      } else {
        previousValueRef.current = endValue;
      }
    };
    
    animationFrame = requestAnimationFrame(animate);
    
    return () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, [value]);
  
  const roundedValue = decimals > 0 
    ? Number(displayValue.toFixed(decimals)) 
    : Math.round(displayValue);
  const formatted = formatter ? formatter(roundedValue) : roundedValue.toString();
  return <>{formatted}</>;
}


const metricConfig: Record<MetricType, { label: string; color: string; gradientId: string; format: (v: number) => string }> = {
  revenue: { 
    label: 'Total Revenue', 
    color: '#8b5cf6', 
    gradientId: 'colorRevenue',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  },
  netRevenue: { 
    label: 'Gross Revenue', 
    color: '#6366f1', 
    gradientId: 'colorNetRevenue',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  },
  profit: { 
    label: 'Net Profit', 
    color: '#10b981', 
    gradientId: 'colorProfit',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  },
  orders: { 
    label: 'Orders', 
    color: '#3b82f6', 
    gradientId: 'colorOrders',
    format: (v) => v.toString()
  },
  aov: { 
    label: 'Avg Order Value', 
    color: '#f59e0b', 
    gradientId: 'colorAOV',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  },
  rtoLoss: { 
    label: 'RTO Loss', 
    color: '#ef4444', 
    gradientId: 'colorLoss',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  },
  deliveryRate: { 
    label: 'Delivery Rate', 
    color: '#06b6d4', 
    gradientId: 'colorDelivery',
    format: (v) => `${v.toFixed(1)}%`
  },
  profitPerOrder: { 
    label: 'Profit/Order', 
    color: '#8b5cf6', 
    gradientId: 'colorProfitPerOrder',
    format: (v) => `₹${v.toLocaleString('en-IN')}`
  }
};

interface ClickableKPICardProps {
  metric: MetricType;
  title: string;
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  change?: number;
  isSelected: boolean;
  onClick: () => void;
  color: string;
  icon: LucideIcon;
  subtitle?: string;
}

function ClickableKPICard({ metric, title, value, prefix = '', suffix = '', decimals = 0, change, isSelected, onClick, color, icon: Icon, subtitle }: ClickableKPICardProps) {
  const formattedValue = decimals > 0 ? value.toFixed(decimals) : formatIndianNumberNoSymbol(value);
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative p-3 rounded-lg text-left transition-all duration-200 w-full border",
        isSelected 
          ? "bg-white dark:bg-slate-800 shadow-md" 
          : "bg-white/50 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:shadow-sm",
        isSelected ? "border-current" : "border-transparent"
      )}
      style={{ borderColor: isSelected ? color : 'transparent' }}
      data-testid={`kpi-card-${metric}`}
    >
      <div className="flex items-start justify-between mb-1">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <div 
          className="p-1 rounded" 
          style={{ backgroundColor: `${color}15` }}
        >
          <Icon className="h-3 w-3" style={{ color }} />
        </div>
      </div>
      <div className="flex items-baseline gap-2">
        <h3 className="text-lg font-bold tracking-tight" style={{ color }}>
          {prefix}
          <SlotMachineNumber 
            value={value} 
            formatter={(n) => decimals > 0 ? n.toFixed(decimals) : formatIndianNumberNoSymbol(n)}
            duration={1800}
          />
          {suffix}
        </h3>
        {typeof change === 'number' && (
          <motion.span 
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.8, duration: 0.3 }}
            className={cn(
              "text-[10px] font-semibold flex items-center gap-0.5",
              change >= 0 ? "text-emerald-600" : "text-rose-600"
            )}
          >
            {change >= 0 ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
            {change >= 0 ? '+' : ''}{change.toFixed(1)}%
          </motion.span>
        )}
      </div>
      {subtitle && (
        <p className="text-[10px] text-muted-foreground mt-0.5">{subtitle}</p>
      )}
      {isSelected && (
        <div 
          className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-t-full"
          style={{ backgroundColor: color }}
        />
      )}
    </button>
  );
}

export default function Dashboard() {
  const { storeId, stores, loading: storeLoading } = useStoreId();
  const [datePreset, setDatePreset] = useState<DatePreset>('last30days');
  const [customDateRange, setCustomDateRange] = useState<{ from: Date; to: Date } | undefined>();
  const [selectedMetric, setSelectedMetric] = useState<MetricType>('netRevenue');
  const [conservativeMode, setConservativeMode] = useState(false);
  const [productSort, setProductSort] = useState('total');
  const [stateSort, setStateSort] = useState('total');
  const [courierSort, setCourierSort] = useState('total');
  
  const handleDateChange = (preset: DatePreset, range?: { from: Date; to: Date }) => {
    setDatePreset(preset);
    if (range) {
      setCustomDateRange(range);
    } else {
      setCustomDateRange(undefined);
    }
  };
  
  const dateRange = useMemo(() => {
    if (customDateRange?.from && customDateRange?.to) {
      return { from: customDateRange.from, to: customDateRange.to };
    }
    return getDateRangeForPreset(datePreset);
  }, [datePreset, customDateRange]);
  
  const queryClient = useQueryClient();

  // Get user's plan and data access limits for paywall
  const { data: userData } = useQuery({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return null;
      return res.json();
    },
  });
  const maxDataDays = userData?.maxDataDays || 7;
  const baseDays = userData?.baseDays || 7;
  const userPlan = userData?.plan || "free";
  const bonusDays = userData?.bonusDays || 0;

  // Check if a preset exceeds the user's plan limit
  const getPresetDays = (preset: DatePreset): number | null => {
    switch (preset) {
      case 'today': case 'yesterday': case 'last30mins': case 'last12hours':
        return 1;
      case 'last7days': case 'lastWeek': case 'weekToDate':
        return 7;
      case 'last30days': case 'lastMonth': case 'monthToDate':
        return 30;
      case 'last90days': case 'quarterToDate': case 'q4_2025': case 'q3_2025': case 'q2_2025': case 'q1_2025': case 'q4_2024':
        return 90;
      case 'last365days': case 'lastYear': case 'yearToDate': case 'last12months':
        return 365;
      case 'all':
        return 3650; // 10 years
      case 'bfcm2025':
        return 30; // Approximate
      default:
        return null;
    }
  };

  const isPresetLocked = (preset: DatePreset): boolean => {
    const days = getPresetDays(preset);
    if (days === null) return false;
    return days > maxDataDays;
  };
  
  const { data: kpiData, isLoading: kpiLoading } = useQuery({
    queryKey: ["kpis", storeId, dateRange ? format(dateRange.from, 'yyyy-MM-dd') : 'all', dateRange ? format(dateRange.to, 'yyyy-MM-dd') : 'all'],
    queryFn: () => dateRange ? fetchKPIs(storeId!, format(dateRange.from, 'yyyy-MM-dd'), format(dateRange.to, 'yyyy-MM-dd')) : fetchKPIs(storeId!, '1970-01-01', '2099-12-31'),
    enabled: !!storeId,
    refetchInterval: 30000, // Auto-refresh every 30 seconds for live ad spend and ROAS updates
    staleTime: 10000, // Consider data fresh for 10 seconds
  });

  // Meta connection info for ad spend card
  const { data: metaConnection } = useQuery({
    queryKey: ["metaConnection", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/meta/connection?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
  });

  // Meta ad sync mutation
  const [isSyncingAds, setIsSyncingAds] = useState(false);
  const syncAdsMutation = useMutation({
    mutationFn: async () => {
      setIsSyncingAds(true);
      const res = await fetch("/api/meta/sync-spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to sync");
      return res.json();
    },
    onSuccess: (data) => {
      toast.success(data.message || "Ad spend synced");
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      setIsSyncingAds(false);
    },
    onError: () => {
      toast.error("Failed to sync ad spend");
      setIsSyncingAds(false);
    },
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId!),
    enabled: !!storeId,
    refetchInterval: 30000, // Auto-refresh every 30 seconds
    staleTime: 10000,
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

  // Fetch user's marketing wallet (only shows if enabled)
  const { data: marketingWallet } = useQuery({
    queryKey: ["my-marketing-wallet"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-wallet");
      if (!res.ok) return { enabled: false };
      return res.json();
    },
    staleTime: 60000,
  });

  // Fetch last sync times for all sources
  const { data: syncTimes } = useQuery({
    queryKey: ["syncTimes", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/sync-times?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 30000,
  });

  // Auto-sync Shiprocket tracking on dashboard load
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
          }
        })
        .catch(() => {});
    }
  }, [shiprocketStatus?.connected, storeId, queryClient]);

  const chartData = useMemo(() => {
    if (!orders.length) return [];
    
    const daysToShow = dateRange 
      ? Math.min(30, Math.ceil((dateRange.to.getTime() - dateRange.from.getTime()) / (1000 * 60 * 60 * 24)) + 1)
      : 30;
    const endDate = dateRange?.to || new Date();
    
    return Array.from({ length: daysToShow }).map((_, i) => {
      const date = subDays(endDate, daysToShow - 1 - i);
      const dateStr = format(date, 'yyyy-MM-dd');
      
      const dayOrders = orders.filter((o: any) => {
        const orderDate = format(new Date(o.orderDate), 'yyyy-MM-dd');
        if (dateRange) {
          return orderDate === dateStr && new Date(o.orderDate) >= dateRange.from && new Date(o.orderDate) <= dateRange.to;
        }
        return orderDate === dateStr;
      });
      
      const deliveredOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'delivered');
      const rtoOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'rto');
      const cancelledOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'cancelled');
      
      // Exclude cancelled orders for all Shopify-matching metrics
      const nonCancelledOrders = dayOrders.filter((o: any) => o.status.toLowerCase() !== 'cancelled');
      
      // Total Revenue (Gross Sales) = subtotal_price + total_discounts (line items BEFORE discounts)
      // Using Shopify's exact formula with fallback to sellingPrice for old orders
      const dayRevenue = nonCancelledOrders.reduce((acc: number, o: any) => {
        const subtotalVal = Number(o.subtotalPrice || 0);
        const sellingVal = Number(o.sellingPrice || 0);
        // Use subtotalPrice if > 0, otherwise fall back to sellingPrice
        const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
        const discounts = Number(o.totalDiscounts || 0);
        // Gross = subtotal + discounts (subtotal is AFTER discount, add back discounts for gross)
        return acc + subtotal + discounts;
      }, 0);
      
      // Gross Revenue = subtotal_price + discounts (non-cancelled orders only)
      // Matches Shopify's Gross Sales formula and server-side getOrderKPIsSQL
      const dayNetRevenue = nonCancelledOrders.reduce((acc: number, o: any) => {
        const subtotalVal = Number(o.subtotalPrice || 0);
        const sellingVal = Number(o.sellingPrice || 0);
        const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
        const discounts = Number(o.totalDiscounts || 0);
        return acc + subtotal + discounts;
      }, 0);
      
      // Orders count = non-cancelled only (matches Shopify)
      const dayOrderCount = nonCancelledOrders.length;
      
      const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
        return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
      }, 0);
      const dayLoss = rtoOrders.reduce((acc: number, o: any) => {
        return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
      }, 0);
      const dayAOV = dayOrderCount > 0 
        ? dayNetRevenue / dayOrderCount 
        : 0;
      const dayDeliveryRate = (deliveredOrders.length + rtoOrders.length) > 0
        ? (deliveredOrders.length / (deliveredOrders.length + rtoOrders.length)) * 100
        : 0;
      
      // Profit per order = Net profit / total orders
      const dayNetProfit = dayProfit - dayLoss;
      const dayProfitPerOrder = dayOrderCount > 0 ? dayNetProfit / dayOrderCount : 0;
      
      return {
        date: format(date, 'dd MMM'),
        revenue: dayRevenue,
        netRevenue: dayNetRevenue,
        profit: dayProfit,
        orders: dayOrderCount,
        aov: dayAOV,
        rtoLoss: dayLoss,
        deliveryRate: dayDeliveryRate,
        profitPerOrder: dayProfitPerOrder
      };
    });
  }, [orders, dateRange]);


  if (storeLoading || kpiLoading || !kpiData) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const config = metricConfig[selectedMetric];

  return (
    <div className="space-y-4 p-1" data-testid="dashboard-container">
      {/* COGS Nudge Modal - randomly prompts user to add COGS for popular products */}
      <CogsNudgeModal />
      
      {/* Store Name Nudge Modal - prompts user to name their store if using generic name */}
      <StoreNameNudgeModal stores={stores} />
      
      {/* Onboarding Checklist */}
      <OnboardingChecklist />
      
      {/* Usage-based Pricing Alert */}
      <UsageAlert />
      
      {/* Data Access Limit Banner for non-Pro users */}
      {userPlan !== 'pro' && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-1.5 bg-amber-100 dark:bg-amber-900 rounded-md">
              <CalendarIcon className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
                {bonusDays > 0 ? (
                  <>Viewing last {maxDataDays} days of data <span className="text-amber-600 dark:text-amber-400">({baseDays} plan + {bonusDays} bonus)</span></>
                ) : (
                  <>Viewing last {maxDataDays} days of data</>
                )}
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Upgrade your plan to unlock historical data and deeper insights
              </p>
            </div>
          </div>
          <Link href="/settings">
            <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5">
              <Crown className="h-3.5 w-3.5" />
              Upgrade Plan
            </Button>
          </Link>
        </div>
      )}
      
      {/* Header with Date Selector */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-bold font-display">Dashboard</h1>
            <p className="text-xs text-muted-foreground">Track your store's performance</p>
          </div>
          {syncTimes?.shopify && (
            <span className="text-xs text-muted-foreground hidden sm:inline">
              Last sync: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
            </span>
          )}
        </div>
        
        {/* Shopify-style Date Picker */}
        <ShopifyDatePicker
          value={datePreset}
          onChange={handleDateChange}
          customRange={customDateRange}
          maxDataDays={maxDataDays}
          userPlan={userPlan}
        />
      </div>

      {/* KPI Cards - 8 cards in 2 rows of 4 */}
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-2 lg:grid-cols-4">
        <ClickableKPICard
          metric="netRevenue"
          title="Gross Revenue"
          value={Number(kpiData.grossSales || 0)}
          prefix="₹"
          change={kpiData.comparisons?.grossSalesChange}
          isSelected={selectedMetric === 'netRevenue'}
          onClick={() => setSelectedMetric('netRevenue')}
          color="#6366f1"
          icon={TrendingUp}
        />
        <ClickableKPICard
          metric="profit"
          title={conservativeMode ? "Conservative Profit" : "Net Profit"}
          value={conservativeMode 
            ? Number(kpiData.netProfit) - Number(kpiData.unutilizedCosts || 0)
            : Number(kpiData.netProfit)
          }
          prefix="₹"
          change={kpiData.comparisons?.netProfitChange}
          isSelected={selectedMetric === 'profit'}
          onClick={() => setSelectedMetric('profit')}
          color={conservativeMode ? "#f59e0b" : "#10b981"}
          icon={conservativeMode ? Shield : TrendingUp}
        />
        <ClickableKPICard
          metric="orders"
          title="Orders"
          value={Number(kpiData.totalOrders || 0)}
          change={kpiData.comparisons?.totalOrdersChange}
          isSelected={selectedMetric === 'orders'}
          onClick={() => setSelectedMetric('orders')}
          color="#3b82f6"
          icon={Package}
        />
        <ClickableKPICard
          metric="aov"
          title="Avg Order Value"
          value={Number(kpiData.aov || 0)}
          prefix="₹"
          change={kpiData.comparisons?.aovChange}
          isSelected={selectedMetric === 'aov'}
          onClick={() => setSelectedMetric('aov')}
          color="#f59e0b"
          icon={TrendingUp}
        />
        <ClickableKPICard
          metric="profitPerOrder"
          title="Profit/Order"
          value={Number(kpiData.profitPerOrder || 0)}
          prefix="₹"
          isSelected={selectedMetric === 'profitPerOrder'}
          onClick={() => setSelectedMetric('profitPerOrder')}
          color="#8b5cf6"
          icon={TrendingUp}
        />
        {/* Ad Spend Card */}
        <Card className="bg-gradient-to-br from-blue-50 via-indigo-50 to-blue-100 dark:from-blue-900/40 dark:via-indigo-900/30 dark:to-blue-800/40 border-0 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">Ad Spend</p>
                  {metaConnection?.connected && (
                    <button
                      onClick={() => syncAdsMutation.mutate()}
                      disabled={isSyncingAds || syncAdsMutation.isPending}
                      className="p-0.5 rounded hover:bg-blue-200 dark:hover:bg-blue-700/50 transition-colors"
                      title="Sync ad spend"
                    >
                      <RefreshCw className={cn(
                        "h-2.5 w-2.5 text-blue-500 dark:text-blue-400",
                        (isSyncingAds || syncAdsMutation.isPending) && "animate-spin"
                      )} />
                    </button>
                  )}
                </div>
                <div className="flex items-baseline gap-1">
                  <p className="text-lg font-bold text-blue-900 dark:text-blue-100">
                    ₹<AnimatedNumber value={Number(kpiData.totalAdSpend) || 0} formatter={(n) => formatIndianNumberNoSymbol(n)} />
                  </p>
                  {Number(kpiData.prevActualMetaAdSpend) > 0 && (
                    <span className={cn(
                      "text-[9px] font-semibold",
                      Number(kpiData.actualMetaAdSpend) <= Number(kpiData.prevActualMetaAdSpend) ? "text-emerald-600" : "text-amber-600"
                    )}>
                      {Number(kpiData.actualMetaAdSpend) <= Number(kpiData.prevActualMetaAdSpend) ? '' : '+'}
                      {(((Number(kpiData.actualMetaAdSpend) - Number(kpiData.prevActualMetaAdSpend)) / Number(kpiData.prevActualMetaAdSpend)) * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
                <p className="text-[9px] text-blue-600 dark:text-blue-400 truncate" title={metaConnection?.allAccounts?.map((a: any) => a.name || a.id).join(', ') || metaConnection?.adAccountName || metaConnection?.adAccountId}>
                  {metaConnection?.connected 
                    ? (metaConnection.allAccounts?.length > 1 
                        ? `${metaConnection.allAccounts.length} accounts` 
                        : (metaConnection.adAccountName || metaConnection.adAccountId || "Meta"))
                    : (Number(kpiData.actualMetaAdSpend) > 0 ? "From Meta" : "Manual")}
                </p>
              </div>
              <div className="p-1.5 rounded-full bg-blue-100 dark:bg-blue-800/30">
                <svg className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
              </div>
            </div>
          </CardContent>
        </Card>
        {/* ROAS Card */}
        <Card className="bg-gradient-to-br from-purple-50 via-fuchsia-50 to-purple-100 dark:from-purple-900/40 dark:via-fuchsia-900/30 dark:to-purple-800/40 border-0 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <p className="text-xs text-purple-600 dark:text-purple-400 font-medium">ROAS</p>
                <div className="flex items-baseline gap-1">
                  <p className="text-lg font-bold text-purple-900 dark:text-purple-100">
                    <AnimatedNumber value={Number(kpiData.roas) || 0} decimals={2} formatter={(n) => n.toFixed(2)} />x
                  </p>
                  {Number(kpiData.prevRoas) > 0 && (
                    <span className={cn(
                      "text-[9px] font-semibold",
                      Number(kpiData.roas) >= Number(kpiData.prevRoas) ? "text-emerald-600" : "text-rose-600"
                    )}>
                      {Number(kpiData.roas) >= Number(kpiData.prevRoas) ? '+' : ''}
                      {(((Number(kpiData.roas) - Number(kpiData.prevRoas)) / Number(kpiData.prevRoas)) * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
                <p className="text-[9px] text-purple-600 dark:text-purple-400">
                  {Number(kpiData.actualMetaAdSpend) > 0 ? "From Meta" : "Ad return"}
                </p>
              </div>
              <div className="p-1.5 rounded-full bg-purple-100 dark:bg-purple-800/30">
                <TrendingUp className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
              </div>
            </div>
          </CardContent>
        </Card>
        {/* Cost per Purchase Card */}
        <Card className="bg-gradient-to-br from-rose-50 via-pink-50 to-rose-100 dark:from-rose-900/40 dark:via-pink-900/30 dark:to-rose-800/40 border-0 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">Cost/Purchase</p>
                <div className="flex items-baseline gap-1">
                  <p className="text-lg font-bold text-rose-900 dark:text-rose-100">
                    ₹<AnimatedNumber 
                      value={Number(kpiData.totalOrders) > 0 ? Number(kpiData.totalAdSpend || 0) / Number(kpiData.totalOrders) : 0} 
                      formatter={(n) => n.toFixed(0)} 
                    />
                  </p>
                </div>
                <p className="text-[9px] text-rose-600 dark:text-rose-400">
                  per order
                </p>
              </div>
              <div className="p-1.5 rounded-full bg-rose-100 dark:bg-rose-800/30">
                <Target className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Chart & Profit Breakdown - Side by Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Main Chart Area - Shows Selected Metric (LEFT) */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-semibold" style={{ color: config.color }}>{config.label}</h3>
                <p className="text-xs text-muted-foreground">
                  {dateRange ? `${format(dateRange.from, 'MMM d')} - ${format(dateRange.to, 'MMM d, yyyy')}` : 'All Time'}
                </p>
              </div>
            </div>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id={config.gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={config.color} stopOpacity={0.3}/>
                      <stop offset="95%" stopColor={config.color} stopOpacity={0.05}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis 
                    dataKey="date" 
                    stroke="hsl(var(--muted-foreground))" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <YAxis 
                    stroke="hsl(var(--muted-foreground))" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false} 
                    tickFormatter={(value) => {
                      if (selectedMetric === 'deliveryRate') return `${value}%`;
                      if (selectedMetric === 'orders') return value.toString();
                      return `₹${(value/1000).toFixed(0)}k`;
                    }}
                    tick={{ fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <RechartsTooltip 
                    contentStyle={{ 
                      backgroundColor: 'hsl(var(--card))', 
                      borderColor: 'hsl(var(--border))', 
                      borderRadius: '12px',
                      boxShadow: '0 10px 40px rgba(0,0,0,0.15)'
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600, marginBottom: 4 }}
                    formatter={(value: number) => [config.format(value), config.label]}
                  />
                  <Area 
                    type="monotone" 
                    dataKey={selectedMetric}
                    stroke={config.color}
                    strokeWidth={3}
                    fillOpacity={1} 
                    fill={`url(#${config.gradientId})`}
                    dot={false}
                    activeDot={{ r: 6, strokeWidth: 2, fill: 'white', stroke: config.color }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Profit Breakdown Section (RIGHT) */}
        <Card className="bg-gradient-to-br from-slate-50 to-gray-50 dark:from-slate-900/50 dark:to-gray-900/50 border border-slate-200 dark:border-slate-700">
          <CardHeader className="pb-2 pt-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-700 dark:text-slate-300">Profit Breakdown</CardTitle>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <Shield className={cn("h-3.5 w-3.5", conservativeMode ? "text-amber-500" : "text-muted-foreground")} />
                  <span className={cn("font-medium", conservativeMode ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                    Conservative
                  </span>
                </div>
                <Switch 
                  checked={conservativeMode} 
                  onCheckedChange={setConservativeMode}
                  data-testid="conservative-mode-toggle"
                  className="scale-90"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-1.5 pb-3">
            {/* Gross Sales (matches Shopify - product prices before discounts, excluding taxes) */}
            <div className="flex items-center justify-between py-1.5 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Gross Sales</span>
              </div>
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                ₹<AnimatedNumber value={Number(kpiData.grossSales || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus Discounts */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Discounts</span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.totalDiscounts || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus Cancelled Revenue */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Cancelled Revenue</span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.totalReturns || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Equals Net Sales */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-bold text-xs">=</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Net Sales</span>
              </div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                ₹<AnimatedNumber value={Number(kpiData.netSales || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Plus Taxes (net of returns) */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">+</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Taxes</span>
                {Number(kpiData.taxesReturned || 0) > 0 && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-slate-400 hover:text-slate-600 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[250px] text-center">
                        <p className="text-xs">Net of ₹{formatIndianNumberNoSymbol(Number(kpiData.taxesReturned || 0))} taxes returned</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                ₹<AnimatedNumber value={Number(kpiData.adjustedTax || kpiData.totalTax || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Equals Total Sales (Net Revenue) */}
            <div className="flex items-center justify-between py-1.5 bg-blue-50 dark:bg-blue-900/20 px-2 rounded-md border border-blue-200 dark:border-blue-800">
              <div className="flex items-center gap-2">
                <span className="text-blue-600 dark:text-blue-400 font-bold text-xs">=</span>
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Total Sales</span>
              </div>
              <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                ₹<AnimatedNumber value={Number(kpiData.netRevenue || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus COGS */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">COGS (Delivered)</span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.totalCogs || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus Shipping (Delivered) */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Shipping (Delivered)</span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.deliveredShipping || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus Ads (Delivered) */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">Ads (Delivered)</span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.deliveredAdCost || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Minus RTO Loss */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className="text-rose-600 dark:text-rose-400 font-bold text-xs">−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  RTO Loss
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-slate-400 hover:text-slate-600 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[250px] text-center">
                        <p className="text-xs">Shipping + Ad costs for returned orders. COGS not lost as products return.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </span>
              </div>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                ₹<AnimatedNumber value={Number(kpiData.loss || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Equals Net Profit */}
            <div className="flex items-center justify-between py-2 bg-emerald-50 dark:bg-emerald-900/20 px-2 rounded-md border-2 border-emerald-500 dark:border-emerald-600">
              <div className="flex items-center gap-2">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">=</span>
                <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">Net Profit</span>
              </div>
              <span className={cn(
                "text-sm font-bold",
                Number(kpiData.netProfit || 0) >= 0 
                  ? "text-emerald-700 dark:text-emerald-300" 
                  : "text-red-600 dark:text-red-400"
              )}>
                {Number(kpiData.netProfit || 0) < 0 ? '-' : ''}₹<AnimatedNumber value={Math.abs(Number(kpiData.netProfit || 0))} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Pipeline Costs - shown after Net Profit */}
            <div className="flex items-center justify-between py-1.5 pl-3 border-b border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2">
                <span className={cn(
                  "font-bold text-xs",
                  conservativeMode ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"
                )}>−</span>
                <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  Pipeline Cost
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-slate-400 hover:text-slate-600 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[250px] text-center">
                        <p className="text-xs">Shipping + Ad costs for orders still in transit. COGS not included as products return on RTO.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  {!conservativeMode && <span className="text-[9px] text-amber-500">(not deducted)</span>}
                </span>
              </div>
              <span className={cn(
                "text-xs font-semibold",
                conservativeMode ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"
              )}>
                ₹<AnimatedNumber value={Number(kpiData.unutilizedCosts || 0)} formatter={(n) => formatIndianNumberNoSymbol(n)} />
              </span>
            </div>

            {/* Conservative Profit - only shown when conservative mode is ON */}
            {conservativeMode && (
              <div className="flex items-center justify-between py-2 bg-amber-50 dark:bg-amber-900/20 px-2 rounded-md border-2 border-amber-500 dark:border-amber-600">
                <div className="flex items-center gap-2">
                  <Shield className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                  <span className="text-sm font-bold text-amber-700 dark:text-amber-300">Conservative Profit</span>
                </div>
                <span className={cn(
                  "text-sm font-bold",
                  (Number(kpiData.netProfit || 0) - Number(kpiData.unutilizedCosts || 0)) >= 0 
                    ? "text-amber-700 dark:text-amber-300" 
                    : "text-red-600 dark:text-red-400"
                )}>
                  {(Number(kpiData.netProfit || 0) - Number(kpiData.unutilizedCosts || 0)) < 0 ? '-' : ''}₹<AnimatedNumber value={Math.abs(Number(kpiData.netProfit || 0) - Number(kpiData.unutilizedCosts || 0))} formatter={(n) => formatIndianNumberNoSymbol(n)} />
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Section - Order Status & Quick Stats */}
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {/* Order Status Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-1 pt-3 px-3">
            <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
              <Package className="h-3 w-3 text-blue-500" />
              Order Status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 px-3 pb-3">
            {/* Finalized vs Incomplete Summary */}
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
                <div className="flex items-center gap-1 mb-0.5">
                  <CheckCircle className="h-3 w-3 text-emerald-500" />
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300">Finalized</span>
                </div>
                <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{kpiData.finalized || 0}</p>
              </div>
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                <div className="flex items-center gap-1 mb-0.5">
                  <Clock className="h-3 w-3 text-amber-500" />
                  <span className="text-[10px] text-amber-700 dark:text-amber-300">Incomplete</span>
                </div>
                <p className="text-lg font-bold text-amber-600 dark:text-amber-400">{kpiData.incomplete || 0}</p>
              </div>
            </div>
            
            <div className="flex items-center justify-between p-2 rounded bg-slate-50 dark:bg-slate-700/50">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                <span className="text-xs">Created</span>
              </div>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{kpiData.created || 0}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-cyan-50 dark:bg-cyan-900/20">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-cyan-500" />
                <span className="text-xs">Manifested</span>
              </div>
              <span className="text-xs font-bold text-cyan-600 dark:text-cyan-400">{kpiData.manifested || 0}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-blue-50 dark:bg-blue-900/20">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                <span className="text-xs">In Transit</span>
              </div>
              <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{kpiData.inTransit}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-orange-50 dark:bg-orange-900/20">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                <span className="text-xs">NDR</span>
              </div>
              <span className="text-xs font-bold text-orange-600 dark:text-orange-400">{kpiData.ndr || 0}</span>
            </div>
          </CardContent>
        </Card>

        {/* Delivery Performance */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-1 pt-3 px-3">
            <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
              <Truck className="h-3 w-3 text-emerald-500" />
              Delivery Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 px-3 pb-3">
            <div className="flex items-center justify-between p-2 rounded bg-emerald-50 dark:bg-emerald-900/20">
              <div className="flex items-center gap-1.5">
                <CheckCircle className="h-3 w-3 text-emerald-500" />
                <span className="text-xs">Delivered</span>
              </div>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{kpiData.delivered}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-rose-50 dark:bg-rose-900/20">
              <div className="flex items-center gap-1.5">
                <XCircle className="h-3 w-3 text-rose-500" />
                <span className="text-xs">RTO</span>
              </div>
              <span className="text-xs font-bold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-amber-50 dark:bg-amber-900/20">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="h-3 w-3 text-amber-500" />
                <span className="text-xs">Cancelled</span>
              </div>
              <span className="text-xs font-bold text-amber-600 dark:text-amber-400">{kpiData.cancelled}</span>
            </div>
            <div className="pt-1.5 border-t">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Delivery Rate</span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {(Number(kpiData.deliveryRate) || 0).toFixed(1)}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(Number(kpiData.deliveryRate) || 0, 100)}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Forecast & Runrate */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-1 pt-3 px-3">
            <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
              <TrendingUp className="h-3 w-3 text-violet-500" />
              Forecast & Runrate
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 px-3 pb-3">
            {/* Predicted Profit */}
            {(() => {
              const pendingOrders = (Number(kpiData.manifested) || 0) + (Number(kpiData.inTransit) || 0) + (Number(kpiData.ndr) || 0);
              const deliveryRate = Number(kpiData.deliveryRate) || 0;
              const delivered = Number(kpiData.delivered) || 0;
              const rto = Number(kpiData.rto) || 0;
              const profit = Number(kpiData.profit) || 0;
              const loss = Number(kpiData.loss) || 0;
              const avgProfitPerDelivered = delivered > 0 ? profit / delivered : 0;
              const avgLossPerRTO = rto > 0 ? loss / rto : 0;
              const predictedDelivered = pendingOrders * (deliveryRate / 100);
              const predictedRTO = pendingOrders * ((100 - deliveryRate) / 100);
              const predictedProfit = (predictedDelivered * avgProfitPerDelivered) - (predictedRTO * avgLossPerRTO);
              
              return (
                <div className="flex items-center justify-between p-2 rounded bg-indigo-50 dark:bg-indigo-900/20">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs">Predicted Profit</span>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <Info className="h-2.5 w-2.5 text-indigo-400" />
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[200px]">
                          <p className="text-xs">Expected profit from {pendingOrders} pending orders if {deliveryRate.toFixed(1)}% delivery rate persists</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <span className={cn(
                    "text-xs font-bold",
                    predictedProfit >= 0 ? "text-indigo-600 dark:text-indigo-400" : "text-rose-600 dark:text-rose-400"
                  )}>
                    {predictedProfit >= 0 ? '+' : ''}{formatIndianNumber(predictedProfit)}
                  </span>
                </div>
              );
            })()}
            
            {/* Daily Orders Runrate */}
            <div className="flex items-center justify-between p-2 rounded bg-emerald-50 dark:bg-emerald-900/20">
              <span className="text-xs">Daily Orders</span>
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <AnimatedNumber value={kpiData.dailyOrdersRunRate || 0} formatter={(n) => n.toFixed(1)} />
                </span>
                <span className="text-[9px] text-emerald-600/70 dark:text-emerald-400/70">/day</span>
                {typeof kpiData.comparisons?.dailyOrdersRunRateChange === 'number' && (
                  <span className={cn(
                    "text-[9px] font-semibold",
                    kpiData.comparisons.dailyOrdersRunRateChange >= 0 ? "text-emerald-600" : "text-rose-600"
                  )}>
                    {kpiData.comparisons.dailyOrdersRunRateChange >= 0 ? '+' : ''}{kpiData.comparisons.dailyOrdersRunRateChange.toFixed(0)}%
                  </span>
                )}
              </div>
            </div>
            
            {/* Daily Sales Runrate */}
            <div className="flex items-center justify-between p-2 rounded bg-violet-50 dark:bg-violet-900/20">
              <span className="text-xs">Daily Sales</span>
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-violet-600 dark:text-violet-400">
                  ₹<AnimatedNumber value={kpiData.dailySalesRunRate || 0} formatter={(n) => formatIndianNumberNoSymbol(n)} />
                </span>
                {typeof kpiData.comparisons?.dailySalesRunRateChange === 'number' && (
                  <span className={cn(
                    "text-[9px] font-semibold",
                    kpiData.comparisons.dailySalesRunRateChange >= 0 ? "text-emerald-600" : "text-rose-600"
                  )}>
                    {kpiData.comparisons.dailySalesRunRateChange >= 0 ? '+' : ''}{kpiData.comparisons.dailySalesRunRateChange.toFixed(0)}%
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment Methods Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-1 pt-3 px-3">
            <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
              <CreditCard className="h-3 w-3 text-indigo-500" />
              Payment Methods
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 px-3 pb-3">
            {/* COD */}
            <div className="flex items-center justify-between p-2 rounded bg-orange-50 dark:bg-orange-900/20">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                <span className="text-xs">COD</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{kpiData.codCount || 0}</span>
                <span className="text-xs font-bold text-orange-600 dark:text-orange-400">{kpiData.codPercent || 0}%</span>
              </div>
            </div>
            {/* Prepaid */}
            <div className="flex items-center justify-between p-2 rounded bg-emerald-50 dark:bg-emerald-900/20">
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-xs">Prepaid</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{kpiData.prepaidCount || 0}</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{kpiData.prepaidPercent || 0}%</span>
              </div>
            </div>
            {/* Visual Progress Bar */}
            <div className="pt-1.5 border-t">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] text-muted-foreground">Prepaid Rate</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{kpiData.prepaidPercent || 0}%</span>
              </div>
              <div className="h-2 bg-orange-200 dark:bg-orange-900/40 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(Number(kpiData.prepaidPercent) || 0, 100)}%` }}
                />
              </div>
              <div className="flex justify-between mt-1 text-[9px] text-muted-foreground">
                <span>Prepaid</span>
                <span>COD</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Product & State Performance Cards */}
      <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
        {/* Product Delivery Performance Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="text-xs font-semibold flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-indigo-500" />
                Product Delivery Performance
              </div>
              <div className="flex items-center gap-2">
                {kpiData.productWiseDeliveryAll?.length > 0 && (
                  <>
                    <Select value={productSort} onValueChange={setProductSort}>
                      <SelectTrigger className="h-6 w-[110px] text-[10px]" data-testid="select-product-sort">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="total">Total Orders</SelectItem>
                        <SelectItem value="delivery">Delivery Rate</SelectItem>
                        <SelectItem value="rto">RTO Rate</SelectItem>
                        <SelectItem value="name">Name (A-Z)</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-[9px] font-normal text-muted-foreground">
                      {kpiData.productWiseDeliveryAll.length} products
                    </span>
                  </>
                )}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {kpiData.productWiseDeliveryAll && kpiData.productWiseDeliveryAll.length > 0 ? (
              <ScrollArea className="h-[200px] pr-2">
                <div className="space-y-2">
                  {kpiData.productWiseDeliveryAll.slice().sort((a: any, b: any) => {
                    switch(productSort) {
                      case 'delivery':
                        return (b.deliveryRate || 0) - (a.deliveryRate || 0);
                      case 'rto':
                        return (b.rtoRate || 0) - (a.rtoRate || 0);
                      case 'name':
                        return (a.name || '').localeCompare(b.name || '');
                      default: // 'total'
                        return (b.total || 0) - (a.total || 0);
                    }
                  }).map((product: any, idx: number) => (
                    <div key={product.productId || idx} className="flex items-center gap-2 pr-2">
                      <div className="h-8 w-8 rounded bg-slate-100 dark:bg-slate-700 flex-shrink-0 overflow-hidden">
                        {product.image ? (
                          <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center">
                            <Package className="h-3.5 w-3.5 text-slate-400" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <p className="text-[10px] font-medium truncate pr-1" title={product.name}>
                            {product.name?.length > 18 ? product.name.slice(0, 18) + '...' : product.name}
                          </p>
                          <div className="flex items-center gap-1 flex-shrink-0 text-[8px]">
                            <span className="text-emerald-600 dark:text-emerald-400">{product.delivered}</span>
                            <span className="text-slate-400">/</span>
                            <span className="text-rose-500">{product.rto}</span>
                            <span className="text-slate-400">/</span>
                            <span className="text-slate-600 dark:text-slate-300">{product.total}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 h-1 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden flex">
                            <div 
                              className="h-full bg-emerald-500 transition-all" 
                              style={{ width: `${Math.min(product.deliveryRate || 0, 100)}%` }}
                            />
                            <div 
                              className="h-full bg-rose-500 transition-all" 
                              style={{ width: `${Math.min(product.rtoRate || 0, 100)}%` }}
                            />
                          </div>
                          <span className="text-[8px] font-medium text-emerald-600 dark:text-emerald-400 w-7">{product.deliveryRate?.toFixed(0)}%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <div className="text-center py-6">
                <Package className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">No product data yet</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* State-wise Performance Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="text-xs font-semibold flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-blue-500" />
                State-wise Performance
              </div>
              <div className="flex items-center gap-2">
                {kpiData.stateWiseDeliveryAll?.length > 0 && (
                  <>
                    <Select value={stateSort} onValueChange={setStateSort}>
                      <SelectTrigger className="h-6 w-[110px] text-[10px]" data-testid="select-state-sort">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="total">Total Orders</SelectItem>
                        <SelectItem value="delivery">Delivery Rate</SelectItem>
                        <SelectItem value="rto">RTO Rate</SelectItem>
                        <SelectItem value="name">Name (A-Z)</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-[9px] font-normal text-muted-foreground">
                      {kpiData.stateWiseDeliveryAll.length} states
                    </span>
                  </>
                )}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {kpiData.stateWiseDeliveryAll && kpiData.stateWiseDeliveryAll.length > 0 ? (
              <ScrollArea className="h-[200px] pr-2">
                <div className="space-y-2">
                  {kpiData.stateWiseDeliveryAll.slice().sort((a: any, b: any) => {
                    switch(stateSort) {
                      case 'delivery':
                        return (b.deliveryRate || 0) - (a.deliveryRate || 0);
                      case 'rto':
                        return (b.rtoRate || 0) - (a.rtoRate || 0);
                      case 'name':
                        return (a.state || '').localeCompare(b.state || '');
                      default: // 'total'
                        return (b.total || 0) - (a.total || 0);
                    }
                  }).map((state: any, idx: number) => (
                    <div key={state.state || idx} className="flex items-center gap-2 pr-2">
                      <div className="w-14 flex-shrink-0">
                        <p className="text-[10px] font-medium truncate" title={state.state}>
                          {state.state?.length > 8 ? state.state.slice(0, 8) + '...' : state.state}
                        </p>
                      </div>
                      <div className="flex-1">
                        <div className="h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden flex">
                          <div 
                            className="h-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all" 
                            style={{ width: `${Math.min(state.deliveryRate || 0, 100)}%` }}
                          />
                          <div 
                            className="h-full bg-gradient-to-r from-rose-400 to-rose-500 transition-all" 
                            style={{ width: `${Math.min(state.rtoRate || 0, 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0 text-[8px]">
                        <span className="text-emerald-600 dark:text-emerald-400">{state.delivered}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-rose-500">{state.rto}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-slate-600 dark:text-slate-300">{state.total}</span>
                      </div>
                      <span className="text-[8px] font-medium text-emerald-600 dark:text-emerald-400 w-6">{state.deliveryRate?.toFixed(0)}%</span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <div className="text-center py-6">
                <MapPin className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">No state data yet</p>
                <p className="text-[10px] text-muted-foreground mt-1">Import via CSV with state column</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Courier Performance Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-md">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="text-xs font-semibold flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-amber-500" />
                Courier Performance
              </div>
              <div className="flex items-center gap-2">
                {kpiData.courierWiseDeliveryAll?.length > 0 && (
                  <>
                    <Select value={courierSort} onValueChange={setCourierSort}>
                      <SelectTrigger className="h-6 w-[110px] text-[10px]" data-testid="select-courier-sort">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="total">Total Orders</SelectItem>
                        <SelectItem value="delivery">Delivery Rate</SelectItem>
                        <SelectItem value="rto">RTO Rate</SelectItem>
                        <SelectItem value="name">Name (A-Z)</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-[9px] font-normal text-muted-foreground">
                      {kpiData.courierWiseDeliveryAll.length} couriers
                    </span>
                  </>
                )}
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            {kpiData.courierWiseDeliveryAll && kpiData.courierWiseDeliveryAll.length > 0 ? (
              <ScrollArea className="h-[200px] pr-2">
                <div className="space-y-2">
                  {kpiData.courierWiseDeliveryAll.slice().sort((a: any, b: any) => {
                    switch(courierSort) {
                      case 'delivery':
                        return (b.deliveryRate || 0) - (a.deliveryRate || 0);
                      case 'rto':
                        return (b.rtoRate || 0) - (a.rtoRate || 0);
                      case 'name':
                        return (a.courier || '').localeCompare(b.courier || '');
                      default: // 'total'
                        return (b.total || 0) - (a.total || 0);
                    }
                  }).map((courier: any, idx: number) => (
                    <div key={courier.courier || idx} className="flex items-center gap-2 pr-2">
                      <div className="w-20 flex-shrink-0">
                        <p className="text-[10px] font-medium truncate" title={courier.courier}>
                          {courier.courier?.length > 10 ? courier.courier.slice(0, 10) + '...' : courier.courier}
                        </p>
                      </div>
                      <div className="flex-1">
                        <div className="h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden flex">
                          <div 
                            className="h-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all" 
                            style={{ width: `${Math.min(courier.deliveryRate || 0, 100)}%` }}
                          />
                          <div 
                            className="h-full bg-gradient-to-r from-rose-400 to-rose-500 transition-all" 
                            style={{ width: `${Math.min(courier.rtoRate || 0, 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0 text-[8px]">
                        <span className="text-emerald-600 dark:text-emerald-400">{courier.delivered}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-rose-500">{courier.rto}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-slate-600 dark:text-slate-300">{courier.total}</span>
                      </div>
                      <span className="text-[8px] font-medium text-emerald-600 dark:text-emerald-400 w-6">{courier.deliveryRate?.toFixed(0)}%</span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            ) : (
              <div className="text-center py-6">
                <Truck className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">No courier data yet</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Marketing Wallet Card - Only shows if wallet is enabled */}
      {marketingWallet?.enabled && marketingWallet?.wallet && (
        <Card className="bg-gradient-to-br from-purple-50 via-indigo-50 to-purple-100 dark:from-purple-900/30 dark:via-indigo-900/20 dark:to-purple-800/30 border-0 shadow-md">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="text-sm font-semibold flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-full bg-purple-100 dark:bg-purple-800/40">
                  <Wallet className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                </div>
                <span className="text-purple-800 dark:text-purple-200">Marketing Wallet</span>
              </div>
              <div className="flex items-center gap-2">
                {marketingWallet.wallet.status === 'paused' && (
                  <span className="text-[9px] bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-medium">
                    Low Balance
                  </span>
                )}
                <span className={cn(
                  "text-[9px] px-1.5 py-0.5 rounded font-medium",
                  marketingWallet.wallet.status === 'active' 
                    ? "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                )}>
                  {marketingWallet.wallet.status === 'active' ? 'Active' : 'Paused'}
                </span>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Balance Card */}
              <div className="bg-white dark:bg-slate-800/60 rounded-lg p-3 shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Wallet Balance</span>
                  <CreditCard className="h-3.5 w-3.5 text-purple-500" />
                </div>
                <div className="text-xl font-bold text-purple-700 dark:text-purple-300">
                  ₹{formatIndianNumberNoSymbol(parseFloat(marketingWallet.wallet.balance || "0"))}
                </div>
                {parseFloat(marketingWallet.wallet.balance || "0") < parseFloat(marketingWallet.wallet.minimumFee || "20000") && (
                  <p className="text-[9px] text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    Balance below minimum fee
                  </p>
                )}
              </div>

              {/* Minimum Fee Info */}
              <div className="bg-white dark:bg-slate-800/60 rounded-lg p-3 shadow-sm">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Minimum Monthly Fee</span>
                  <Target className="h-3.5 w-3.5 text-indigo-500" />
                </div>
                <div className="text-lg font-bold text-indigo-700 dark:text-indigo-300">
                  ₹{formatIndianNumberNoSymbol(parseFloat(marketingWallet.wallet.minimumFee || "20000"))}
                </div>
                <p className="text-[9px] text-slate-500 dark:text-slate-400 mt-1">
                  Or % of revenue, whichever is higher
                </p>
              </div>

              {/* Recent Transactions */}
              <div className="bg-white dark:bg-slate-800/60 rounded-lg p-3 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Recent Transactions</span>
                  <History className="h-3.5 w-3.5 text-slate-500" />
                </div>
                {marketingWallet.transactions && marketingWallet.transactions.length > 0 ? (
                  <ScrollArea className="h-[80px]">
                    <div className="space-y-1.5">
                      {marketingWallet.transactions.slice(0, 5).map((tx: any) => (
                        <div key={tx.id} className="flex items-center justify-between text-[10px]">
                          <div className="flex items-center gap-1.5">
                            <div className={cn(
                              "w-1.5 h-1.5 rounded-full",
                              tx.type === 'credit' || tx.type === 'reconciliation_credit' 
                                ? "bg-emerald-500" 
                                : "bg-rose-500"
                            )} />
                            <span className="text-slate-600 dark:text-slate-400 truncate max-w-[100px]" title={tx.description}>
                              {tx.description?.slice(0, 15) || tx.type}
                            </span>
                          </div>
                          <span className={cn(
                            "font-medium",
                            tx.type === 'credit' || tx.type === 'reconciliation_credit'
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}>
                            {tx.type === 'credit' || tx.type === 'reconciliation_credit' ? '+' : '-'}₹{formatIndianNumberNoSymbol(parseFloat(tx.amount || "0"))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                ) : (
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">No transactions yet</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Chat Widget for Dashboard Support */}
      <ChatWidget context="dashboard" />
    </div>
  );
}
