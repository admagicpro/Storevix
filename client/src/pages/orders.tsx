import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MOCK_ORDERS } from "@/lib/mockData";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Orders() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="text-3xl font-bold tracking-tight font-display">Orders</h2>
        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input type="search" placeholder="Search orders..." className="pl-8" />
          </div>
          <Select defaultValue="all">
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="delivered">Delivered</SelectItem>
              <SelectItem value="rto">RTO</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Revenue</TableHead>
                <TableHead className="text-right">Costs</TableHead>
                <TableHead className="text-right">Profit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MOCK_ORDERS.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">
                    {order.orderNumber}
                    <div className="text-xs text-muted-foreground">{order.customer}</div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img src={order.items[0].image} alt="" className="h-10 w-10 rounded-md object-cover bg-muted" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium line-clamp-1 w-32">{order.items[0].name}</span>
                        <span className="text-xs text-muted-foreground">
                          {order.items[0].variant} x{order.items[0].quantity}
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{new Date(order.date).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <Badge variant={
                      order.status === 'Delivered' ? 'secondary' : 
                      order.status === 'RTO' ? 'destructive' : 
                      order.status === 'Cancelled' ? 'outline' : 'default'
                    } className={cn(
                      order.status === 'Delivered' && "bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400"
                    )}>
                      {order.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">${order.sellingPrice}</TableCell>
                  <TableCell className="text-right text-muted-foreground text-xs">
                    <div>COGS: ${order.cogs}</div>
                    <div>Ship: ${order.shippingCost}</div>
                    <div>Ad: ${order.adCost}</div>
                  </TableCell>
                  <TableCell className={cn("text-right font-bold", order.profit > 0 ? "text-emerald-600" : "text-rose-600")}>
                    {order.profit > 0 ? '+' : ''}${order.profit}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
