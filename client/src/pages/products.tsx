import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Save, RefreshCw, Package, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchProducts, updateProductCogs } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState } from "react";
import { toast } from "sonner";

export default function Products() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [editingCogs, setEditingCogs] = useState<Record<number, string>>({});

  const { data: products = [], isLoading } = useQuery({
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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <Loader2 className="h-8 w-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">Loading products...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="products-container">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-2">
          <Package className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold font-display">Products</h1>
          <Badge variant="secondary" className="ml-2">{products.length}</Badge>
        </div>
        <Button 
          onClick={() => syncMutation.mutate()} 
          disabled={syncMutation.isPending}
          variant="outline"
          className="gap-2"
          data-testid="button-sync-products"
        >
          <RefreshCw className={cn("h-4 w-4", syncMutation.isPending && "animate-spin")} />
          {syncMutation.isPending ? "Syncing..." : "Sync Products"}
        </Button>
      </div>

      {missingCogsCount > 0 && (
        <div className="flex items-center gap-3 p-4 rounded-lg bg-amber-500/10 border border-amber-500/20">
          <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0" />
          <p className="text-sm">
            <span className="font-medium">{missingCogsCount} products</span> are missing COGS values. 
            Profit calculations will use fallback average.
          </p>
        </div>
      )}

      <Card className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-semibold">Product</TableHead>
                <TableHead className="font-semibold">SKU</TableHead>
                <TableHead className="font-semibold">Selling Price</TableHead>
                <TableHead className="font-semibold">COGS (Cost Price)</TableHead>
                <TableHead className="font-semibold w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                    No products found. Sync from Shopify to get started.
                  </TableCell>
                </TableRow>
              ) : (
                products.map((product: any) => (
                  <TableRow key={product.id} data-testid={`product-row-${product.id}`}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {product.imageUrl ? (
                          <img 
                            src={product.imageUrl} 
                            alt="" 
                            className="h-10 w-10 rounded-md object-cover bg-muted border border-border" 
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-md bg-muted border border-border flex items-center justify-center">
                            <Package className="h-4 w-4 text-muted-foreground" />
                          </div>
                        )}
                        <span className="text-sm font-medium max-w-[200px] truncate">
                          {product.title}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <code className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                        {product.sku || 'N/A'}
                      </code>
                    </TableCell>
                    <TableCell className="font-medium">
                      ₹{Number(product.price || 0).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell>
                      <Input 
                        className="w-28 h-9" 
                        placeholder="Enter COGS" 
                        type="number"
                        value={editingCogs[product.id] ?? (product.cogs || '')} 
                        onChange={(e) => setEditingCogs({ ...editingCogs, [product.id]: e.target.value })}
                        data-testid={`input-cogs-${product.id}`}
                      />
                    </TableCell>
                    <TableCell>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-9 w-9"
                        onClick={() => updateMutation.mutate({ id: product.id, cogs: editingCogs[product.id] || product.cogs })}
                        disabled={!editingCogs[product.id]}
                        data-testid={`button-save-cogs-${product.id}`}
                      >
                        <Save className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
