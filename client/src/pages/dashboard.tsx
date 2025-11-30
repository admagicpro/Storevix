import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, RadialBarChart, RadialBar, Cell, BarChart, Bar } from "recharts";
import { IndianRupee, TrendingUp, TrendingDown, Package, Truck, BarChart3, Loader2, Calendar as CalendarIcon, ShoppingCart, Target, Percent, CircleDollarSign, Clock, Box, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth, subWeeks, startOfWeek, endOfWeek } from "date-fns";
import { useState, useMemo } from "react";
import { DateRange } from "react-day-picker";
import { Link } from "wouter";
import { formatIndianNumber, formatIndianNumberNoSymbol } from "@/lib/formatters";
import { Progress } from "@/components/ui/progress";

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
      return { from: startOfDay(subDays(today, 29)), to: endOfDay(today) };
  }
}

function KPICard({ title, value, subtitle, icon: Icon, color, trend, valueType }: any) {
  const getValueColor = () => {
    if (valueType === 'profit') return 'text-emerald-600 dark:text-emerald-400';
    if (valueType === 'loss') return 'text-rose-600 dark:text-rose-400';
    if (valueType === 'neutral') return 'text-slate-600 dark:text-slate-300';
    if (valueType === 'warning') return 'text-amber-600 dark:text-amber-400';
    return 'text-foreground';
  };

  return (
    <div className="stat-card group" data-testid={`kpi-card-${title.toLowerCase().replace(/\s/g, '-')}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">{title}</p>
          <h3 className={cn("text-xl lg:text-2xl font-bold font-display tracking-tight truncate", getValueColor())}>
            {value}
          </h3>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
          )}
        </div>
        <div className={cn(
          "p-2 rounded-lg flex-shrink-0 ml-2",
          color === 'primary' && "bg-primary/10 text-primary",
          color === 'purple' && "bg-purple-500/10 text-purple-500 dark:text-purple-400",
          color === 'cyan' && "bg-cyan-500/10 text-cyan-500 dark:text-cyan-400",
          color === 'emerald' && "bg-emerald-500/10 text-emerald-500 dark:text-emerald-400",
          color === 'rose' && "bg-rose-500/10 text-rose-500 dark:text-rose-400",
          color === 'amber' && "bg-amber-500/10 text-amber-500 dark:text-amber-400",
          color === 'blue' && "bg-blue-500/10 text-blue-500 dark:text-blue-400",
          color === 'orange' && "bg-orange-500/10 text-orange-500 dark:text-orange-400",
        )}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      {trend !== undefined && (
        <div className={cn(
          "flex items-center text-xs font-medium mt-2",
          trend >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
        )}>
          {trend >= 0 ? <TrendingUp className="h-3 w-3 mr-1" /> : <TrendingDown className="h-3 w-3 mr-1" />}
          <span>{trend >= 0 ? '+' : ''}{trend.toFixed(1)}%</span>
        </div>
      )}
    </div>
  );
}

function ROASGauge({ value }: { value: number }) {
  const percentage = Math.min(value * 10, 100);
  const getColor = () => {
    if (value >= 5) return "#10b981";
    if (value >= 2) return "#f59e0b";
    return "#ef4444";
  };
  
  const data = [{ value: percentage, fill: getColor() }];
  
  return (
    <div className="relative w-full h-20 flex items-center justify-center">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart 
          cx="50%" 
          cy="100%" 
          innerRadius="80%" 
          outerRadius="100%" 
          startAngle={180} 
          endAngle={0}
          data={data}
          barSize={10}
        >
          <RadialBar
            background={{ fill: 'hsl(var(--muted))' }}
            dataKey="value"
            cornerRadius={6}
          />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="absolute bottom-1 text-center">
        <div className="text-lg font-bold" style={{ color: getColor() }}>{value.toFixed(2)}x</div>
        <div className="text-[10px] text-muted-foreground">ROAS</div>
      </div>
    </div>
  );
}

function RateProgressCard({ title, rate, count, total, color, icon: Icon }: any) {
  const colorClasses = {
    emerald: {
      bg: "bg-emerald-500/10",
      icon: "text-emerald-500",
      text: "text-emerald-600 dark:text-emerald-400",
      bar: "bg-emerald-500"
    },
    rose: {
      bg: "bg-rose-500/10",
      icon: "text-rose-500", 
      text: "text-rose-600 dark:text-rose-400",
      bar: "bg-rose-500"
    }
  };
  
  const classes = colorClasses[color as keyof typeof colorClasses] || colorClasses.emerald;
  
  return (
    <Card className="glass-card">
      <CardContent className="pt-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className={cn("p-1.5 rounded-lg", classes.bg)}>
              <Icon className={cn("h-4 w-4", classes.icon)} />
            </div>
            <span className="text-sm font-medium">{title}</span>
          </div>
          <span className={cn("text-lg font-bold", classes.text)}>
            {rate.toFixed(1)}%
          </span>
        </div>
        <div className="space-y-2">
          <div className="h-3 w-full bg-muted rounded-full overflow-hidden">
            <div 
              className={cn("h-full rounded-full transition-all duration-500", classes.bar)}
              style={{ width: `${Math.min(rate, 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{count} orders</span>
            <span>{total > 0 ? `of ${total} finalized` : 'No finalized orders'}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { storeId } = useStoreId();
  const [datePreset, setDatePreset] = useState<DatePreset>('last30days');
  const [customDateRange, setCustomDateRange] = useState<DateRange | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);
  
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
    
    if (!dateRange) {
      const daysToShow = 30;
      const endDate = new Date();
      
      return Array.from({ length: daysToShow }).map((_, i) => {
        const date = subDays(endDate, daysToShow - 1 - i);
        const dateStr = format(date, 'yyyy-MM-dd');
        
        const dayOrders = orders.filter((o: any) => {
          const orderDate = format(new Date(o.orderDate), 'yyyy-MM-dd');
          return orderDate === dateStr;
        });
        
        const deliveredOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'delivered');
        const rtoOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'rto');
        
        const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
          return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
        }, 0);
        
        const dayLoss = rtoOrders.reduce((acc: number, o: any) => {
          return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
        }, 0);
        
        const dayRevenue = deliveredOrders.reduce((acc: number, o: any) => acc + Number(o.sellingPrice || 0), 0);
        
        return {
          date: format(date, 'dd MMM'),
          profit: dayProfit,
          loss: dayLoss,
          revenue: dayRevenue,
          orders: deliveredOrders.length
        };
      });
    }
    
    const daysToShow = Math.min(30, Math.ceil((dateRange.to.getTime() - dateRange.from.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    
    return Array.from({ length: daysToShow }).map((_, i) => {
      const date = subDays(dateRange.to, daysToShow - 1 - i);
      const dateStr = format(date, 'yyyy-MM-dd');
      
      const dayOrders = orders.filter((o: any) => {
        const orderDate = format(new Date(o.orderDate), 'yyyy-MM-dd');
        return orderDate === dateStr;
      });
      
      const deliveredOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'delivered');
      const rtoOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'rto');
      
      const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
        return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
      }, 0);
      
      const dayLoss = rtoOrders.reduce((acc: number, o: any) => {
        return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
      }, 0);
      
      const dayRevenue = deliveredOrders.reduce((acc: number, o: any) => acc + Number(o.sellingPrice || 0), 0);
      
      return {
        date: format(date, 'dd MMM'),
        profit: dayProfit,
        loss: dayLoss,
        revenue: dayRevenue,
        orders: deliveredOrders.length
      };
    });
  }, [orders, dateRange]);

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

  const rtoRate = kpiData.delivered + kpiData.rto > 0 
    ? (kpiData.rto / (kpiData.delivered + kpiData.rto)) * 100 
    : 0;

  const stateWiseDelivery = kpiData.stateWiseDelivery || [];
  const productWiseDelivery = kpiData.productWiseDelivery || [];

  return (
    <div className="space-y-6" data-testid="dashboard-container">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold font-display">Analytics</h1>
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

      {/* Section 1: Financial Overview - Top 4 KPIs */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KPICard 
          title="Total Sales" 
          value={formatIndianNumber(Number(kpiData.totalSales || kpiData.revenue))}
          subtitle={`${kpiData.totalOrders} orders`}
          icon={IndianRupee} 
          color="primary"
          valueType="neutral"
        />
        <KPICard 
          title="Net Profit" 
          value={formatIndianNumber(Number(kpiData.netProfit))}
          subtitle="After all deductions"
          icon={Target} 
          color={Number(kpiData.netProfit) >= 0 ? "emerald" : "rose"}
          valueType={Number(kpiData.netProfit) >= 0 ? "profit" : "loss"}
        />
        <KPICard 
          title="Unutilized Costs" 
          value={formatIndianNumber(Number(kpiData.unutilizedCosts || 0))}
          subtitle="Pending orders"
          icon={Clock} 
          color="amber"
          valueType="warning"
        />
        <KPICard 
          title="Inventory Stuck" 
          value={formatIndianNumber(Number(kpiData.inventoryStuckInCycle || 0))}
          subtitle="COGS in transit"
          icon={Box} 
          color="orange"
          valueType="warning"
        />
      </div>

      {/* Section 2: ROAS & Delivery Rate - Half Width Each */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
        <Card className="glass-card">
          <CardContent className="pt-6 text-center">
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-3">Return on Ad Spend</p>
            <div className={cn(
              "text-3xl font-bold font-display mb-1",
              Number(kpiData.roas) >= 2 ? "text-emerald-600 dark:text-emerald-400" : 
              Number(kpiData.roas) >= 1 ? "text-slate-600 dark:text-slate-300" : 
              "text-rose-600 dark:text-rose-400"
            )}>
              {(Number(kpiData.roas) || 0).toFixed(2)}x
            </div>
            <p className="text-xs text-muted-foreground">
              Ad Spend: {formatIndianNumber(Number(kpiData.totalAdSpend))}
            </p>
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold">Delivery vs RTO</CardTitle>
          </CardHeader>
          <CardContent className="p-3 space-y-2">
            {/* Single Stacked Bar */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium">Order Finalization</span>
                <span className="text-[10px] text-muted-foreground">{kpiData.delivered + kpiData.rto} total</span>
              </div>
              <div className="h-6 w-full bg-muted rounded overflow-hidden flex">
                <div 
                  className="h-full bg-emerald-500 flex items-center justify-center transition-all duration-500"
                  style={{ width: `${Math.min(Number(kpiData.deliveryRate) || 0, 100)}%` }}
                  title={`Delivered: ${(Number(kpiData.deliveryRate) || 0).toFixed(1)}%`}
                >
                  {(Number(kpiData.deliveryRate) || 0) > 25 && (
                    <span className="text-[10px] font-bold text-white">{(Number(kpiData.deliveryRate) || 0).toFixed(0)}%</span>
                  )}
                </div>
                <div 
                  className="h-full bg-rose-500 flex items-center justify-center transition-all duration-500"
                  style={{ width: `${Math.min(rtoRate, 100)}%` }}
                  title={`RTO: ${rtoRate.toFixed(1)}%`}
                >
                  {rtoRate > 25 && (
                    <span className="text-[10px] font-bold text-white">{rtoRate.toFixed(0)}%</span>
                  )}
                </div>
              </div>
            </div>

            {/* Legend and Stats */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="flex items-center gap-1 mb-0.5">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-[10px] text-muted-foreground">Delivered</span>
                </div>
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {(Number(kpiData.deliveryRate) || 0).toFixed(1)}%
                </div>
                <div className="text-[10px] text-muted-foreground">{kpiData.delivered} orders</div>
              </div>
              <div>
                <div className="flex items-center gap-1 mb-0.5">
                  <div className="w-2 h-2 rounded-full bg-rose-500" />
                  <span className="text-[10px] text-muted-foreground">RTO</span>
                </div>
                <div className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {rtoRate.toFixed(1)}%
                </div>
                <div className="text-[10px] text-muted-foreground">{kpiData.rto} orders</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Section 3: Profit Breakdown - Better Utilization */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KPICard 
          title="Total Profit" 
          value={formatIndianNumber(Number(kpiData.profit))}
          subtitle={`${kpiData.delivered} delivered`}
          icon={CircleDollarSign} 
          color="emerald"
          valueType="profit"
        />
        <KPICard 
          title="RTO Loss" 
          value={formatIndianNumber(Number(kpiData.loss))}
          subtitle={`${kpiData.rto} RTO orders`}
          icon={TrendingDown} 
          color="rose"
          valueType="loss"
        />
        <KPICard 
          title="Avg Order Value" 
          value={formatIndianNumber(Number(kpiData.aov))}
          subtitle="Per delivered"
          icon={ShoppingCart} 
          color="purple"
          valueType="neutral"
        />
        <KPICard 
          title="ROAS Multiple" 
          value={`${(Number(kpiData.roas) || 0).toFixed(2)}x`}
          subtitle={`Ad Spend: ${formatIndianNumber(Number(kpiData.totalAdSpend))}`}
          icon={Target} 
          color="cyan"
          valueType={Number(kpiData.roas) >= 2 ? "profit" : Number(kpiData.roas) >= 1 ? "neutral" : "loss"}
        />
      </div>

      {/* Section 4: Charts & Status Overview */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-5">
        <Card className="lg:col-span-3 glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Profit & Revenue Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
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
                    tickFormatter={(value) => `₹${(value/1000).toFixed(0)}k`}
                    tick={{ fill: 'hsl(var(--muted-foreground))' }}
                  />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: 'hsl(var(--card))', 
                      borderColor: 'hsl(var(--border))', 
                      borderRadius: '8px',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                    formatter={(value: number, name: string) => [
                      `₹${value.toLocaleString('en-IN')}`,
                      name === 'profit' ? 'Profit' : 'Revenue'
                    ]}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="revenue" 
                    stroke="hsl(var(--primary))" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorRevenue)"
                  />
                  <Area 
                    type="monotone" 
                    dataKey="profit" 
                    stroke="hsl(142, 76%, 36%)" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorProfit)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <div className="lg:col-span-2 space-y-3">
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold">Order Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-gray-500" />
                  <span>Created</span>
                </div>
                <span className="font-bold text-gray-600 dark:text-gray-400">{kpiData.created || 0}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-cyan-500" />
                  <span>Manifested</span>
                </div>
                <span className="font-bold text-cyan-600 dark:text-cyan-400">{kpiData.manifested || 0}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  <span>In Transit</span>
                </div>
                <span className="font-bold text-blue-600 dark:text-blue-400">{kpiData.inTransit}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                  <span>NDR</span>
                </div>
                <span className="font-bold text-orange-600 dark:text-orange-400">{kpiData.ndr || 0}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>Delivered</span>
                </div>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{kpiData.delivered}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  <span>RTO</span>
                </div>
                <span className="font-bold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span>Cancelled</span>
                </div>
                <span className="font-bold text-amber-600 dark:text-amber-400">{kpiData.cancelled}</span>
              </div>
            </CardContent>
          </Card>

          {/* Profit Breakdown */}
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold">Profit Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex justify-between items-center border-b border-border pb-1.5">
                <span className="text-muted-foreground">Gross Profit</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatIndianNumber(Number(kpiData.profit))}
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-border pb-1.5">
                <span className="text-muted-foreground">RTO Loss</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  -{formatIndianNumber(Number(kpiData.loss))}
                </span>
              </div>
              <div className="flex justify-between items-center border-b border-border pb-1.5">
                <span className="text-muted-foreground">Unutilized</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  -{formatIndianNumber(Number(kpiData.unutilizedCosts || 0))}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1.5">
                <span className="font-semibold">Net Profit</span>
                <span className={cn(
                  "font-bold",
                  Number(kpiData.netProfit) >= 0 
                    ? "text-emerald-600 dark:text-emerald-400" 
                    : "text-rose-600 dark:text-rose-400"
                )}>
                  {formatIndianNumber(Number(kpiData.netProfit))}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Section 5: State-wise & Product-wise Delivery */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              State-wise Delivery Rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            {stateWiseDelivery.length > 0 ? (
              <div className="space-y-3">
                {stateWiseDelivery.map((item: any, index: number) => (
                  <div key={item.state} className="flex items-center gap-3">
                    <div className="w-24 text-sm text-muted-foreground truncate">{item.state}</div>
                    <div className="flex-1 h-6 bg-muted rounded-full overflow-hidden flex">
                      <div 
                        className="h-full bg-emerald-500 flex items-center justify-center text-xs text-white font-medium"
                        style={{ width: `${item.deliveryRate}%` }}
                      >
                        {item.deliveryRate > 15 && `${item.deliveryRate.toFixed(0)}%`}
                      </div>
                      <div 
                        className="h-full bg-rose-500 flex items-center justify-center text-xs text-white font-medium"
                        style={{ width: `${100 - item.deliveryRate}%` }}
                      >
                        {(100 - item.deliveryRate) > 15 && `${(100 - item.deliveryRate).toFixed(0)}%`}
                      </div>
                    </div>
                    <div className="w-12 text-right text-xs text-muted-foreground">{item.total}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No state data available
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" />
              Product-wise Delivery Rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            {productWiseDelivery.length > 0 ? (
              <div className="overflow-y-auto max-h-[500px] pr-2 space-y-2">
                {productWiseDelivery.map((item: any, index: number) => (
                  <div key={item.productId} className="flex items-center gap-2">
                    {/* Product Image */}
                    <div className="flex-shrink-0">
                      {item.imageUrl ? (
                        <img 
                          src={item.imageUrl} 
                          alt={item.name}
                          className="h-8 w-8 rounded object-cover"
                          data-testid={`product-image-${item.productId}`}
                        />
                      ) : (
                        <div className="h-8 w-8 rounded bg-muted flex items-center justify-center text-xs text-muted-foreground">
                          <ShoppingCart className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    
                    {/* Product Name */}
                    <div className="w-28 text-xs text-muted-foreground truncate" title={item.name}>
                      {item.name.length > 15 ? item.name.substring(0, 15) + '...' : item.name}
                    </div>
                    
                    {/* Delivery Bar - Slimmer */}
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden flex">
                      <div 
                        className="h-full bg-emerald-500"
                        style={{ width: `${item.deliveryRate}%` }}
                        data-testid={`delivery-bar-${item.productId}`}
                      />
                      <div 
                        className="h-full bg-rose-500"
                        style={{ width: `${100 - item.deliveryRate}%` }}
                      />
                    </div>
                    
                    {/* Percentage & Total */}
                    <div className="w-16 text-right">
                      <div className="text-xs font-semibold text-muted-foreground">{item.deliveryRate.toFixed(0)}%</div>
                      <div className="text-xs text-muted-foreground">{item.total}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No product data available
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
