import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { IndianRupee, ArrowUpRight, ArrowDownRight, Package, Truck, Zap, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { fetchKPIs, fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { format, subDays } from "date-fns";

function KPICard({ title, value, icon: Icon, trend, trendValue }: any) {
  return (
    <div className="stat-card group">
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1">
          <p className="text-sm text-cyan-300/70 font-medium mb-2">{title}</p>
          <h3 className="text-3xl font-bold bg-gradient-to-r from-purple-300 via-pink-300 to-cyan-300 bg-clip-text text-transparent">
            {value}
          </h3>
        </div>
        <div className="p-3 rounded-lg bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-purple-500/30 group-hover:border-purple-500/60 transition-all">
          <Icon className="h-6 w-6 text-purple-400" />
        </div>
      </div>
      <div className={cn("flex items-center text-xs font-semibold", 
        trend === 'up' ? "text-emerald-400" : "text-rose-400"
      )}>
        {trend === 'up' ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
        <span>{trendValue}</span>
        <span className="text-slate-500 ml-1">vs last month</span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { storeId } = useStoreId();
  
  const { data: kpiData } = useQuery({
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

  if (!kpiData) {
    return <div className="flex items-center justify-center h-screen">
      <div className="text-center">
        <Zap className="h-12 w-12 text-purple-400 animate-pulse mx-auto mb-4" />
        <p className="text-purple-300">Loading dashboard...</p>
      </div>
    </div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3 mb-8">
        <Zap className="h-8 w-8 text-purple-400" />
        <h1 className="text-4xl font-bold font-display neon-text">Profit Dashboard</h1>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard 
          title="Total Revenue" 
          value={`₹${Number(kpiData.revenue).toLocaleString()}`} 
          icon={IndianRupee} 
          trend="up" 
          trendValue="+12.5%" 
        />
        <KPICard 
          title="Total Profit" 
          value={`₹${Number(kpiData.profit).toLocaleString()}`} 
          icon={TrendingUp} 
          trend="up" 
          trendValue="+8.2%" 
        />
        <KPICard 
          title="Delivered Orders" 
          value={kpiData.delivered} 
          icon={Package} 
          trend="up" 
          trendValue="+4.3%" 
        />
        <KPICard 
          title="RTO Rate" 
          value={`${((kpiData.rto / orders.length) * 100).toFixed(1)}%`} 
          icon={Truck} 
          trend="down" 
          trendValue="-1.2%" 
        />
      </div>

      <div className="grid gap-4 md:grid-cols-7">
        <div className="col-span-4 glow-card p-6">
          <h2 className="text-xl font-bold mb-6 text-purple-300">Profit Overview</h2>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#a855f7" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(168, 85, 247, 0.2)" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value}`} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'rgba(30, 20, 50, 0.9)', 
                    borderColor: 'rgba(168, 85, 247, 0.5)', 
                    borderRadius: '8px',
                    boxShadow: '0 0 20px rgba(168, 85, 247, 0.3)'
                  }}
                  labelStyle={{ color: '#a78bfa' }}
                />
                <Area 
                  type="monotone" 
                  dataKey="profit" 
                  stroke="#a855f7" 
                  strokeWidth={3}
                  fillOpacity={1} 
                  fill="url(#colorProfit)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="col-span-3 space-y-4">
          <div className="glow-card p-6">
            <h3 className="text-sm font-semibold text-cyan-300 mb-4">Order Status</h3>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-400">Delivered</span>
                <span className="text-lg font-bold text-emerald-400">{kpiData.delivered}</span>
              </div>
              <div className="w-full h-1 bg-slate-700 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400" style={{width: `${Math.min(100, (kpiData.delivered / (orders.length || 1)) * 100)}%`}}></div>
              </div>
            </div>
          </div>

          <div className="glow-card p-6">
            <h3 className="text-sm font-semibold text-cyan-300 mb-4">Metrics</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-300">
                <span>Total Orders</span>
                <span className="font-bold text-purple-400">{orders.length}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>RTO Orders</span>
                <span className="font-bold text-rose-400">{kpiData.rto}</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Cancelled</span>
                <span className="font-bold text-orange-400">{kpiData.cancelled}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
