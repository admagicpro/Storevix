import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchCostSettings, updateCostSettings } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function Settings() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [shippingCost, setShippingCost] = useState("100");
  const [fallbackCogs, setFallbackCogs] = useState("30");
  const [manualAdSpend, setManualAdSpend] = useState("500");

  const { data: settings } = useQuery({
    queryKey: ["costSettings", storeId],
    queryFn: () => fetchCostSettings(storeId),
    enabled: !!storeId,
  });

  useEffect(() => {
    if (settings) {
      setShippingCost(settings.fixedShippingCost || "100");
      setFallbackCogs(settings.fallbackCogs || "30");
      setManualAdSpend(settings.manualAdSpend || "500");
    }
  }, [settings]);

  const updateMutation = useMutation({
    mutationFn: (data: any) => updateCostSettings(storeId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["costSettings", storeId] });
      toast.success("Settings updated successfully");
    },
  });

  const handleSave = () => {
    updateMutation.mutate({
      fixedShippingCost: shippingCost,
      fallbackCogs,
      manualAdSpend,
    });
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Cost Settings</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage costs for profit calculation.</p>
      </div>

      <Card>
        <CardHeader className="py-3 px-4">
          <CardTitle className="text-sm">Shipping Costs</CardTitle>
          <CardDescription className="text-xs">Average shipping cost per order.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4 pb-4">
          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">Fixed Shipping Cost (₹)</Label>
            <Input 
              type="number" 
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
              className="h-8 text-sm"
            />
            <p className="text-[10px] text-muted-foreground">Deducted from Delivered/RTO orders.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-3 px-4">
          <CardTitle className="text-sm">Fallback Values</CardTitle>
          <CardDescription className="text-xs">Values when product data missing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4 pb-4">
          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">Fallback COGS (%)</Label>
            <Input 
              type="number" 
              value={fallbackCogs}
              onChange={(e) => setFallbackCogs(e.target.value)}
              className="h-8 text-sm"
            />
            <p className="text-[10px] text-muted-foreground">COGS = {fallbackCogs}% of selling price if 0.</p>
          </div>
          
          <Separator className="my-3" />
          
          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">Ad Spend Per Order (₹)</Label>
            <Input 
              type="number" 
              value={manualAdSpend}
              onChange={(e) => setManualAdSpend(e.target.value)}
              data-testid="input-ad-spend-per-order"
              className="h-8 text-sm"
            />
            <p className="text-[10px] text-muted-foreground">Ad cost per order if Meta not connected.</p>
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-4 py-3 flex justify-end">
          <Button onClick={handleSave} disabled={updateMutation.isPending} size="sm" className="h-7 text-xs">
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
