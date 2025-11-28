import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ShoppingCart, AlertCircle, CheckCircle, Loader, RefreshCw } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStoreId } from "@/lib/store";
import { useState } from "react";
import { toast } from "sonner";

export default function Integrations() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [shopifyUrl, setShopifyUrl] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");

  const { data: shopifyAuth, isLoading } = useQuery({
    queryKey: ["shopifyAuth", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shopify/auth?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch Shopify auth status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          shopifyUrl,
          accessToken,
          apiKey,
          apiSecret,
        }),
      });
      if (!res.ok) throw new Error("Failed to connect Shopify");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shopifyAuth", storeId] });
      toast.success("Shopify integration connected successfully!");
      setShopifyUrl("");
      setAccessToken("");
      setApiKey("");
      setApiSecret("");
    },
    onError: () => {
      toast.error("Failed to connect Shopify integration");
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/sync-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync orders");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync orders");
    },
  });

  const isConnected = shopifyAuth?.isConnected;

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h2 className="text-3xl font-bold tracking-tight font-display">Integrations</h2>
        <p className="text-muted-foreground mt-2">Connect external services to enhance your dashboard.</p>
      </div>

      <Card className="border-2">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShoppingCart className="w-6 h-6 text-blue-600" />
              <div>
                <CardTitle>Shopify</CardTitle>
                <CardDescription>Import orders and product data from your Shopify store</CardDescription>
              </div>
            </div>
            {isLoading ? (
              <Loader className="w-5 h-5 animate-spin text-muted-foreground" />
            ) : (
              <Badge variant={isConnected ? "secondary" : "outline"} className={isConnected ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400" : ""}>
                {isConnected ? <><CheckCircle className="w-3 h-3 mr-1" /> Connected</> : "Not Connected"}
              </Badge>
            )}
          </div>
        </CardHeader>
        <Separator />
        <CardContent className="pt-6 space-y-4">
          {!isConnected && (
            <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4 flex gap-3">
              <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-800 dark:text-blue-200">
                <p className="font-medium mb-1">How to get your credentials:</p>
                <ol className="list-decimal list-inside space-y-1 text-xs ml-2">
                  <li>Go to Shopify Admin → Settings → Apps and integrations</li>
                  <li>Click "Develop apps" and create a new app</li>
                  <li>Go to Configuration and enable required scopes (products, orders, etc.)</li>
                  <li>Generate API credentials and copy them below</li>
                </ol>
              </div>
            </div>
          )}

          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="shopify-url">Store URL</Label>
              <Input
                id="shopify-url"
                placeholder="mystore.myshopify.com"
                value={shopifyUrl}
                onChange={(e) => setShopifyUrl(e.target.value)}
                data-testid="input-shopify-url"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="access-token">Admin API Access Token</Label>
              <Input
                id="access-token"
                type="password"
                placeholder="••••••••••••••••••••••••"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                data-testid="input-access-token"
              />
              <p className="text-xs text-muted-foreground">Your API access token from the Shopify app configuration</p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="api-key">API Key</Label>
              <Input
                id="api-key"
                type="password"
                placeholder="••••••••••••••••••••••••"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                data-testid="input-api-key"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="api-secret">API Secret Key</Label>
              <Input
                id="api-secret"
                type="password"
                placeholder="••••••••••••••••••••••••"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                data-testid="input-api-secret"
              />
            </div>
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-6 py-4 flex justify-between">
          <div>
            {isConnected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="gap-2"
                data-testid="button-sync"
              >
                <RefreshCw className={`w-4 h-4 ${syncMutation.isPending ? "animate-spin" : ""}`} />
                {syncMutation.isPending ? "Syncing..." : "Sync Orders Now"}
              </Button>
            )}
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => {
                setShopifyUrl("");
                setAccessToken("");
                setApiKey("");
                setApiSecret("");
              }}
              disabled={connectMutation.isPending}
              data-testid="button-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={() => connectMutation.mutate()}
              disabled={!shopifyUrl || !accessToken || !apiKey || !apiSecret || connectMutation.isPending}
              data-testid="button-connect"
            >
              {connectMutation.isPending ? "Connecting..." : isConnected ? "Update Connection" : "Connect Shopify"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
