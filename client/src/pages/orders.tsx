import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState } from "react";
import { toast } from "sonner";

export default function Orders() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const { data: orders = [] } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId),
    enabled: !!storeId,
  });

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

  const filteredOrders = orders.filter((order: any) => {
    const matchesStatus = statusFilter === "all" || order.status.toLowerCase() === statusFilter;
    const matchesSearch = order.orderNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         order.customer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="text-3xl font-bold tracking-tight font-display">Orders</h2>
        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              type="search" 
              placeholder="Search orders..." 
              className="pl-8"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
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
          <button
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2 gap-2"
            data-testid="button-sync-orders"
          >
            <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            {syncMutation.isPending ? "Syncing..." : "Sync Orders"}
          </button>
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
              {filteredOrders.map((order: any) => (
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
                  <TableCell>{new Date(order.orderDate).toLocaleDateString()}</TableCell>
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
                  <TableCell className="text-right">₹{Number(order.sellingPrice)}</TableCell>
                  <TableCell className="text-right text-muted-foreground text-xs">
                    <div>COGS: ₹{Number(order.cogs)}</div>
                    <div>Ship: ₹{Number(order.shippingCost)}</div>
                    <div>Ad: ₹{Number(order.adCost)}</div>
                  </TableCell>
                  <TableCell className={cn("text-right font-bold", Number(order.profit) > 0 ? "text-emerald-600" : "text-rose-600")}>
                    {Number(order.profit) > 0 ? '+' : ''}₹{Number(order.profit)}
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
