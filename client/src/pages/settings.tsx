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
    <div className="max-w-3xl space-y-8">
      <div>
        <h2 className="text-3xl font-bold tracking-tight font-display">Cost Settings</h2>
        <p className="text-muted-foreground mt-2">Manage default costs and fallback values for profit calculation.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Shipping Costs</CardTitle>
          <CardDescription>Average shipping cost per order to be deducted.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 max-w-sm">
            <Label>Fixed Shipping Cost per Order (₹)</Label>
            <Input 
              type="number" 
              value={shippingCost}
              onChange={(e) => setShippingCost(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">This amount will be deducted from every Delivered/RTO order.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fallback Values</CardTitle>
          <CardDescription>Values to use when specific product data is missing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 max-w-sm">
            <Label>Fallback Average COGS (%)</Label>
            <Input 
              type="number" 
              value={fallbackCogs}
              onChange={(e) => setFallbackCogs(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">If product COGS is 0, we will assume COGS is {fallbackCogs}% of selling price.</p>
          </div>
          
          <Separator className="my-4" />
          
          <div className="grid gap-2 max-w-sm">
            <Label>Ad Spend Per Order (₹)</Label>
            <Input 
              type="number" 
              value={manualAdSpend}
              onChange={(e) => setManualAdSpend(e.target.value)}
              data-testid="input-ad-spend-per-order"
            />
            <p className="text-xs text-muted-foreground">This amount will be deducted as ad cost from every order. Used if Meta Ads integration is not connected.</p>
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-6 py-4 flex justify-end">
          <Button onClick={handleSave} disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
