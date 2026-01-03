import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Save, RefreshCw, Package, Loader2, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchProducts, updateProductCogs } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

export default function Products() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [editingCogs, setEditingCogs] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedIds, setSavedIds] = useState<Set<number>>(new Set());

  // Clear saved state after 2 seconds
  useEffect(() => {
    if (savedIds.size > 0) {
      const timer = setTimeout(() => {
        setSavedIds(new Set());
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [savedIds]);

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products", storeId],
    queryFn: () => fetchProducts(storeId!),
    enabled: !!storeId,
  });

  const { data: syncTimes } = useQuery({
    queryKey: ["syncTimes", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/sync-times?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 30000,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, cogs }: { id: number; cogs: string }) => {
      setSavingId(id);
      return updateProductCogs(id, cogs);
    },
    onSuccess: (_data, variables) => {
      // Immediately show green checkmark
      setSavingId(null);
      setSavedIds(prev => new Set(prev).add(variables.id));
      
      // Clear editing state for this product
      setEditingCogs(prev => {
        const next = { ...prev };
        delete next[variables.id];
        return next;
      });
      
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/inventory-planner", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-delivery", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard", storeId] });
      toast.success("COGS saved!");
      
      // Invalidate orders after delay to allow background recalculation
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
      }, 1500);
    },
    onError: () => {
      setSavingId(null);
      toast.error("Failed to save COGS");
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
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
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
    <div className="space-y-3" data-testid="products-container">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div className="flex items-center gap-1.5">
          <Package className="h-4 w-4 text-primary" />
          <h1 className="text-lg font-bold font-display">Products</h1>
          <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0">{products.length}</Badge>
        </div>
        <div className="flex items-center gap-2">
          {syncTimes?.shopify && (
            <span className="text-[10px] text-muted-foreground hidden sm:inline">
              Last: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
            </span>
          )}
          <Button 
            onClick={() => syncMutation.mutate()} 
            disabled={syncMutation.isPending}
            variant="outline"
            size="sm"
            className="gap-1 h-7 text-xs px-2"
            data-testid="button-sync-products"
          >
            <RefreshCw className={cn("h-3 w-3", syncMutation.isPending && "animate-spin")} />
            <span className="hidden sm:inline">{syncMutation.isPending ? "Syncing..." : "Sync"}</span>
          </Button>
        </div>
      </div>

      {missingCogsCount > 0 && (
        <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
          <AlertCircle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
          <p className="text-[11px]">
            <span className="font-medium">{missingCogsCount} products</span> missing COGS
          </p>
        </div>
      )}

      <Card className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="text-[10px]">
                <TableHead className="font-semibold py-1.5 px-2">Product</TableHead>
                <TableHead className="font-semibold py-1.5 px-2 text-center">Orders</TableHead>
                <TableHead className="font-semibold py-1.5 px-2 hidden sm:table-cell">SKU</TableHead>
                <TableHead className="font-semibold py-1.5 px-2">Price</TableHead>
                <TableHead className="font-semibold py-1.5 px-2">COGS</TableHead>
                <TableHead className="font-semibold py-1.5 px-2 w-8"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-6 text-muted-foreground text-xs">
                    No products. Sync from Shopify.
                  </TableCell>
                </TableRow>
              ) : (
                products.map((product: any) => (
                  <TableRow key={product.id} data-testid={`product-row-${product.id}`} className="text-xs">
                    <TableCell className="py-1 px-2">
                      <div className="flex items-center gap-2">
                        {product.imageUrl ? (
                          <img 
                            src={product.imageUrl} 
                            alt="" 
                            className="h-7 w-7 rounded object-cover bg-muted border border-border/50 flex-shrink-0" 
                          />
                        ) : (
                          <div className="h-7 w-7 rounded bg-muted border border-border/50 flex items-center justify-center flex-shrink-0">
                            <Package className="h-3 w-3 text-muted-foreground" />
                          </div>
                        )}
                        <span className="text-[11px] font-medium max-w-[120px] sm:max-w-[180px] truncate">
                          {product.title}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-1.5 px-2 text-center">
                      <Badge variant={product.orderCount > 0 ? "default" : "secondary"} className="text-[9px] px-1.5 py-0">
                        {product.orderCount || 0}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-1.5 px-2 hidden sm:table-cell">
                      <code className="text-[9px] text-muted-foreground bg-muted px-1 py-0.5 rounded">
                        {product.sku || 'N/A'}
                      </code>
                    </TableCell>
                    <TableCell className="font-medium py-1.5 px-2 text-[11px]">
                      ₹{Number(product.price || 0).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell className="py-1.5 px-2">
                      <Input 
                        className={cn(
                          "w-24 h-6 text-[10px] px-1.5 transition-colors",
                          savedIds.has(product.id) && "border-green-500 bg-green-50 dark:bg-green-950/30"
                        )}
                        placeholder="COGS" 
                        type="number"
                        value={editingCogs[product.id] ?? (product.cogs || '')} 
                        onChange={(e) => setEditingCogs({ ...editingCogs, [product.id]: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && editingCogs[product.id]) {
                            updateMutation.mutate({ id: product.id, cogs: editingCogs[product.id] });
                          }
                        }}
                        data-testid={`input-cogs-${product.id}`}
                      />
                    </TableCell>
                    <TableCell className="py-1.5 px-2">
                      {savedIds.has(product.id) ? (
                        <div className="h-6 w-6 flex items-center justify-center">
                          <Check className="h-4 w-4 text-green-600" />
                        </div>
                      ) : (
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          onClick={() => updateMutation.mutate({ id: product.id, cogs: editingCogs[product.id] || product.cogs })}
                          disabled={!editingCogs[product.id] || savingId === product.id}
                          data-testid={`button-save-cogs-${product.id}`}
                        >
                          {savingId === product.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Save className="h-3 w-3" />
                          )}
                        </Button>
                      )}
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
