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

              <div className="space-y-4">
                {scannedOrder.items.map((item: any, idx: number) => (
                  <div key={idx} className="flex gap-4 p-4 rounded-lg bg-muted/30 border">
                    <div className="h-24 w-24 bg-white rounded-md border p-1">
                      <img src={item.image} alt="" className="h-full w-full object-contain" />
                    </div>
                    <div className="flex-1 space-y-1">
                      <h4 className="font-semibold text-lg">{item.name}</h4>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground">
                        <span className="bg-background px-2 py-1 rounded border">Size: <span className="font-bold text-foreground">{item.variant}</span></span>
                        <span className="bg-background px-2 py-1 rounded border">Qty: <span className="font-bold text-foreground">{item.quantity}</span></span>
                      </div>
                      <p className="text-xs font-mono mt-2 text-muted-foreground">{item.sku}</p>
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
