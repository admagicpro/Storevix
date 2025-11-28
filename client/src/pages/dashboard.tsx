import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KPI_DATA, CHART_DATA, MOCK_ORDERS } from "@/lib/mockData";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, ArrowDownRight, Package, Truck, XCircle, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils";

function KPICard({ title, value, icon: Icon, trend, trendValue, type = 'neutral' }: any) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <div className={cn("text-xs flex items-center mt-1", 
          trend === 'up' ? "text-emerald-500" : "text-rose-500"
        )}>
          {trend === 'up' ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
          <span className="font-medium">{trendValue}</span>
          <span className="text-muted-foreground ml-1">vs last month</span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  return (
    <div className="space-y-8">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard 
          title="Total Revenue" 
          value={`$${KPI_DATA.revenue.toLocaleString()}`} 
          icon={DollarSign} 
          trend="up" 
          trendValue="+12.5%" 
        />
        <KPICard 
          title="Total Profit" 
          value={`$${KPI_DATA.profit.toLocaleString()}`} 
          icon={DollarSign} 
          trend="up" 
          trendValue="+8.2%" 
        />
        <KPICard 
          title="Delivered Orders" 
          value={KPI_DATA.delivered} 
          icon={Package} 
          trend="up" 
          trendValue="+4.3%" 
        />
        <KPICard 
          title="RTO Rate" 
          value={`${((KPI_DATA.rto / MOCK_ORDERS.length) * 100).toFixed(1)}%`} 
          icon={Truck} 
          trend="down" 
          trendValue="-1.2%" 
        />
      </div>

      <div className="grid gap-4 md:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Profit Overview</CardTitle>
          </CardHeader>
          <CardContent className="pl-2">
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={CHART_DATA}>
                  <defs>
                    <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                  <XAxis 
                    dataKey="date" 
                    stroke="#888888" 
                    fontSize={12} 
                    tickLine={false} 
                    axisLine={false} 
                  />
                  <YAxis 
                    stroke="#888888" 
                    fontSize={12} 
                    tickLine={false} 
                    axisLine={false} 
                    tickFormatter={(value) => `$${value}`} 
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: 'var(--radius)' }}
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

        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Recent Orders</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {MOCK_ORDERS.slice(0, 5).map((order) => (
                <div key={order.id} className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    <div className="h-10 w-10 rounded-md bg-muted overflow-hidden">
                      <img src={order.items[0].image} alt="" className="h-full w-full object-cover" />
                    </div>
                    <div>
                      <p className="text-sm font-medium leading-none">{order.orderNumber}</p>
                      <p className="text-xs text-muted-foreground mt-1">{order.items[0].name}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={cn("text-sm font-medium", order.profit > 0 ? "text-emerald-600" : "text-rose-600")}>
                      {order.profit > 0 ? '+' : ''}${order.profit}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">{order.status}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
