import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Package, X, IndianRupee } from "lucide-react";
import { toast } from "sonner";
import { useStoreId } from "@/lib/store";
import { updateProductCogs } from "@/lib/api";

interface ProductMissingCogs {
  id: number;
  productId: string;
  name: string;
  image: string;
  price: string;
  orderCount: number;
}

export function CogsNudgeModal() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<ProductMissingCogs | null>(null);
  const [cogsValue, setCogsValue] = useState("");
  const [dismissed, setDismissed] = useState(false);

  const { data: missingCogsProducts } = useQuery({
    queryKey: ["/api/analytics/products-missing-cogs", storeId],
    queryFn: async () => {
      if (!storeId) return [];
      const res = await fetch(`/api/analytics/products-missing-cogs?storeId=${storeId}`);
      if (!res.ok) return [];
      return res.json() as Promise<ProductMissingCogs[]>;
    },
    enabled: !!storeId,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (dismissed || !missingCogsProducts || missingCogsProducts.length === 0) return;
    
    const sessionKey = `cogs_nudge_shown_${storeId}`;
    const alreadyShown = sessionStorage.getItem(sessionKey);
    
    if (alreadyShown) return;
    
    const shouldShow = Math.random() < 0.3;
    
    if (shouldShow) {
      const randomIndex = Math.floor(Math.random() * Math.min(5, missingCogsProducts.length));
      const product = missingCogsProducts[randomIndex];
      
      if (product) {
        setTimeout(() => {
          setSelectedProduct(product);
          setIsOpen(true);
          sessionStorage.setItem(sessionKey, "true");
        }, 2000);
      }
    }
  }, [missingCogsProducts, storeId, dismissed]);

  const updateCogsMutation = useMutation({
    mutationFn: ({ id, cogs }: { id: number; cogs: string }) => {
      const numVal = parseFloat(cogs);
      if (isNaN(numVal) || numVal < 0) {
        throw new Error("Please enter a valid cost");
      }
      return updateProductCogs(id, cogs);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/products-missing-cogs", storeId] });
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/inventory-planner", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-delivery", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/analytics/product-performance", storeId] });
      queryClient.invalidateQueries({ queryKey: ["/api/products", storeId] });
      toast.success("Cost saved! This helps calculate accurate profit.");
      setIsOpen(false);
      setSelectedProduct(null);
      setCogsValue("");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to save cost");
    }
  });

  const handleSave = () => {
    if (!selectedProduct || !cogsValue) return;
    updateCogsMutation.mutate({ id: selectedProduct.id, cogs: cogsValue });
  };

  const handleSkip = () => {
    setIsOpen(false);
    setDismissed(true);
    setSelectedProduct(null);
    setCogsValue("");
  };

  if (!selectedProduct) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open) handleSkip();
    }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IndianRupee className="h-5 w-5 text-primary" />
            Quick Cost Update
          </DialogTitle>
          <DialogDescription>
            Help us calculate accurate profit by adding the cost for this popular product.
          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          <div className="flex items-center gap-4 p-4 rounded-lg bg-muted/50 border">
            {selectedProduct.image ? (
              <img 
                src={selectedProduct.image} 
                alt={selectedProduct.name}
                className="h-16 w-16 rounded-lg object-cover shadow-sm"
              />
            ) : (
              <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center">
                <Package className="h-8 w-8 text-muted-foreground" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm truncate" title={selectedProduct.name}>
                {selectedProduct.name}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Selling Price: ₹{selectedProduct.price}
              </p>
              <p className="text-xs text-green-600 dark:text-green-400 mt-0.5">
                {selectedProduct.orderCount} orders in last 30 days
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <label className="text-sm font-medium">
              What's your cost for this product?
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">₹</span>
              <Input
                type="number"
                placeholder="Enter cost (COGS)"
                value={cogsValue}
                onChange={(e) => setCogsValue(e.target.value)}
                className="pl-7"
                data-testid="input-cogs-nudge"
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Include manufacturing, packaging, and any other direct costs.
            </p>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button 
            variant="outline" 
            onClick={handleSkip}
            className="sm:order-1"
            data-testid="button-skip-cogs"
          >
            Skip for now
          </Button>
          <Button 
            onClick={handleSave}
            disabled={!cogsValue || updateCogsMutation.isPending}
            className="sm:order-2"
            data-testid="button-save-cogs"
          >
            {updateCogsMutation.isPending ? "Saving..." : "Save Cost"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
