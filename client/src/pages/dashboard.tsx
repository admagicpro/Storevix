import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Switch } from "@/components/ui/switch";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, LineChart } from "recharts";
import { TrendingUp, TrendingDown, Loader2, Calendar as CalendarIcon, ShoppingCart, Package, Truck, AlertTriangle, CheckCircle, XCircle, Clock, LucideIcon, Shield, ChevronDown, Check, ArrowRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth } from "date-fns";
import { useState, useMemo } from "react";
import { DateRange } from "react-day-picker";
import { formatIndianNumber } from "@/lib/formatters";

type DatePreset = 'today' | 'yesterday' | 'last7days' | 'last30days' | 'last90days' | 'last365days' | 'thisMonth' | 'lastMonth' | 'last12months' | 'custom' | 'all';
type MetricType = 'revenue' | 'profit' | 'orders' | 'aov' | 'rtoLoss' | 'deliveryRate';

const datePresets: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7days', label: 'Last 7 days' },
  { value: 'last30days', label: 'Last 30 days' },
  { value: 'last90days', label: 'Last 90 days' },
  { value: 'last365days', label: 'Last 365 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'last12months', label: 'Last 12 months' },
  { value: 'all', label: 'All time' },
];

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
    case 'last90days':
      return { from: startOfDay(subDays(today, 89)), to: endOfDay(today) };
    case 'last365days':
      return { from: startOfDay(subDays(today, 364)), to: endOfDay(today) };
    case 'thisMonth':
      return { from: startOfMonth(today), to: endOfDay(today) };
    case 'lastMonth':
      const lastMonth = subMonths(today, 1);
      return { from: startOfMonth(lastMonth), to: endOfMonth(lastMonth) };
    case 'last12months':
      return { from: startOfDay(subMonths(today, 12)), to: endOfDay(today) };
    default:
      return { from: startOfDay(subDays(today, 29)), to: endOfDay(today) };
  }
}

function getPresetLabel(preset: DatePreset): string {
  const found = datePresets.find(p => p.value === preset);
  return found?.label || 'Custom';
}

const metricConfig: Record<MetricType, { label: string; color: string; gradientId: string; format: (v: number) => string }> = {
  revenue: { 
    label: 'Total Revenue', 
    color: '#8b5cf6', 
    gradientId: 'colorRevenue',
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
  }
};

interface ClickableKPICardProps {
  metric: MetricType;
  title: string;
  value: string;
  change?: number;
  isSelected: boolean;
  onClick: () => void;
  color: string;
  icon: LucideIcon;
}

function ClickableKPICard({ metric, title, value, change, isSelected, onClick, color, icon: Icon }: ClickableKPICardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative p-4 rounded-xl text-left transition-all duration-200 w-full border-2",
        isSelected 
          ? "bg-white dark:bg-slate-800 shadow-lg scale-[1.02]" 
          : "bg-white/50 dark:bg-slate-800/50 hover:bg-white dark:hover:bg-slate-800 hover:shadow-md",
        isSelected ? "border-current" : "border-transparent"
      )}
      style={{ borderColor: isSelected ? color : 'transparent' }}
      data-testid={`kpi-card-${metric}`}
    >
      <div className="flex items-start justify-between mb-2">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <div 
          className="p-1.5 rounded-lg" 
          style={{ backgroundColor: `${color}15` }}
        >
          <Icon className="h-4 w-4" style={{ color }} />
        </div>
      </div>
      <div className="flex items-end gap-2">
        <h3 className="text-2xl font-bold tracking-tight" style={{ color }}>
          {value}
        </h3>
        {change !== undefined && (
          <span className={cn(
            "text-xs font-semibold flex items-center gap-0.5 mb-1",
            change >= 0 ? "text-emerald-600" : "text-rose-600"
          )}>
            {change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {change >= 0 ? '+' : ''}{change.toFixed(1)}%
          </span>
        )}
      </div>
      {isSelected && (
        <div 
          className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-1 rounded-t-full"
          style={{ backgroundColor: color }}
        />
      )}
    </button>
  );
}

export default function Dashboard() {
  const { storeId } = useStoreId();
  const [datePreset, setDatePreset] = useState<DatePreset>('last30days');
  const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<MetricType>('revenue');
  const [conservativeMode, setConservativeMode] = useState(false);
  
  const dateRange = useMemo(() => {
    if (datePreset === 'custom' && customDateRange?.from && customDateRange?.to) {
      return { from: customDateRange.from, to: customDateRange.to };
    }
    return getDateRange(datePreset);
  }, [datePreset, customDateRange]);
  
  const { data: kpiData, isLoading: kpiLoading } = useQuery({
    queryKey: ["kpis", storeId, dateRange ? format(dateRange.from, 'yyyy-MM-dd') : 'all', dateRange ? format(dateRange.to, 'yyyy-MM-dd') : 'all'],
    queryFn: () => dateRange ? fetchKPIs(storeId, format(dateRange.from, 'yyyy-MM-dd'), format(dateRange.to, 'yyyy-MM-dd')) : fetchKPIs(storeId, '1970-01-01', '2099-12-31'),
    enabled: !!storeId,
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId),
    enabled: !!storeId,
  });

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
      
      const dayRevenue = dayOrders.reduce((acc: number, o: any) => acc + Number(o.sellingPrice || 0), 0);
      const dayCancelledRevenue = cancelledOrders.reduce((acc: number, o: any) => acc + Number(o.sellingPrice || 0), 0);
      const dayNetRevenue = dayRevenue - dayCancelledRevenue;
      const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
        return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
      }, 0);
      const dayLoss = rtoOrders.reduce((acc: number, o: any) => {
        return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
      }, 0);
      const dayAOV = dayOrders.length > 0 
        ? dayNetRevenue / dayOrders.length 
        : 0;
      const dayDeliveryRate = (deliveredOrders.length + rtoOrders.length) > 0
        ? (deliveredOrders.length / (deliveredOrders.length + rtoOrders.length)) * 100
        : 0;
      
      return {
        date: format(date, 'dd MMM'),
        revenue: dayRevenue,
        profit: dayProfit,
        orders: dayOrders.length,
        aov: dayAOV,
        rtoLoss: dayLoss,
        deliveryRate: dayDeliveryRate
      };
    });
  }, [orders, dateRange]);


  if (kpiLoading || !kpiData) {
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
    <div className="space-y-6 p-1" data-testid="dashboard-container">
      {/* Header with Date Selector */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Track your store's performance</p>
        </div>
        
        {/* Shopify-style Date Picker */}
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <Button 
              variant="outline" 
              className="gap-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 min-w-[160px] justify-between"
              data-testid="date-picker-trigger"
            >
              <span className="text-sm font-medium">
                {datePreset === 'custom' && customDateRange?.from
                  ? `${format(customDateRange.from, 'MMM d')} - ${customDateRange.to ? format(customDateRange.to, 'MMM d') : '...'}`
                  : getPresetLabel(datePreset)}
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0 shadow-xl border-border/50" align="end" sideOffset={12}>
            <div className="flex bg-background rounded-lg overflow-hidden">
              {/* Left side - Presets */}
              <div className="w-[180px] border-r border-border bg-muted/30 p-3 space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide px-3 py-2">Quick Select</p>
                {datePresets.map((preset) => (
                  <button
                    key={preset.value}
                    onClick={() => {
                      setDatePreset(preset.value);
                      if (preset.value !== 'custom') {
                        setCustomDateRange(undefined);
                        setCalendarOpen(false);
                      }
                    }}
                    className={cn(
                      "w-full text-left px-4 py-2.5 text-sm rounded-lg transition-all flex items-center justify-between",
                      datePreset === preset.value
                        ? "bg-primary text-primary-foreground font-medium shadow-sm"
                        : "hover:bg-muted text-foreground"
                    )}
                  >
                    {preset.label}
                    {datePreset === preset.value && <Check className="h-4 w-4" />}
                  </button>
                ))}
              </div>
              
              {/* Right side - Calendar */}
              <div className="p-6">
                {/* Date inputs */}
                <div className="flex items-center gap-4 mb-6">
                  <div className="flex-1">
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Start Date</label>
                    <Input
                      type="text"
                      value={customDateRange?.from ? format(customDateRange.from, 'MMMM d, yyyy') : (dateRange ? format(dateRange.from, 'MMMM d, yyyy') : '')}
                      readOnly
                      className="text-sm h-10 bg-muted/30 border-border/50"
                      placeholder="Select start date"
                    />
                  </div>
                  <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-5" />
                  <div className="flex-1">
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">End Date</label>
                    <Input
                      type="text"
                      value={customDateRange?.to ? format(customDateRange.to, 'MMMM d, yyyy') : (dateRange ? format(dateRange.to, 'MMMM d, yyyy') : '')}
                      readOnly
                      className="text-sm h-10 bg-muted/30 border-border/50"
                      placeholder="Select end date"
                    />
                  </div>
                </div>
                
                {/* Two-month calendar */}
                <Calendar
                  mode="range"
                  selected={customDateRange || (dateRange ? { from: dateRange.from, to: dateRange.to } : undefined)}
                  onSelect={(range) => {
                    setCustomDateRange(range);
                    if (range?.from && range?.to) {
                      setDatePreset('custom');
                    }
                  }}
                  numberOfMonths={2}
                  defaultMonth={subMonths(new Date(), 1)}
                  className="rounded-lg border-0"
                  classNames={{
                    months: "flex flex-col sm:flex-row space-y-4 sm:space-x-6 sm:space-y-0",
                    month: "space-y-4",
                    caption: "flex justify-center pt-1 relative items-center",
                    caption_label: "text-sm font-semibold",
                    nav: "space-x-1 flex items-center",
                    nav_button: "h-8 w-8 bg-transparent p-0 opacity-50 hover:opacity-100 hover:bg-muted rounded-md",
                    nav_button_previous: "absolute left-1",
                    nav_button_next: "absolute right-1",
                    table: "w-full border-collapse space-y-1",
                    head_row: "flex",
                    head_cell: "text-muted-foreground rounded-md w-10 font-normal text-[0.8rem]",
                    row: "flex w-full mt-2",
                    cell: "h-10 w-10 text-center text-sm p-0 relative focus-within:relative focus-within:z-20",
                    day: "h-10 w-10 p-0 font-normal aria-selected:opacity-100 hover:bg-muted rounded-md transition-colors",
                    day_range_end: "day-range-end",
                    day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                    day_today: "bg-accent text-accent-foreground font-semibold",
                    day_outside: "day-outside text-muted-foreground opacity-50",
                    day_disabled: "text-muted-foreground opacity-50",
                    day_range_middle: "aria-selected:bg-primary/20 aria-selected:text-foreground",
                    day_hidden: "invisible",
                  }}
                />
                
                {/* Footer with buttons */}
                <div className="flex items-center justify-end gap-3 mt-6 pt-5 border-t border-border">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCalendarOpen(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={() => {
                      if (customDateRange?.from && customDateRange?.to) {
                        setDatePreset('custom');
                      }
                      setCalendarOpen(false);
                    }}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* Conservative Mode Toggle */}
      <div className="flex items-center justify-end gap-3 px-1">
        <div className="flex items-center gap-2 text-sm">
          <Shield className={cn("h-4 w-4", conservativeMode ? "text-amber-500" : "text-muted-foreground")} />
          <span className={cn("font-medium", conservativeMode ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
            Conservative Mode
          </span>
        </div>
        <Switch 
          checked={conservativeMode} 
          onCheckedChange={setConservativeMode}
          data-testid="conservative-mode-toggle"
        />
      </div>

      {/* Clickable KPI Cards - Shopify Style */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <ClickableKPICard
          metric="revenue"
          title="Total Revenue"
          value={formatIndianNumber(Number(kpiData.totalSales || kpiData.revenue))}
          isSelected={selectedMetric === 'revenue'}
          onClick={() => setSelectedMetric('revenue')}
          color="#8b5cf6"
          icon={ShoppingCart}
        />
        <ClickableKPICard
          metric="profit"
          title={conservativeMode ? "Conservative Profit" : "Net Profit"}
          value={formatIndianNumber(
            conservativeMode 
              ? Number(kpiData.netProfit) - Number(kpiData.unutilizedCosts || 0)
              : Number(kpiData.netProfit)
          )}
          isSelected={selectedMetric === 'profit'}
          onClick={() => setSelectedMetric('profit')}
          color={conservativeMode ? "#f59e0b" : "#10b981"}
          icon={conservativeMode ? Shield : TrendingUp}
        />
        <ClickableKPICard
          metric="orders"
          title="Orders"
          value={kpiData.totalOrders?.toString() || '0'}
          isSelected={selectedMetric === 'orders'}
          onClick={() => setSelectedMetric('orders')}
          color="#3b82f6"
          icon={Package}
        />
        <ClickableKPICard
          metric="aov"
          title="Avg Order Value"
          value={formatIndianNumber(Number(kpiData.aov))}
          isSelected={selectedMetric === 'aov'}
          onClick={() => setSelectedMetric('aov')}
          color="#f59e0b"
          icon={TrendingUp}
        />
      </div>

      {/* Conservative Mode Info Banner */}
      {conservativeMode && (
        <div className="flex items-center gap-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
          <Shield className="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
          <div className="text-sm">
            <span className="font-medium text-amber-700 dark:text-amber-300">Conservative Mode: </span>
            <span className="text-amber-600 dark:text-amber-400">
              Pipeline costs ({formatIndianNumber(Number(kpiData.unutilizedCosts || 0))}) are deducted from profit. 
              This shows worst-case scenario if all in-transit orders fail.
            </span>
          </div>
        </div>
      )}

      {/* Main Chart Area - Shows Selected Metric */}
      <Card className="bg-white dark:bg-slate-800 border-0 shadow-lg">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-semibold" style={{ color: config.color }}>{config.label}</h3>
              <p className="text-sm text-muted-foreground">
                {dateRange ? `${format(dateRange.from, 'MMM dd, yyyy')} - ${format(dateRange.to, 'MMM dd, yyyy')}` : 'All Time'}
              </p>
            </div>
          </div>
          <div className="h-[320px]">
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
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false}
                  tick={{ fill: 'hsl(var(--muted-foreground))' }}
                />
                <YAxis 
                  stroke="hsl(var(--muted-foreground))" 
                  fontSize={11} 
                  tickLine={false} 
                  axisLine={false} 
                  tickFormatter={(value) => {
                    if (selectedMetric === 'deliveryRate') return `${value}%`;
                    if (selectedMetric === 'orders') return value.toString();
                    return `₹${(value/1000).toFixed(0)}k`;
                  }}
                  tick={{ fill: 'hsl(var(--muted-foreground))' }}
                />
                <Tooltip 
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

      {/* Bottom Section - Order Status & Quick Stats */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
        {/* Order Status Card */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-lg">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Package className="h-4 w-4 text-blue-500" />
              Order Status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-700/50">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-slate-400" />
                <span className="text-sm">Created</span>
              </div>
              <span className="font-bold text-slate-600 dark:text-slate-300">{kpiData.created || 0}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-cyan-50 dark:bg-cyan-900/20">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-cyan-500" />
                <span className="text-sm">Manifested</span>
              </div>
              <span className="font-bold text-cyan-600 dark:text-cyan-400">{kpiData.manifested || 0}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-blue-50 dark:bg-blue-900/20">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                <span className="text-sm">In Transit</span>
              </div>
              <span className="font-bold text-blue-600 dark:text-blue-400">{kpiData.inTransit}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-orange-50 dark:bg-orange-900/20">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-orange-500" />
                <span className="text-sm">NDR</span>
              </div>
              <span className="font-bold text-orange-600 dark:text-orange-400">{kpiData.ndr || 0}</span>
            </div>
          </CardContent>
        </Card>

        {/* Delivery Performance */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-lg">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Truck className="h-4 w-4 text-emerald-500" />
              Delivery Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-emerald-500" />
                <span className="text-sm">Delivered</span>
              </div>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{kpiData.delivered}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20">
              <div className="flex items-center gap-2">
                <XCircle className="h-4 w-4 text-rose-500" />
                <span className="text-sm">RTO</span>
              </div>
              <span className="font-bold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span className="text-sm">Cancelled</span>
              </div>
              <span className="font-bold text-amber-600 dark:text-amber-400">{kpiData.cancelled}</span>
            </div>
            <div className="pt-2 border-t">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Delivery Rate</span>
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {(Number(kpiData.deliveryRate) || 0).toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(Number(kpiData.deliveryRate) || 0, 100)}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Profit Breakdown */}
        <Card className="bg-white dark:bg-slate-800 border-0 shadow-lg">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-violet-500" />
              Profit Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20">
              <span className="text-sm">Gross Profit</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {formatIndianNumber(Number(kpiData.profit))}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-rose-50 dark:bg-rose-900/20">
              <span className="text-sm">RTO Loss</span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                -{formatIndianNumber(Number(kpiData.loss))}
              </span>
            </div>
            {/* Pipeline Costs - Only shown in Conservative Mode */}
            {conservativeMode && (
              <div className="flex items-center justify-between p-3 rounded-lg bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700">
                <div className="flex items-center gap-2">
                  <span className="text-sm">Pipeline Costs</span>
                  <span className="text-xs bg-amber-200 dark:bg-amber-800 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded">Deducted</span>
                </div>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  -{formatIndianNumber(Number(kpiData.unutilizedCosts || 0))}
                </span>
              </div>
            )}
            <div className="pt-3 border-t">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{conservativeMode ? "Conservative Profit" : "Net Profit"}</span>
                  {conservativeMode && <Shield className="h-4 w-4 text-amber-500" />}
                </div>
                <span className={cn(
                  "text-xl font-bold",
                  (conservativeMode 
                    ? Number(kpiData.netProfit) - Number(kpiData.unutilizedCosts || 0)
                    : Number(kpiData.netProfit)) >= 0 
                    ? conservativeMode ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}>
                  {formatIndianNumber(
                    conservativeMode 
                      ? Number(kpiData.netProfit) - Number(kpiData.unutilizedCosts || 0)
                      : Number(kpiData.netProfit)
                  )}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick Action Cards */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <div className="p-4 rounded-xl bg-gradient-to-br from-violet-100 to-purple-200 dark:from-violet-950 dark:to-purple-900">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="h-4 w-4 text-violet-600 dark:text-violet-300" />
            <span className="text-sm font-medium text-violet-700 dark:text-violet-200">Pipeline Costs</span>
          </div>
          <p className="text-2xl font-bold text-violet-900 dark:text-violet-100">{formatIndianNumber(Number(kpiData.unutilizedCosts || 0))}</p>
          <p className="text-xs text-violet-600 dark:text-violet-300 mt-1">Ads+Shipping of incomplete orders</p>
        </div>
        <div className="p-4 rounded-xl bg-gradient-to-br from-blue-100 to-cyan-200 dark:from-blue-950 dark:to-cyan-900">
          <div className="flex items-center gap-2 mb-2">
            <Package className="h-4 w-4 text-blue-600 dark:text-blue-300" />
            <span className="text-sm font-medium text-blue-700 dark:text-blue-200">Inventory Stuck</span>
          </div>
          <p className="text-2xl font-bold text-blue-900 dark:text-blue-100">{formatIndianNumber(Number(kpiData.inventoryStuckInCycle || 0))}</p>
          <p className="text-xs text-blue-600 dark:text-blue-300 mt-1">COGS in transit orders</p>
        </div>
        <div className="p-4 rounded-xl bg-gradient-to-br from-amber-100 to-orange-200 dark:from-amber-950 dark:to-orange-900">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="h-4 w-4 text-amber-600 dark:text-amber-300" />
            <span className="text-sm font-medium text-amber-700 dark:text-amber-200">ROAS</span>
          </div>
          <p className="text-2xl font-bold text-amber-900 dark:text-amber-100">{(Number(kpiData.roas) || 0).toFixed(2)}x</p>
          <p className="text-xs text-amber-600 dark:text-amber-300 mt-1">Return on ad spend</p>
        </div>
        <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-100 to-teal-200 dark:from-emerald-950 dark:to-teal-900">
          <div className="flex items-center gap-2 mb-2">
            <ShoppingCart className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
            <span className="text-sm font-medium text-emerald-700 dark:text-emerald-200">Total Ad Spend</span>
          </div>
          <p className="text-2xl font-bold text-emerald-900 dark:text-emerald-100">{formatIndianNumber(Number(kpiData.totalAdSpend))}</p>
          <p className="text-xs text-emerald-600 dark:text-emerald-300 mt-1">Marketing investment</p>
        </div>
      </div>
    </div>
  );
}
