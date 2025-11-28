import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AlertCircle, Save, RefreshCw, Zap } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchProducts, updateProductCogs } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState } from "react";
import { toast } from "sonner";

export default function Products() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [editingCogs, setEditingCogs] = useState<Record<number, string>>({});

  const { data: products = [] } = useQuery({
    queryKey: ["products", storeId],
    queryFn: () => fetchProducts(storeId),
    enabled: !!storeId,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, cogs }: { id: number; cogs: string }) => updateProductCogs(id, cogs),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      toast.success("Product COGS updated");
      setEditingCogs({});
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/sync-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync products");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync products");
    },
  });

  const missingCogsCount = products.filter((p: any) => !p.cogs).length;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-8">
        <div className="flex items-center gap-3">
          <Zap className="h-8 w-8 text-purple-400" />
          <h2 className="text-3xl font-bold font-display text-purple-300">Products</h2>
        </div>
        <Button 
          onClick={() => syncMutation.mutate()} 
          disabled={syncMutation.isPending}
          className="gap-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 border-0"
          data-testid="button-sync-products"
        >
          <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
          {syncMutation.isPending ? "Syncing..." : "Sync Products"}
        </Button>
      </div>

      {missingCogsCount > 0 && (
        <div className="border-l-4 border-orange-500/50 bg-orange-900/20 p-4 rounded-r-lg backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <AlertCircle className="text-orange-400 w-5 h-5" />
            <p className="text-sm text-orange-200">
              <strong>{missingCogsCount} Products</strong> are missing COGS values. Profit calculation will use fallback average.
            </p>
          </div>
        </div>
      )}

      <div className="glow-card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-purple-500/20 hover:bg-slate-900/50">
                <TableHead className="text-purple-300">Product</TableHead>
                <TableHead className="text-purple-300">SKU</TableHead>
                <TableHead className="text-purple-300">Selling Price</TableHead>
                <TableHead className="text-purple-300">COGS (Cost Price)</TableHead>
                <TableHead className="text-purple-300"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product: any) => (
                <TableRow key={product.id} className="border-purple-500/10 hover:bg-slate-900/70 transition-colors">
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img src={product.imageUrl} alt="" className="h-10 w-10 rounded-md object-cover bg-slate-700 border border-purple-500/30" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-purple-200">{product.title}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-slate-400">{product.sku}</TableCell>
                  <TableCell className="text-purple-300 font-semibold">₹{Number(product.price).toLocaleString()}</TableCell>
                  <TableCell>
                    <Input 
                      className="w-32 h-8 bg-slate-900/50 border-purple-500/30 text-slate-200" 
                      placeholder="0.00" 
                      type="number"
                      value={editingCogs[product.id] ?? (product.cogs || '')} 
                      onChange={(e) => setEditingCogs({ ...editingCogs, [product.id]: e.target.value })}
                    />
                  </TableCell>
                  <TableCell>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8 hover:bg-purple-600/30 hover:text-purple-300"
                      onClick={() => updateMutation.mutate({ id: product.id, cogs: editingCogs[product.id] || product.cogs })}
                      disabled={!editingCogs[product.id]}
                    >
                      <Save className="w-4 h-4" />
                    </Button>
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
