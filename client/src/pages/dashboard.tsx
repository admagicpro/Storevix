import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { IndianRupee, TrendingUp, TrendingDown, Package, Truck, BarChart3, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { format, subDays } from "date-fns";

function KPICard({ title, value, icon: Icon, trend, trendValue, color }: any) {
  const isPositive = trend === 'up';
  
  return (
    <div className="stat-card group" data-testid={`kpi-card-${title.toLowerCase().replace(/\s/g, '-')}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm text-muted-foreground font-medium mb-1">{title}</p>
          <h3 className="text-2xl font-bold font-display tracking-tight">
            {value}
          </h3>
        </div>
        <div className={cn(
          "p-2.5 rounded-lg transition-colors",
          color === 'purple' && "bg-purple-500/10 text-purple-500 dark:text-purple-400",
          color === 'cyan' && "bg-cyan-500/10 text-cyan-500 dark:text-cyan-400",
          color === 'emerald' && "bg-emerald-500/10 text-emerald-500 dark:text-emerald-400",
          color === 'rose' && "bg-rose-500/10 text-rose-500 dark:text-rose-400",
        )}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <div className={cn(
        "flex items-center text-xs font-medium mt-3",
        isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
      )}>
        {isPositive ? <TrendingUp className="h-3.5 w-3.5 mr-1" /> : <TrendingDown className="h-3.5 w-3.5 mr-1" />}
        <span>{trendValue}</span>
        <span className="text-muted-foreground ml-1.5">vs last month</span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { storeId } = useStoreId();
  
  const { data: kpiData, isLoading: kpiLoading } = useQuery({
    queryKey: ["kpis", storeId],
    queryFn: () => fetchKPIs(storeId),
    enabled: !!storeId,
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId),
    enabled: !!storeId,
  });

  const chartData = Array.from({ length: 30 }).map((_, i) => {
    const date = subDays(new Date(), 29 - i);
    return {
      date: format(date, 'MMM dd'),
      profit: Math.floor(Math.random() * 5000) - 1000,
      orders: Math.floor(Math.random() * 20)
    };
  });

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

  const rtoRate = orders.length > 0 ? ((kpiData.rto / orders.length) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-6" data-testid="dashboard-container">
      <div className="flex items-center gap-2">
        <BarChart3 className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold font-display gradient-text">Profit Dashboard</h1>
      </div>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard 
          title="Total Revenue" 
          value={`₹${Number(kpiData.revenue).toLocaleString('en-IN')}`} 
          icon={IndianRupee} 
          trend="up" 
          trendValue="+12.5%"
          color="purple"
        />
        <KPICard 
          title="Total Profit" 
          value={`₹${Number(kpiData.profit).toLocaleString('en-IN')}`} 
          icon={TrendingUp} 
          trend="up" 
          trendValue="+8.2%"
          color="cyan"
        />
        <KPICard 
          title="Delivered Orders" 
          value={kpiData.delivered.toString()} 
          icon={Package} 
          trend="up" 
          trendValue="+4.3%"
          color="emerald"
        />
        <KPICard 
          title="RTO Rate" 
          value={`${rtoRate}%`} 
          icon={Truck} 
          trend="down" 
          trendValue="-1.2%"
          color="rose"
        />
      </div>

      <div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
        <Card className="lg:col-span-4 glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Profit Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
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
                    tickFormatter={(value) => `₹${value}`}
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
                  />
                  <Area 
                    type="monotone" 
                    dataKey="profit" 
                    stroke="hsl(var(--primary))" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#colorProfit)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <div className="lg:col-span-3 space-y-4">
          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Order Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Delivered</span>
                  <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{kpiData.delivered}</span>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full transition-all duration-500" 
                    style={{width: `${Math.min(100, (kpiData.delivered / (orders.length || 1)) * 100)}%`}}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">RTO</span>
                  <span className="text-lg font-bold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-rose-500 to-orange-500 rounded-full transition-all duration-500" 
                    style={{width: `${Math.min(100, (kpiData.rto / (orders.length || 1)) * 100)}%`}}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Quick Stats</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex justify-between items-center py-2 border-b border-border">
                  <span className="text-sm text-muted-foreground">Total Orders</span>
                  <span className="font-semibold">{orders.length}</span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-border">
                  <span className="text-sm text-muted-foreground">RTO Orders</span>
                  <span className="font-semibold text-rose-600 dark:text-rose-400">{kpiData.rto}</span>
                </div>
                <div className="flex justify-between items-center py-2">
                  <span className="text-sm text-muted-foreground">Cancelled</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">{kpiData.cancelled}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
