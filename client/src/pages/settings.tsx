import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchCostSettings, updateCostSettings } from "@/lib/api";
import { useStoreId } from "@/lib/store";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { RefreshCw, Save, Lock, Eye, EyeOff, User, CheckCircle, AlertCircle } from "lucide-react";

export default function Settings() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [shippingCost, setShippingCost] = useState("100");
  const [fallbackCogs, setFallbackCogs] = useState("30");
  const [fallbackCogsType, setFallbackCogsType] = useState("percentage");
  const [manualAdSpend, setManualAdSpend] = useState("500");
  
  // Password settings
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const { data: settings } = useQuery({
    queryKey: ["costSettings", storeId],
    queryFn: () => fetchCostSettings(storeId!),
    enabled: !!storeId,
  });

  useEffect(() => {
    if (settings) {
      setShippingCost(settings.fixedShippingCost || "100");
      setFallbackCogs(settings.fallbackCogs || "30");
      setFallbackCogsType(settings.fallbackCogsType || "percentage");
      setManualAdSpend(settings.manualAdSpend || "500");
    }
  }, [settings]);

  const updateMutation = useMutation({
    mutationFn: (data: any) => updateCostSettings(storeId!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["costSettings", storeId] });
      toast.success("Settings saved! Orders are syncing in the background.");
      // Delay refresh of orders/kpis to allow background sync to complete
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
        queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      }, 2000);
    },
    onError: (error: any) => {
      toast.error(`Failed to save settings: ${error.message || 'Unknown error'}`);
    }
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/cost-settings/sync?storeId=${storeId}`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to sync orders");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(`Synced ${data.count} orders with current settings!`);
    },
    onError: (error) => {
      toast.error(`Failed to sync: ${error.message}`);
    }
  });

  // Password queries and mutations
  const { data: passwordStatus } = useQuery({
    queryKey: ["hasPassword"],
    queryFn: async () => {
      const res = await fetch("/api/auth/has-password");
      if (!res.ok) throw new Error("Failed to check password status");
      return res.json();
    },
  });

  const passwordMutation = useMutation({
    mutationFn: async (data: { currentPassword?: string; newPassword: string }) => {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Failed to set password");
      return result;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["hasPassword"] });
      toast.success(data.message);
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError("");
    },
    onError: (error: any) => {
      setPasswordError(error.message);
    }
  });

  const [currentPassword, setCurrentPassword] = useState("");

  const handlePasswordSave = () => {
    setPasswordError("");
    
    if (newPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      return;
    }
    
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }
    
    passwordMutation.mutate({
      currentPassword: passwordStatus?.hasPassword ? currentPassword : undefined,
      newPassword,
    });
  };

  const handleSave = () => {
    updateMutation.mutate({
      fixedShippingCost: shippingCost,
      fallbackCogs,
      fallbackCogsType,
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
            <Label className="text-xs">Fallback COGS Type</Label>
            <Select value={fallbackCogsType} onValueChange={setFallbackCogsType}>
              <SelectTrigger className="h-8 text-sm" data-testid="select-cogs-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percentage">Percentage of Selling Price</SelectItem>
                <SelectItem value="fixed">Fixed Amount (₹)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">
              {fallbackCogsType === "percentage" 
                ? "COGS calculated as % of selling price" 
                : "Fixed COGS amount per product"}
            </p>
          </div>
          
          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">
              {fallbackCogsType === "percentage" ? "Fallback COGS (%)" : "Fallback COGS (₹)"}
            </Label>
            <Input 
              type="number" 
              value={fallbackCogs}
              onChange={(e) => setFallbackCogs(e.target.value)}
              className="h-8 text-sm"
              data-testid="input-fallback-cogs"
            />
            <p className="text-[10px] text-muted-foreground">
              {fallbackCogsType === "percentage" 
                ? `COGS = ${fallbackCogs}% of selling price when product COGS is 0` 
                : `Fixed ₹${fallbackCogs} COGS when product COGS is 0`}
            </p>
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
        <CardFooter className="bg-muted/50 px-4 py-3 flex justify-between items-center">
          <Button 
            onClick={() => syncMutation.mutate()} 
            disabled={syncMutation.isPending} 
            variant="outline"
            size="sm" 
            className="h-7 text-xs gap-1"
            data-testid="button-sync-orders-settings"
          >
            <RefreshCw className={`h-3 w-3 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            {syncMutation.isPending ? "Syncing..." : "Sync Orders"}
          </Button>
          <Button onClick={handleSave} disabled={updateMutation.isPending} size="sm" className="h-7 text-xs gap-1" data-testid="button-save-settings">
            <Save className="h-3 w-3" />
            {updateMutation.isPending ? "Saving..." : "Save & Apply"}
          </Button>
        </CardFooter>
      </Card>

      <Separator className="my-6" />

      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Account Security</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage your password for email/password login.</p>
      </div>

      <Card>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm">
                {passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
              </CardTitle>
              <CardDescription className="text-xs">
                {passwordStatus?.hasPassword 
                  ? "Update your login password" 
                  : "Add a password to enable email/password login"}
              </CardDescription>
            </div>
          </div>
          {passwordStatus?.hasPassword && (
            <div className="flex items-center gap-1 mt-2 text-xs text-green-600">
              <CheckCircle className="h-3 w-3" />
              Password is set
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-3 px-4 pb-4">
          {passwordError && (
            <div className="flex items-center gap-2 p-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
              <AlertCircle className="w-3 h-3 flex-shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          {passwordStatus?.hasPassword && (
            <div className="grid gap-1.5 max-w-xs">
              <Label className="text-xs">Current Password</Label>
              <div className="relative">
                <Input 
                  type={showPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="h-8 text-sm pr-8"
                  data-testid="input-current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">New Password</Label>
            <div className="relative">
              <Input 
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="h-8 text-sm pr-8"
                data-testid="input-new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">Confirm New Password</Label>
            <Input 
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              className="h-8 text-sm"
              data-testid="input-confirm-password"
            />
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-4 py-3">
          <Button 
            onClick={handlePasswordSave} 
            disabled={passwordMutation.isPending || !newPassword || !confirmPassword || (passwordStatus?.hasPassword && !currentPassword)} 
            size="sm" 
            className="h-7 text-xs gap-1"
            data-testid="button-save-password"
          >
            <Lock className="h-3 w-3" />
            {passwordMutation.isPending ? "Saving..." : passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
