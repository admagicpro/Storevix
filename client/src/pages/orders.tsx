import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, RefreshCw, Zap } from "lucide-react";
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
    const matchesSearch = order.orderNumber.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div className="flex items-center gap-3">
          <Zap className="h-8 w-8 text-purple-400" />
          <h2 className="text-3xl font-bold font-display text-purple-300">Orders</h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-purple-400/50" />
            <Input 
              type="search" 
              placeholder="Search orders..." 
              className="pl-8 bg-slate-900/50 border-purple-500/30 text-slate-200 placeholder-slate-500"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] bg-slate-900/50 border-purple-500/30">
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
            className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-purple-500/50 bg-gradient-to-r from-purple-600/30 to-pink-600/30 hover:border-purple-500 hover:from-purple-600/50 hover:to-pink-600/50 h-10 px-4 py-2 gap-2"
            data-testid="button-sync-orders"
          >
            <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
            {syncMutation.isPending ? "Syncing..." : "Sync"}
          </button>
        </div>
      </div>

      <div className="glow-card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-purple-500/20 hover:bg-slate-900/50">
                <TableHead className="text-purple-300">Order</TableHead>
                <TableHead className="text-purple-300">Product</TableHead>
                <TableHead className="text-purple-300">Date</TableHead>
                <TableHead className="text-purple-300">Status</TableHead>
                <TableHead className="text-right text-purple-300">Revenue</TableHead>
                <TableHead className="text-right text-purple-300">Costs</TableHead>
                <TableHead className="text-right text-purple-300">Profit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.map((order: any) => (
                <TableRow key={order.id} className="border-purple-500/10 hover:bg-slate-900/70 transition-colors">
                  <TableCell className="font-medium text-purple-200">
                    {order.orderNumber}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img src={order.items[0]?.image} alt="" className="h-10 w-10 rounded-md object-cover bg-slate-700 border border-purple-500/30" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium line-clamp-1 w-32">{order.items[0]?.name}</span>
                        <span className="text-xs text-slate-400">
                          {order.items[0]?.variant} x{order.items[0]?.quantity}
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-slate-300">{new Date(order.orderDate).toLocaleDateString()}</TableCell>
                  <TableCell>
                    <Badge className={cn(
                      order.status === 'Delivered' && "bg-emerald-900/50 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-900/70",
                      order.status === 'RTO' && "bg-rose-900/50 text-rose-300 border border-rose-500/50 hover:bg-rose-900/70",
                      order.status === 'Cancelled' && "bg-slate-700 text-slate-300 border border-slate-600 hover:bg-slate-600"
                    )}>
                      {order.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-purple-300 font-semibold">₹{Number(order.sellingPrice).toLocaleString()}</TableCell>
                  <TableCell className="text-right text-xs space-y-1">
                    <div className="text-cyan-300">COGS: ₹{Number(order.cogs).toLocaleString()}</div>
                    <div className="text-blue-300">Ship: ₹{Number(order.shippingCost).toLocaleString()}</div>
                    <div className="text-slate-400">Ad: ₹{Number(order.adCost).toLocaleString()}</div>
                  </TableCell>
                  <TableCell className={cn("text-right font-bold", Number(order.profit) > 0 ? "text-emerald-400" : "text-rose-400")}>
                    {Number(order.profit) > 0 ? '+' : ''}₹{Number(order.profit).toLocaleString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
