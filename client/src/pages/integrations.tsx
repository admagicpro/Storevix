import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ShoppingCart, AlertCircle, CheckCircle, Loader, RefreshCw, Megaphone } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStoreId } from "@/lib/store";
import { useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function Integrations() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [shopifyUrl, setShopifyUrl] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  
  // Meta Ads state
  const [metaAccessToken, setMetaAccessToken] = useState("");
  const [selectedAdAccount, setSelectedAdAccount] = useState("");

  const { data: shopifyAuth, isLoading } = useQuery({
    queryKey: ["shopifyAuth", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shopify/auth?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch Shopify auth status");
      return res.json();
    },
    enabled: !!storeId,
  });

  // Meta Ads queries
  const { data: metaAuth, isLoading: metaLoading } = useQuery({
    queryKey: ["metaAuth", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/meta/auth?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch Meta auth status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const { data: adAccounts = [] } = useQuery({
    queryKey: ["metaAdAccounts", metaAccessToken],
    queryFn: async () => {
      const res = await fetch(`/api/meta/ad-accounts?accessToken=${encodeURIComponent(metaAccessToken)}`);
      if (!res.ok) throw new Error("Failed to fetch ad accounts");
      return res.json();
    },
    enabled: !!metaAccessToken && metaAccessToken.length > 20,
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

  // Meta Ads mutations
  const metaConnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          accessToken: metaAccessToken,
          adAccountId: selectedAdAccount,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect Meta Ads");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["metaAuth", storeId] });
      toast.success("Meta Ads integration connected successfully!");
      setMetaAccessToken("");
      setSelectedAdAccount("");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Meta Ads integration");
    },
  });

  const metaSyncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/sync-spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync ad spend");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["adSpend", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync ad spend");
    },
  });

  const isConnected = shopifyAuth?.isConnected;
  const isMetaConnected = metaAuth?.isConnected;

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
                  <li>Go to Shopify Admin → Settings → Apps and sales channels → Develop apps</li>
                  <li>Click "Create an app" and name it (e.g., "Profit Dashboard")</li>
                  <li>Go to "Configure Admin API scopes" and enable these scopes:</li>
                </ol>
                <div className="mt-2 ml-4 p-2 bg-blue-100 dark:bg-blue-900/40 rounded text-xs font-mono">
                  <p>• read_orders</p>
                  <p>• read_products</p>
                  <p>• read_fulfillments</p>
                  <p>• read_shipping</p>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-xs ml-2 mt-2" start={4}>
                  <li>Click "Install app" and then "Reveal token once" to get the Admin API access token</li>
                  <li>Copy the Store URL, Access Token, API Key and API Secret Key</li>
                </ol>
              </div>
            </div>
          )}
          
          {isConnected && (
            <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-4 flex gap-3">
              <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-green-800 dark:text-green-200">
                <p className="font-medium mb-1">Auto-sync enabled</p>
                <p className="text-xs">Orders automatically sync every 5 minutes. You can also manually sync below.</p>
                <p className="text-xs mt-1">Connected to: <span className="font-mono">{shopifyAuth?.shopifyUrl}</span></p>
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

      {/* Meta Ads Integration */}
      <Card data-testid="card-meta-integration">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 p-2.5">
                <Megaphone className="w-6 h-6 text-white" />
              </div>
              <div>
                <CardTitle className="text-xl font-bold">Meta Ads</CardTitle>
                <CardDescription>
                  Connect your Meta (Facebook/Instagram) Ads to track advertising costs
                </CardDescription>
              </div>
            </div>
            {metaLoading ? (
              <Loader className="w-5 h-5 animate-spin text-muted-foreground" />
            ) : isMetaConnected ? (
              <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-1">
                <CheckCircle className="w-3 h-3" />
                Connected
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-1">
                <AlertCircle className="w-3 h-3" />
                Not Connected
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <Separator />

          {isMetaConnected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle className="w-4 h-4 text-green-500" />
                Connected to Ad Account: {metaAuth?.adAccountId}
              </div>
              <p className="text-sm text-muted-foreground">
                Ad spend data is automatically synced and included in your profit calculations.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-4">
                <h4 className="text-sm font-semibold text-amber-600 dark:text-amber-400 mb-2">
                  Setup Instructions
                </h4>
                <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
                  <li>Go to Meta Business Suite → Settings → Business Settings</li>
                  <li>Navigate to Users → System Users → Add a new system user</li>
                  <li>Generate an access token with "ads_read" permission</li>
                  <li>Copy the access token and paste it below</li>
                </ol>
              </div>

              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="meta-token">Access Token</Label>
                  <Input
                    id="meta-token"
                    type="password"
                    placeholder="EAABsbCS..."
                    value={metaAccessToken}
                    onChange={(e) => setMetaAccessToken(e.target.value)}
                    data-testid="input-meta-token"
                  />
                </div>

                {adAccounts.length > 0 && (
                  <div className="grid gap-2">
                    <Label htmlFor="ad-account">Select Ad Account</Label>
                    <Select value={selectedAdAccount} onValueChange={setSelectedAdAccount}>
                      <SelectTrigger data-testid="select-ad-account">
                        <SelectValue placeholder="Select an ad account" />
                      </SelectTrigger>
                      <SelectContent>
                        {adAccounts.map((account: any) => (
                          <SelectItem key={account.id} value={account.id}>
                            {account.name} ({account.id})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>

        <CardFooter className="bg-muted/50 px-6 py-4 flex justify-between">
          <div>
            {isMetaConnected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => metaSyncMutation.mutate()}
                disabled={metaSyncMutation.isPending}
                className="gap-2"
                data-testid="button-sync-meta"
              >
                <RefreshCw className={`w-4 h-4 ${metaSyncMutation.isPending ? "animate-spin" : ""}`} />
                {metaSyncMutation.isPending ? "Syncing..." : "Sync Ad Spend"}
              </Button>
            )}
          </div>
          <div className="flex gap-3">
            {!isMetaConnected && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setMetaAccessToken("");
                    setSelectedAdAccount("");
                  }}
                  disabled={metaConnectMutation.isPending}
                  data-testid="button-cancel-meta"
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => metaConnectMutation.mutate()}
                  disabled={!metaAccessToken || !selectedAdAccount || metaConnectMutation.isPending}
                  data-testid="button-connect-meta"
                >
                  {metaConnectMutation.isPending ? "Connecting..." : "Connect Meta Ads"}
                </Button>
              </>
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
