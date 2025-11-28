import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AlertCircle, Save, RefreshCw } from "lucide-react";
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
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-bold tracking-tight font-display">Products</h2>
        <Button 
          onClick={() => syncMutation.mutate()} 
          disabled={syncMutation.isPending}
          className="gap-2"
          data-testid="button-sync-products"
        >
          <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
          {syncMutation.isPending ? "Syncing..." : "Sync Products"}
        </Button>
      </div>

      {missingCogsCount > 0 && (
        <Card className="border-orange-200 bg-orange-50 dark:bg-orange-950/20 dark:border-orange-900">
          <CardContent className="flex items-center gap-4 p-4">
            <AlertCircle className="text-orange-600 w-5 h-5" />
            <p className="text-sm text-orange-800 dark:text-orange-200">
              <strong>{missingCogsCount} Products</strong> are missing COGS values. Profit calculation for these products will use the fallback average.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Selling Price</TableHead>
                <TableHead>COGS (Cost Price)</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((product: any) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img src={product.imageUrl} alt="" className="h-10 w-10 rounded-md object-cover bg-muted" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">{product.title}</span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{product.sku}</TableCell>
                  <TableCell>₹{Number(product.price)}</TableCell>
                  <TableCell>
                    <Input 
                      className="w-32 h-8" 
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
                      className="h-8 w-8"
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
        </CardContent>
      </Card>
    </div>
  );
}
