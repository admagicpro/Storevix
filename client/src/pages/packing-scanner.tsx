import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScanLine, Check, PackageCheck, Camera, X, AlertCircle, Package, CheckCircle2, Barcode } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrderByUniversalScan, createPackingLog } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { toast } from "sonner";

interface ScannedProduct {
  productId: string;
  sku: string;
  name: string;
  image: string;
  variant: string;
}

export default function PackingScanner() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [orderId, setOrderId] = useState("");
  const [scannedOrderId, setScannedOrderId] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanMode, setScanMode] = useState<'order' | 'product'>('order');
  const [verifiedProducts, setVerifiedProducts] = useState<Set<string>>(new Set());
  const [scannedProduct, setScannedProduct] = useState<ScannedProduct | null>(null);
  const [productScanInput, setProductScanInput] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const { data: scannedOrder, refetch, isLoading: isLoadingOrder, isFetching: isFetchingOrder } = useQuery({
    queryKey: ["scannedOrder", storeId, scannedOrderId],
    queryFn: () => fetchOrderByUniversalScan(storeId!, scannedOrderId),
    enabled: !!storeId && !!scannedOrderId && scannedOrderId.length >= 2,
  });
  
  const isOrderLoading = (isLoadingOrder || isFetchingOrder) && !!scannedOrderId;

  const { data: products } = useQuery({
    queryKey: ["products", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/products?storeId=${storeId}`);
      if (!res.ok) throw new Error('Failed to fetch products');
      return res.json();
    },
    enabled: !!storeId,
  });

  const packMutation = useMutation({
    mutationFn: (orderId: number) => createPackingLog(orderId, "Scanner"),
    onSuccess: () => {
      toast.success("Order marked as packed");
      setScannedOrderId("");
      setOrderId("");
      setVerifiedProducts(new Set());
      setScannedProduct(null);
    },
  });

  useEffect(() => {
    if (isScanning) {
      setCameraError(null);
      
      const barcodeFormats = [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.CODE_93,
        Html5QrcodeSupportedFormats.CODABAR,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.QR_CODE,
      ];
      
      const scanner = new Html5Qrcode("reader", { 
        formatsToSupport: barcodeFormats,
        verbose: false 
      });
      scannerRef.current = scanner;

      scanner.start(
        { facingMode: "environment" },
        { 
          fps: 15,
          qrbox: { width: 280, height: 80 },
          aspectRatio: 1.777
        },
        (decodedText) => {
          if (scanMode === 'order') {
            setOrderId(decodedText);
            setScannedOrderId(decodedText);
            setVerifiedProducts(new Set());
          } else {
            handleProductScan(decodedText);
          }
          scanner.stop().then(() => {
            setIsScanning(false);
          }).catch(console.error);
        },
        () => {}
      ).catch((err) => {
        console.error("Camera error:", err);
        setCameraError(err?.message || "Unable to access camera. Please allow camera permissions.");
        setIsScanning(false);
      });

      return () => {
        if (scannerRef.current) {
          scannerRef.current.stop().catch(() => {});
          scannerRef.current = null;
        }
      };
    }
  }, [isScanning, scanMode]);

  const handleManualScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (scanMode === 'order') {
      setScannedOrderId(orderId);
      setVerifiedProducts(new Set());
    } else {
      handleProductScan(productScanInput);
      setProductScanInput("");
    }
  };

  const handleProductScan = (barcode: string) => {
    const cleanBarcode = barcode.trim().toLowerCase();
    
    if (!cleanBarcode || cleanBarcode.length < 2) {
      toast.error("Please enter a valid barcode or SKU");
      return;
    }
    
    let foundProduct: ScannedProduct | null = null;
    
    if (scannedOrder?.items) {
      const orderItem = scannedOrder.items.find((item: any) => 
        item.sku?.toLowerCase() === cleanBarcode ||
        item.productId?.toString() === cleanBarcode
      );
      
      if (orderItem) {
        foundProduct = {
          productId: orderItem.productId,
          sku: orderItem.sku || '',
          name: orderItem.name,
          image: orderItem.image || '',
          variant: orderItem.variant || 'Default'
        };
        
        setVerifiedProducts(prev => {
          const newSet = new Set(Array.from(prev));
          newSet.add(orderItem.productId?.toString() || orderItem.sku);
          return newSet;
        });
        toast.success(`Verified: ${orderItem.name}`);
      }
    }
    
    if (!foundProduct && products) {
      const product = products.find((p: any) => 
        p.sku?.toLowerCase() === cleanBarcode ||
        p.productId?.toString() === cleanBarcode
      );
      
      if (product) {
        foundProduct = {
          productId: product.productId,
          sku: product.sku || '',
          name: product.title,
          image: product.imageUrl || '',
          variant: 'Default'
        };
      }
    }
    
    if (foundProduct) {
      setScannedProduct(foundProduct);
    } else {
      toast.error(`Product not found: ${barcode}`);
      setScannedProduct(null);
    }
  };

  const isProductVerified = (item: any) => {
    return verifiedProducts.has(item.productId?.toString()) || verifiedProducts.has(item.sku);
  };

  const allProductsVerified = scannedOrder?.items?.every((item: any) => isProductVerified(item));

  const resetAll = () => {
    setScannedOrderId("");
    setOrderId("");
    setVerifiedProducts(new Set());
    setScannedProduct(null);
    setProductScanInput("");
    setScanMode('order');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold tracking-tight font-display">Packing Scanner</h2>
        <p className="text-muted-foreground">Scan order barcode or product barcode to verify items.</p>
      </div>

      <Tabs value={scanMode} onValueChange={(v) => setScanMode(v as 'order' | 'product')} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="order" className="gap-2">
            <PackageCheck className="w-4 h-4" />
            Scan Order
          </TabsTrigger>
          <TabsTrigger value="product" className="gap-2">
            <Barcode className="w-4 h-4" />
            Scan Product
          </TabsTrigger>
        </TabsList>

        <TabsContent value="order" className="mt-4">
          <Card className="overflow-hidden border-2 border-primary/20 shadow-lg">
            <CardContent className="p-8 space-y-8">
              {cameraError && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
                  <div className="flex items-center gap-2 text-red-700 dark:text-red-300">
                    <AlertCircle className="w-5 h-5" />
                    <span className="font-medium">Camera Error</span>
                  </div>
                  <p className="text-sm text-red-600 dark:text-red-400 mt-1">{cameraError}</p>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="mt-3"
                    onClick={() => {
                      setCameraError(null);
                      setIsScanning(true);
                    }}
                  >
                    Try Again
                  </Button>
                </div>
              )}
              
              {isScanning ? (
                <div className="space-y-4">
                  <div className="text-center mb-2">
                    <Badge className="bg-green-100 text-green-700 border-green-200">
                      <Barcode className="w-3 h-3 mr-1" />
                      Align barcode within the red line
                    </Badge>
                  </div>
                  <div className="relative">
                    <div id="reader" className="overflow-hidden rounded-xl border-2 border-primary/30 bg-black min-h-[280px]"></div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-[280px] h-[80px] border-2 border-red-500 rounded-lg flex items-center justify-center">
                        <div className="w-full h-[2px] bg-red-500 animate-pulse"></div>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-center text-muted-foreground">
                    Hold steady and align the barcode horizontally within the frame
                  </p>
                  <Button 
                    variant="outline" 
                    className="w-full" 
                    onClick={() => setIsScanning(false)}
                  >
                    <X className="w-4 h-4 mr-2" />
                    Stop Scanning
                  </Button>
                </div>
              ) : !cameraError && (
                <form onSubmit={handleManualScan} className="flex flex-col gap-4">
                   <div className="flex gap-4">
                     <div className="relative flex-1">
                       <ScanLine className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
                       <Input 
                         autoFocus
                         placeholder="Order Number / AWB / Tracking Number" 
                         className="pl-10 h-12 text-lg"
                         value={orderId}
                         onChange={(e) => setOrderId(e.target.value)}
                         data-testid="order-input"
                       />
                     </div>
                     <Button type="submit" size="lg" className="h-12 px-8" data-testid="scan-order-btn">Scan</Button>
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
                     data-testid="camera-scan-btn"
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
                     <div className="flex items-center gap-2">
                       <Badge variant={scannedOrder.paymentMethod === 'COD' ? "destructive" : "secondary"} className="text-lg px-4 py-1">
                         {scannedOrder.paymentMethod}
                       </Badge>
                       <Button variant="ghost" size="sm" onClick={resetAll}>
                         <X className="w-4 h-4" />
                       </Button>
                     </div>
                  </div>

                  <div className="p-4 rounded-xl bg-gradient-to-br from-primary/5 via-purple-500/5 to-pink-500/5 border-2 border-primary/20">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <PackageCheck className="h-5 w-5 text-primary" />
                        <span className="font-semibold text-sm">
                          {scannedOrder.items.length} {scannedOrder.items.length === 1 ? 'Product' : 'Products'} to Pack
                        </span>
                      </div>
                      {verifiedProducts.size > 0 && (
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                          {verifiedProducts.size}/{scannedOrder.items.length} Verified
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3 justify-center">
                      {scannedOrder.items.map((item: any, idx: number) => {
                        const verified = isProductVerified(item);
                        return (
                          <div 
                            key={idx} 
                            className={`relative group transition-all ${verified ? 'ring-2 ring-emerald-500 ring-offset-2 rounded-xl' : ''}`}
                            title={`${item.name} - ${item.variant} (Qty: ${item.quantity})`}
                          >
                            <div className={`h-20 w-20 sm:h-24 sm:w-24 bg-white rounded-xl border-2 shadow-md p-1.5 transition-transform hover:scale-105 hover:shadow-lg ${verified ? 'border-emerald-500' : 'border-border'}`}>
                              <img 
                                src={item.image || '/placeholder-product.png'} 
                                alt={item.name} 
                                className="h-full w-full object-contain rounded-lg"
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23888" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
                                }}
                              />
                            </div>
                            {verified && (
                              <div className="absolute -top-2 -right-2 h-6 w-6 bg-emerald-500 text-white rounded-full flex items-center justify-center shadow-md">
                                <CheckCircle2 className="w-4 h-4" />
                              </div>
                            )}
                            {item.quantity > 1 && !verified && (
                              <div className="absolute -top-2 -right-2 h-6 w-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold shadow-md">
                                {item.quantity}
                              </div>
                            )}
                            <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-background/90 backdrop-blur-sm rounded text-[10px] font-medium border shadow-sm truncate max-w-[90px]">
                              {item.variant || 'Default'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    
                    {scannedOrder.items.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-primary/10">
                        <p className="text-xs text-muted-foreground text-center">
                          Switch to "Scan Product" tab to verify each item by scanning its barcode
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Item Details</h4>
                    {scannedOrder.items.map((item: any, idx: number) => {
                      const verified = isProductVerified(item);
                      return (
                        <div key={idx} className={`flex gap-4 p-4 rounded-lg border transition-all ${verified ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800' : 'bg-muted/30'}`}>
                          <div className={`h-16 w-16 bg-white rounded-md border p-1 flex-shrink-0 ${verified ? 'border-emerald-300' : ''}`}>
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
                            <div className="flex items-center gap-2">
                              <h4 className="font-semibold text-base truncate">{item.name}</h4>
                              {verified && <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />}
                            </div>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
                              <span className="bg-background px-2 py-0.5 rounded border text-xs">Size: <span className="font-bold text-foreground">{item.variant || 'Default'}</span></span>
                              <span className="bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20 text-xs font-bold">Qty: {item.quantity}</span>
                            </div>
                            <p className="text-[10px] font-mono text-muted-foreground truncate">{item.sku}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <Button 
                    className={`w-full h-14 text-lg gap-2 ${allProductsVerified ? 'bg-emerald-600 hover:bg-emerald-700' : ''}`}
                    onClick={() => packMutation.mutate(scannedOrder.id)}
                    disabled={packMutation.isPending}
                    data-testid="mark-packed-btn"
                  >
                    <Check className="w-6 h-6" />
                    {packMutation.isPending ? "Marking..." : allProductsVerified ? "All Verified - Mark as Packed" : "Mark as Packed"}
                  </Button>
                </div>
              )}

              {isOrderLoading && !isScanning && (
                <div className="py-8 text-center text-muted-foreground">
                   <div className="h-12 w-12 border-3 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                   <p className="font-medium">Looking up order...</p>
                   <p className="text-sm">{scannedOrderId}</p>
                </div>
              )}

              {!scannedOrder && !isScanning && scannedOrderId && !isOrderLoading && (
                <div className="py-8 text-center text-muted-foreground">
                   <AlertCircle className="w-16 h-16 mx-auto mb-4 text-destructive" />
                   <p className="font-medium">Order not found</p>
                   <p className="text-sm">Please check the order ID and try again</p>
                </div>
              )}

              {!scannedOrder && !isScanning && !scannedOrderId && !isOrderLoading && (
                <div className="py-8 text-center text-muted-foreground">
                   <PackageCheck className="w-16 h-16 mx-auto mb-4 opacity-20" />
                   <p>Ready to scan an order</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="product" className="mt-4">
          <Card className="overflow-hidden border-2 border-purple-500/20 shadow-lg">
            <CardContent className="p-8 space-y-8">
              {cameraError && (
                <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
                  <div className="flex items-center gap-2 text-red-700 dark:text-red-300">
                    <AlertCircle className="w-5 h-5" />
                    <span className="font-medium">Camera Error</span>
                  </div>
                  <p className="text-sm text-red-600 dark:text-red-400 mt-1">{cameraError}</p>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="mt-3"
                    onClick={() => {
                      setCameraError(null);
                      setIsScanning(true);
                    }}
                  >
                    Try Again
                  </Button>
                </div>
              )}
              
              {isScanning ? (
                <div className="space-y-4">
                  <div className="text-center mb-2">
                    <Badge className="bg-purple-100 text-purple-700 border-purple-200">
                      <Barcode className="w-3 h-3 mr-1" />
                      Align product barcode within the frame
                    </Badge>
                  </div>
                  <div className="relative">
                    <div id="reader" className="overflow-hidden rounded-xl border-2 border-purple-300 bg-black min-h-[280px]"></div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-[280px] h-[80px] border-2 border-purple-500 rounded-lg flex items-center justify-center">
                        <div className="w-full h-[2px] bg-purple-500 animate-pulse"></div>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-center text-muted-foreground">
                    Hold steady and align the barcode horizontally
                  </p>
                  <Button 
                    variant="outline" 
                    className="w-full" 
                    onClick={() => setIsScanning(false)}
                  >
                    <X className="w-4 h-4 mr-2" />
                    Stop Scanning
                  </Button>
                </div>
              ) : !cameraError && (
                <form onSubmit={handleManualScan} className="flex flex-col gap-4">
                   <div className="flex gap-4">
                     <div className="relative flex-1">
                       <Barcode className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
                       <Input 
                         autoFocus
                         placeholder="Scan Product SKU / Barcode" 
                         className="pl-10 h-12 text-lg"
                         value={productScanInput}
                         onChange={(e) => setProductScanInput(e.target.value)}
                         data-testid="product-input"
                       />
                     </div>
                     <Button type="submit" size="lg" className="h-12 px-8 bg-purple-600 hover:bg-purple-700" data-testid="scan-product-btn">
                       Scan
                     </Button>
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
                     className="h-12 w-full gap-2 bg-purple-100 hover:bg-purple-200 text-purple-700"
                     onClick={() => setIsScanning(true)}
                     data-testid="camera-product-btn"
                   >
                     <Camera className="w-5 h-5" />
                     Scan Product with Camera
                   </Button>
                </form>
              )}

              {scannedProduct && !isScanning && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 pt-4 border-t">
                  <div className="flex flex-col items-center gap-4">
                    <div className="h-48 w-48 bg-white rounded-2xl border-4 border-purple-200 shadow-xl p-3">
                      <img 
                        src={scannedProduct.image || '/placeholder-product.png'} 
                        alt={scannedProduct.name} 
                        className="h-full w-full object-contain rounded-xl"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23888" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
                        }}
                      />
                    </div>
                    <div className="text-center space-y-2">
                      <h3 className="text-xl font-bold">{scannedProduct.name}</h3>
                      <div className="flex items-center justify-center gap-2">
                        <Badge variant="secondary">{scannedProduct.variant}</Badge>
                        {scannedProduct.sku && (
                          <Badge variant="outline" className="font-mono text-xs">{scannedProduct.sku}</Badge>
                        )}
                      </div>
                    </div>
                    
                    {scannedOrder && (
                      <Badge variant="default" className="bg-emerald-500 gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Product verified for order {scannedOrder.orderNumber}
                      </Badge>
                    )}
                  </div>
                </div>
              )}

              {!scannedProduct && !isScanning && (
                <div className="py-8 text-center text-muted-foreground">
                   <Package className="w-16 h-16 mx-auto mb-4 opacity-20" />
                   <p>Scan a product barcode to see its details</p>
                   {scannedOrder && (
                     <p className="text-sm mt-2 text-purple-600">
                       Currently packing order: <strong>{scannedOrder.orderNumber}</strong>
                     </p>
                   )}
                </div>
              )}
              
              {scannedOrder && verifiedProducts.size > 0 && !isScanning && (
                <div className="pt-4 border-t">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Verified products:</span>
                    <Badge variant="outline" className="bg-emerald-50 text-emerald-700">
                      {verifiedProducts.size} / {scannedOrder.items.length}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
