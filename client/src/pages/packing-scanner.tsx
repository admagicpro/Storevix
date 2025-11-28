import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScanLine, Check, PackageCheck } from "lucide-react";
import { MOCK_ORDERS } from "@/lib/mockData";
import { useState } from "react";

export default function PackingScanner() {
  const [orderId, setOrderId] = useState("");
  const [scannedOrder, setScannedOrder] = useState<typeof MOCK_ORDERS[0] | null>(null);

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    // Mock scan logic
    const order = MOCK_ORDERS.find(o => o.orderNumber.includes(orderId) || o.id.includes(orderId));
    if (order) {
      setScannedOrder(order);
    }
    setOrderId("");
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold tracking-tight font-display">Packing Scanner</h2>
        <p className="text-muted-foreground">Scan order barcode or enter order ID to verify items.</p>
      </div>

      <Card className="overflow-hidden border-2 border-primary/20 shadow-lg">
        <CardContent className="p-8 space-y-8">
          <form onSubmit={handleScan} className="flex gap-4">
             <div className="relative flex-1">
               <ScanLine className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
               <Input 
                 autoFocus
                 placeholder="Scan Barcode / Order ID" 
                 className="pl-10 h-12 text-lg"
                 value={orderId}
                 onChange={(e) => setOrderId(e.target.value)}
               />
             </div>
             <Button type="submit" size="lg" className="h-12 px-8">Scan</Button>
          </form>

          {scannedOrder ? (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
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
                {scannedOrder.items.map((item, idx) => (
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

              <Button className="w-full h-14 text-lg bg-emerald-600 hover:bg-emerald-700 gap-2">
                <Check className="w-6 h-6" />
                Mark as Packed
              </Button>
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground">
               <PackageCheck className="w-16 h-16 mx-auto mb-4 opacity-20" />
               <p>Ready to scan</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
