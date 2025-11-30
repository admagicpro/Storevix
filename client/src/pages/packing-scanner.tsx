import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScanLine, Check, PackageCheck, Camera, X, AlertCircle } from "lucide-react";
import { useState, useEffect } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrderByOrderId, createPackingLog } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { toast } from "sonner";

export default function PackingScanner() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [orderId, setOrderId] = useState("");
  const [scannedOrderId, setScannedOrderId] = useState("");
  const [isScanning, setIsScanning] = useState(false);

  const { data: scannedOrder, refetch } = useQuery({
    queryKey: ["scannedOrder", storeId, scannedOrderId],
    queryFn: () => fetchOrderByOrderId(storeId, scannedOrderId),
    enabled: !!storeId && !!scannedOrderId,
  });

  const packMutation = useMutation({
    mutationFn: (orderId: number) => createPackingLog(orderId, "Scanner"),
    onSuccess: () => {
      toast.success("Order marked as packed");
      setScannedOrderId("");
      setOrderId("");
    },
  });

  useEffect(() => {
    if (isScanning) {
      const scanner = new Html5QrcodeScanner(
        "reader",
        { 
          fps: 10, 
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0
        },
        false
      );

      scanner.render(
        (decodedText) => {
          setOrderId(decodedText);
          setScannedOrderId(decodedText);
          setIsScanning(false);
          scanner.clear();
        },
        (errorMessage) => {
          // parse error, ignore it.
        }
      );

      return () => {
        scanner.clear().catch(error => console.error("Failed to clear html5-qrcode scanner. ", error));
      };
    }
  }, [isScanning]);

  const handleManualScan = (e: React.FormEvent) => {
    e.preventDefault();
    setScannedOrderId(orderId);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold tracking-tight font-display">Packing Scanner</h2>
        <p className="text-muted-foreground">Scan order barcode or enter order ID to verify items.</p>
      </div>

      <Card className="overflow-hidden border-2 border-primary/20 shadow-lg">
        <CardContent className="p-8 space-y-8">
          {isScanning ? (
            <div className="space-y-4">
              <div id="reader" className="overflow-hidden rounded-lg border bg-black"></div>
              <Button 
                variant="outline" 
                className="w-full" 
                onClick={() => setIsScanning(false)}
              >
                <X className="w-4 h-4 mr-2" />
                Stop Camera Scan
              </Button>
            </div>
          ) : (
            <form onSubmit={handleManualScan} className="flex flex-col gap-4">
               <div className="flex gap-4">
                 <div className="relative flex-1">
                   <ScanLine className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
                   <Input 
                     autoFocus
                     placeholder="Scan Barcode / Order ID (e.g., ord_1000)" 
                     className="pl-10 h-12 text-lg"
                     value={orderId}
                     onChange={(e) => setOrderId(e.target.value)}
                   />
                 </div>
                 <Button type="submit" size="lg" className="h-12 px-8">Scan</Button>
               </div>
               
               <div className="relative">
                 <div className="absolute inset-0 flex items-center">
                   <span className="w-full border-t" />
                 </div>
                 <div className="relative flex justify-center text-xs uppercase">
                   <span className="bg-card px-2 text-muted-foreground">Or</span>
                 </div>
               </div>

               <Button 
                 type="button" 
                 variant="secondary" 
                 size="lg" 
                 className="h-12 w-full gap-2"
                 onClick={() => {
                    setScannedOrderId("");
                    setIsScanning(true);
                 }}
               >
                 <Camera className="w-5 h-5" />
                 Scan with Camera
               </Button>
            </form>
          )}

          {scannedOrder && !isScanning && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pt-4 border-t">
              <div className="flex items-center justify-between pb-4 border-b">
                 <div>
                   <h3 className="text-2xl font-bold">{scannedOrder.orderNumber}</h3>
                   <p className="text-muted-foreground">{scannedOrder.customer}</p>
                 </div>
                 <Badge variant={scannedOrder.paymentMethod === 'COD' ? "destructive" : "secondary"} className="text-lg px-4 py-1">
                   {scannedOrder.paymentMethod}
                 </Badge>
              </div>

              {/* Product Thumbnails Gallery */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-primary/5 via-purple-500/5 to-pink-500/5 border-2 border-primary/20">
                <div className="flex items-center gap-2 mb-3">
                  <PackageCheck className="h-5 w-5 text-primary" />
                  <span className="font-semibold text-sm">
                    {scannedOrder.items.length} {scannedOrder.items.length === 1 ? 'Product' : 'Products'} to Pack
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 justify-center">
                  {scannedOrder.items.map((item: any, idx: number) => (
                    <div 
                      key={idx} 
                      className="relative group"
                      title={`${item.name} - ${item.variant} (Qty: ${item.quantity})`}
                    >
                      <div className="h-20 w-20 sm:h-24 sm:w-24 bg-white rounded-xl border-2 border-border shadow-md p-1.5 transition-transform hover:scale-105 hover:shadow-lg">
                        <img 
                          src={item.image || '/placeholder-product.png'} 
                          alt={item.name} 
                          className="h-full w-full object-contain rounded-lg"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23888" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
                          }}
                        />
                      </div>
                      {item.quantity > 1 && (
                        <div className="absolute -top-2 -right-2 h-6 w-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold shadow-md">
                          {item.quantity}
                        </div>
                      )}
                      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-background/90 backdrop-blur-sm rounded text-[10px] font-medium border shadow-sm truncate max-w-[90px]">
                        {item.variant || 'Default'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Detailed Item List */}
              <div className="space-y-3">
                <h4 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Item Details</h4>
                {scannedOrder.items.map((item: any, idx: number) => (
                  <div key={idx} className="flex gap-4 p-4 rounded-lg bg-muted/30 border">
                    <div className="h-16 w-16 bg-white rounded-md border p-1 flex-shrink-0">
                      <img 
                        src={item.image || '/placeholder-product.png'} 
                        alt={item.name} 
                        className="h-full w-full object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23888" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
                        }}
                      />
                    </div>
                    <div className="flex-1 space-y-1 min-w-0">
                      <h4 className="font-semibold text-base truncate">{item.name}</h4>
                      <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                        <span className="bg-background px-2 py-0.5 rounded border text-xs">Size: <span className="font-bold text-foreground">{item.variant || 'Default'}</span></span>
                        <span className="bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20 text-xs font-bold">Qty: {item.quantity}</span>
                      </div>
                      <p className="text-[10px] font-mono text-muted-foreground truncate">{item.sku}</p>
                    </div>
                  </div>
                ))}
              </div>

              <Button 
                className="w-full h-14 text-lg bg-emerald-600 hover:bg-emerald-700 gap-2"
                onClick={() => packMutation.mutate(scannedOrder.id)}
                disabled={packMutation.isPending}
              >
                <Check className="w-6 h-6" />
                {packMutation.isPending ? "Marking..." : "Mark as Packed"}
              </Button>
            </div>
          )}

          {!scannedOrder && !isScanning && scannedOrderId && (
            <div className="py-8 text-center text-muted-foreground">
               <AlertCircle className="w-16 h-16 mx-auto mb-4 text-destructive" />
               <p className="font-medium">Order not found</p>
               <p className="text-sm">Please check the order ID and try again</p>
            </div>
          )}

          {!scannedOrder && !isScanning && !scannedOrderId && (
            <div className="py-8 text-center text-muted-foreground">
               <PackageCheck className="w-16 h-16 mx-auto mb-4 opacity-20" />
               <p>Ready to scan</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
