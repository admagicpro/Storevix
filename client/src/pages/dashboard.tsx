import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { IndianRupee, TrendingUp, TrendingDown, Package, Truck, BarChart3, Loader2, Calendar as CalendarIcon, ShoppingCart, Target, Percent, CircleDollarSign, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { format, subDays, startOfDay, endOfDay, subMonths, startOfMonth, endOfMonth, subWeeks, startOfWeek, endOfWeek } from "date-fns";
import { useState, useMemo } from "react";
import { DateRange } from "react-day-picker";
import { Link } from "wouter";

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

function KPICard({ title, value, subtitle, icon: Icon, color, trend }: any) {
  return (
    <div className="stat-card group" data-testid={`kpi-card-${title.toLowerCase().replace(/\s/g, '-')}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">{title}</p>
          <h3 className="text-xl lg:text-2xl font-bold font-display tracking-tight truncate">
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
      // For "All Time", show last 30 days of data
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
        const cancelledOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'cancelled');
        
        const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
          return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
        }, 0);
        
        const rtoLoss = rtoOrders.reduce((acc: number, o: any) => {
          return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
        }, 0);
        
        const cancelledLoss = cancelledOrders.reduce((acc: number, o: any) => {
          return acc + Number(o.adCost || 0);
        }, 0);
        
        const dayLoss = rtoLoss + cancelledLoss;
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
      
      // Only count delivered orders for profit metrics
      const deliveredOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'delivered');
      const rtoOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'rto');
      const cancelledOrders = dayOrders.filter((o: any) => o.status.toLowerCase() === 'cancelled');
      
      // Profit from delivered orders: selling_price - COGS - shipping_cost - ad_cost
      const dayProfit = deliveredOrders.reduce((acc: number, o: any) => {
        return acc + (Number(o.sellingPrice || 0) - Number(o.cogs || 0) - Number(o.shippingCost || 0) - Number(o.adCost || 0));
      }, 0);
      
      // Loss from RTO: shipping_cost + ad_cost
      const rtoLoss = rtoOrders.reduce((acc: number, o: any) => {
        return acc + Number(o.shippingCost || 0) + Number(o.adCost || 0);
      }, 0);
      
      // Loss from Cancelled: ad_cost only (no shipping cost since order wasn't shipped)
      const cancelledLoss = cancelledOrders.reduce((acc: number, o: any) => {
        return acc + Number(o.adCost || 0);
      }, 0);
      
      const dayLoss = rtoLoss + cancelledLoss;
      
      // Revenue only from delivered orders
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

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-6">
        <KPICard 
          title="Total Sales" 
          value={`₹${Number(kpiData.totalSales || kpiData.revenue).toLocaleString('en-IN')}`}
          subtitle={`${kpiData.totalOrders} total orders`}
          icon={IndianRupee} 
          color="primary"
        />
        <KPICard 
          title="Delivered Revenue" 
          value={`₹${Number(kpiData.deliveredRevenue || kpiData.revenue).toLocaleString('en-IN')}`}
          subtitle={`${kpiData.delivered} delivered orders`}
          icon={TrendingUp} 
          color="emerald"
        />
        <KPICard 
          title="Total Profit" 
          value={`₹${Number(kpiData.profit).toLocaleString('en-IN')}`}
          subtitle="From delivered orders"
          icon={CircleDollarSign} 
          color="blue"
        />
        <KPICard 
          title="RTO Loss" 
          value={`₹${Number(kpiData.loss).toLocaleString('en-IN')}`}
          subtitle={`${kpiData.rto} RTO orders`}
          icon={TrendingDown} 
          color="rose"
        />
        <KPICard 
          title="Unutilized Costs" 
          value={`₹${Number(kpiData.unutilizedCosts || 0).toLocaleString('en-IN')}`}
          subtitle="Pending orders costs"
          icon={Clock} 
          color="amber"
        />
        <KPICard 
          title="Net Profit" 
          value={`₹${Number(kpiData.netProfit).toLocaleString('en-IN')}`}
          subtitle="Profit - Loss - Unutilized"
          icon={Target} 
          color={Number(kpiData.netProfit) >= 0 ? "emerald" : "rose"}
        />
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <KPICard 
          title="Delivery Rate" 
          value={`${Number(kpiData.deliveryRate).toFixed(1)}%`}
          subtitle={`${kpiData.delivered} of ${kpiData.delivered + kpiData.rto} completed`}
          icon={Package} 
          color="emerald"
        />
        <KPICard 
          title="Avg Order Value" 
          value={`₹${Number(kpiData.aov).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          subtitle="Per delivered order"
          icon={ShoppingCart} 
          color="purple"
        />
        <KPICard 
          title="Profit / Delivered" 
          value={`₹${Number(kpiData.profitPerDelivered).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          subtitle="Per delivered order"
          icon={Percent} 
          color="blue"
        />
        <KPICard 
          title="ROAS" 
          value={`${Number(kpiData.roas).toFixed(2)}x`}
          subtitle={`₹${Number(kpiData.totalAdSpend).toLocaleString('en-IN')} ad spend`}
          icon={Target} 
          color="cyan"
        />
        <KPICard 
          title="RTO Rate" 
          value={`${kpiData.rto > 0 ? ((kpiData.rto / (kpiData.delivered + kpiData.rto)) * 100).toFixed(1) : '0.0'}%`}
          subtitle={`${kpiData.rto} RTO orders`}
          icon={Truck} 
          color="rose"
        />
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
        <Card className="lg:col-span-5 glass-card">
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

        <div className="lg:col-span-2 space-y-4">
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Order Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-gray-500" />
                  <span className="text-sm text-muted-foreground">Created</span>
                </div>
                <span className="font-bold text-gray-600 dark:text-gray-400">{kpiData.created || 0}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-cyan-500" />
                  <span className="text-sm text-muted-foreground">Manifested</span>
                </div>
                <span className="font-bold text-cyan-600 dark:text-cyan-400">{kpiData.manifested || 0}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-sm text-muted-foreground">Delivered</span>
                </div>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{kpiData.delivered}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-blue-500" />
                  <span className="text-sm text-muted-foreground">In Transit</span>
                </div>
                <span className="font-bold text-blue-600 dark:text-blue-400">{kpiData.inTransit}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-orange-500" />
                  <span className="text-sm text-muted-foreground">NDR</span>
                </div>
                <span className="font-bold text-orange-600 dark:text-orange-400">{kpiData.ndr || 0}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-rose-500" />
                  <span className="text-sm text-muted-foreground">RTO</span>
                </div>
                <span className="font-bold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-sm text-muted-foreground">Cancelled</span>
                </div>
                <span className="font-bold text-amber-600 dark:text-amber-400">{kpiData.cancelled}</span>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Cost Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between items-center py-1.5 border-b border-border">
                <span className="text-sm text-muted-foreground">Total COGS</span>
                <span className="font-medium">₹{Number(kpiData.totalCogs).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border">
                <span className="text-sm text-muted-foreground">Shipping</span>
                <span className="font-medium">₹{Number(kpiData.totalShipping).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center py-1.5 border-b border-border">
                <span className="text-sm text-muted-foreground">Ad Spend</span>
                <span className="font-medium">₹{Number(kpiData.totalAdSpend).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <span className="text-sm font-medium">Total Loss</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  ₹{Number(kpiData.loss).toLocaleString('en-IN')}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
