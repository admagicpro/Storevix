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
      <DialogContent className="sm:max-w-lg p-0 overflow-hidden">
        <div className="bg-gradient-to-br from-green-500/10 via-emerald-500/5 to-transparent p-6 pb-4">
          <DialogHeader className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center">
                <Rocket className="h-5 w-5 text-green-500" />
              </div>
              <DialogTitle className="text-xl">
                Potential Winner Found!
              </DialogTitle>
            </div>
            <DialogDescription className="text-sm">
              This product is getting organic orders without any ads. Consider promoting it to scale sales.
            </DialogDescription>
          </DialogHeader>
        </div>
        
        <div className="px-6 pb-6">
          <div className="flex gap-4 p-4 rounded-xl bg-card border shadow-sm">
            {selectedProduct.image ? (
              <img 
                src={selectedProduct.image} 
                alt={selectedProduct.name}
                className="h-20 w-20 rounded-lg object-cover shadow-sm flex-shrink-0"
              />
            ) : (
              <div className="h-20 w-20 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                <Package className="h-10 w-10 text-muted-foreground" />
              </div>
            )}
            <div className="flex-1 min-w-0 flex flex-col justify-center">
              <p className="font-semibold text-sm leading-tight line-clamp-2" title={selectedProduct.name}>
                {selectedProduct.name}
              </p>
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <Badge className="text-xs bg-green-500 hover:bg-green-600 text-white">
                  <TrendingUp className="h-3 w-3 mr-1" />
                  {selectedProduct.dailyRate}/day
                </Badge>
                <Badge variant="secondary" className="text-xs">
                  {selectedProduct.totalOrders} orders
                </Badge>
              </div>
            </div>
          </div>

          <div className="mt-4 p-4 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <p className="text-sm text-muted-foreground leading-relaxed">
              <span className="font-semibold text-amber-600 dark:text-amber-400">💡 Tip:</span>{" "}
              Products with organic traction often perform well with paid ads. Consider creating a dedicated campaign.
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-2 mt-6">
            <Button 
              variant="ghost" 
              onClick={handleDismiss}
              className="text-muted-foreground hover:text-foreground"
              data-testid="button-dismiss-potential"
            >
              Don't show again
            </Button>
            <Button 
              variant="outline"
              onClick={handleRemindLater}
              className="flex-1 sm:flex-none"
              data-testid="button-remind-potential"
            >
              Remind Later
            </Button>
            <Button 
              onClick={handleViewDetails}
              className="flex-1 sm:flex-none bg-green-600 hover:bg-green-700"
              data-testid="button-view-potential"
            >
              View All Potential
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
