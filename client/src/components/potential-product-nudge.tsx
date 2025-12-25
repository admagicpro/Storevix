import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Package, Rocket, TrendingUp, ArrowRight } from "lucide-react";
import { useStoreId } from "@/lib/store";
import { useLocation } from "wouter";

interface PotentialProduct {
  productId: string;
  name: string;
  image: string;
  totalOrders: number;
  activeDays: number;
  dailyRate: number;
  indicator: string;
  readyToPromote: boolean;
  isAdvertised?: boolean;
}

interface PotentialProductsData {
  metaConnected: boolean;
  products: PotentialProduct[];
  insight: string;
}

export function PotentialProductNudge() {
  const { storeId } = useStoreId();
  const [, setLocation] = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<PotentialProduct | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const { data } = useQuery({
    queryKey: ["/api/analytics/potential-products", storeId, "nudge"],
    queryFn: async () => {
      if (!storeId) return null;
      const res = await fetch(`/api/analytics/potential-products?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json() as Promise<PotentialProductsData>;
    },
    enabled: !!storeId,
    staleTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    if (dismissed || !data?.products) return;
    
    const potentialProducts = data.products.filter(
      p => p.readyToPromote && !p.isAdvertised && p.dailyRate >= 2
    );
    
    if (potentialProducts.length === 0) return;
    
    const sessionKey = `potential_nudge_shown_${storeId}`;
    const alreadyShown = sessionStorage.getItem(sessionKey);
    
    if (alreadyShown) return;
    
    const shouldShow = Math.random() < 0.25;
    
    if (shouldShow) {
      const randomIndex = Math.floor(Math.random() * Math.min(3, potentialProducts.length));
      const product = potentialProducts[randomIndex];
      
      if (product) {
        setTimeout(() => {
          setSelectedProduct(product);
          setIsOpen(true);
          sessionStorage.setItem(sessionKey, "true");
        }, 4000);
      }
    }
  }, [data, storeId, dismissed]);

  const handleDismiss = () => {
    setIsOpen(false);
    setDismissed(true);
    setSelectedProduct(null);
  };

  const handleRemindLater = () => {
    setIsOpen(false);
    setSelectedProduct(null);
  };

  const handleViewDetails = () => {
    setIsOpen(false);
    setLocation("/intelligence/potential");
  };

  if (!selectedProduct) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open) handleRemindLater();
    }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Rocket className="h-5 w-5 text-green-500" />
            Potential Winner Found!
          </DialogTitle>
          <DialogDescription>
            This product is getting organic orders without any ads. Consider promoting it to scale sales.
          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          <div className="flex items-center gap-4 p-4 rounded-lg bg-gradient-to-r from-green-500/10 to-emerald-500/10 border border-green-500/20">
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
              <div className="flex items-center gap-2 mt-2">
                <Badge variant="outline" className="text-xs bg-green-500/10 text-green-600 border-green-500/30">
                  <TrendingUp className="h-3 w-3 mr-1" />
                  {selectedProduct.dailyRate}/day
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {selectedProduct.totalOrders} orders
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-4 p-3 rounded-lg bg-muted/50 text-sm">
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">💡 Tip:</span> Products with organic traction often perform well with paid ads. Consider creating a dedicated campaign or informing your marketing agency about this opportunity.
            </p>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button 
            variant="ghost" 
            onClick={handleDismiss}
            className="sm:order-1 text-muted-foreground"
            data-testid="button-dismiss-potential"
          >
            Don't show again
          </Button>
          <Button 
            variant="outline"
            onClick={handleRemindLater}
            className="sm:order-2"
            data-testid="button-remind-potential"
          >
            Remind Later
          </Button>
          <Button 
            onClick={handleViewDetails}
            className="sm:order-3 bg-green-600 hover:bg-green-700"
            data-testid="button-view-potential"
          >
            View All Potential
            <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
