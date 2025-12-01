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
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect Shopify");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["shopifyAuth", storeId] });
      toast.success(data.message || "Shopify integration connected successfully!");
      setShopifyUrl("");
      setAccessToken("");
      setApiKey("");
      setApiSecret("");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Shopify integration");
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
    <div className="max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Integrations</h2>
        <p className="text-xs text-muted-foreground mt-1">Connect external services.</p>
      </div>

      <Card>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-blue-600" />
              <div>
                <CardTitle className="text-sm">Shopify</CardTitle>
                <CardDescription className="text-[10px]">Import orders and products</CardDescription>
              </div>
            </div>
            {isLoading ? (
              <Loader className="w-4 h-4 animate-spin text-muted-foreground" />
            ) : (
              <Badge variant={isConnected ? "secondary" : "outline"} className={`text-[10px] px-1.5 py-0.5 ${isConnected ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400" : ""}`}>
                {isConnected ? <><CheckCircle className="w-2.5 h-2.5 mr-0.5" /> Connected</> : "Not Connected"}
              </Badge>
            )}
          </div>
        </CardHeader>
        <Separator />
        <CardContent className="pt-4 space-y-3 px-4">
          {!isConnected && (
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5 flex gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-[10px] text-amber-800 dark:text-amber-200">
                <p className="font-medium mb-1">⚠️ Shopify not connected yet</p>
                <p className="mb-2">You need to connect your Shopify store before you can sync orders.</p>
                <p className="font-medium mb-1">How to get credentials:</p>
                <ol className="list-decimal list-inside space-y-0.5 ml-1">
                  <li>Shopify Admin → Apps → Develop apps</li>
                  <li>Create app, configure Admin API scopes</li>
                  <li>Install the app and copy the Access Token</li>
                </ol>
                <div className="mt-1 p-1.5 bg-amber-100 dark:bg-amber-900/40 rounded text-[9px] font-mono">
                  Required scopes: read_orders, read_products, read_fulfillments
                </div>
              </div>
            </div>
          )}
          
          {isConnected && (
            <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-2.5 flex gap-2">
              <CheckCircle className="w-3.5 h-3.5 text-green-600 flex-shrink-0 mt-0.5" />
              <div className="text-[10px] text-green-800 dark:text-green-200">
                <p className="font-medium">Auto-sync enabled</p>
                <p className="mt-0.5">Connected: <span className="font-mono">{shopifyAuth?.shopifyUrl}</span></p>
              </div>
            </div>
          )}

          <div className="grid gap-2">
            <div className="grid gap-1">
              <Label htmlFor="shopify-url" className="text-xs">Store URL</Label>
              <Input
                id="shopify-url"
                placeholder="mystore.myshopify.com"
                value={shopifyUrl}
                onChange={(e) => setShopifyUrl(e.target.value)}
                data-testid="input-shopify-url"
                className="h-7 text-xs"
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor="access-token" className="text-xs">Access Token</Label>
              <Input
                id="access-token"
                type="password"
                placeholder="••••••••••••"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                data-testid="input-access-token"
                className="h-7 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1">
                <Label htmlFor="api-key" className="text-xs">API Key</Label>
                <Input
                  id="api-key"
                  type="password"
                  placeholder="••••••••"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  data-testid="input-api-key"
                  className="h-7 text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="api-secret" className="text-xs">API Secret</Label>
                <Input
                  id="api-secret"
                  type="password"
                  placeholder="••••••••"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  data-testid="input-api-secret"
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-4 py-2 flex justify-between flex-wrap gap-2">
          <div>
            {isConnected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="gap-1 h-6 text-[10px] px-2"
                data-testid="button-sync"
              >
                <RefreshCw className={`w-3 h-3 ${syncMutation.isPending ? "animate-spin" : ""}`} />
                {syncMutation.isPending ? "Syncing" : "Sync"}
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShopifyUrl("");
                setAccessToken("");
                setApiKey("");
                setApiSecret("");
              }}
              disabled={connectMutation.isPending}
              data-testid="button-cancel"
              className="h-6 text-[10px] px-2"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => connectMutation.mutate()}
              disabled={!shopifyUrl || !accessToken || !apiKey || !apiSecret || connectMutation.isPending}
              data-testid="button-connect"
              className="h-6 text-[10px] px-2"
            >
              {connectMutation.isPending ? "..." : isConnected ? "Update" : "Connect"}
            </Button>
          </div>
        </CardFooter>
      </Card>

      {/* Meta Ads Integration */}
      <Card data-testid="card-meta-integration">
        <CardHeader className="py-3 px-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 p-1.5">
                <Megaphone className="w-4 h-4 text-white" />
              </div>
              <div>
                <CardTitle className="text-sm">Meta Ads</CardTitle>
                <CardDescription className="text-[10px]">Track advertising costs</CardDescription>
              </div>
            </div>
            {metaLoading ? (
              <Loader className="w-4 h-4 animate-spin text-muted-foreground" />
            ) : isMetaConnected ? (
              <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                <CheckCircle className="w-2.5 h-2.5" />
                Connected
              </Badge>
            ) : (
              <Badge variant="secondary" className="gap-0.5 text-[10px] px-1.5 py-0.5">
                <AlertCircle className="w-2.5 h-2.5" />
                Not Connected
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 px-4 pb-4">
          <Separator />

          {isMetaConnected ? (
            <div className="text-[10px] text-muted-foreground space-y-1">
              <div className="flex items-center gap-1">
                <CheckCircle className="w-3 h-3 text-green-500" />
                Ad Account: {metaAuth?.adAccountId}
              </div>
              <p>Ad spend auto-synced in profit calculations.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2">
                <h4 className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 mb-1">Setup</h4>
                <ol className="text-[9px] text-muted-foreground space-y-0.5 list-decimal list-inside">
                  <li>Meta Business Suite → System Users</li>
                  <li>Create token with "ads_read" permission</li>
                </ol>
              </div>

              <div className="grid gap-2">
                <div className="grid gap-1">
                  <Label htmlFor="meta-token" className="text-xs">Access Token</Label>
                  <Input
                    id="meta-token"
                    type="password"
                    placeholder="EAABsbCS..."
                    value={metaAccessToken}
                    onChange={(e) => setMetaAccessToken(e.target.value)}
                    data-testid="input-meta-token"
                    className="h-7 text-xs"
                  />
                </div>

                {adAccounts.length > 0 && (
                  <div className="grid gap-1">
                    <Label htmlFor="ad-account" className="text-xs">Ad Account</Label>
                    <Select value={selectedAdAccount} onValueChange={setSelectedAdAccount}>
                      <SelectTrigger data-testid="select-ad-account" className="h-7 text-xs">
                        <SelectValue placeholder="Select account" />
                      </SelectTrigger>
                      <SelectContent>
                        {adAccounts.map((account: any) => (
                          <SelectItem key={account.id} value={account.id} className="text-xs">
                            {account.name}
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

        <CardFooter className="bg-muted/50 px-4 py-2 flex justify-between flex-wrap gap-2">
          <div>
            {isMetaConnected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => metaSyncMutation.mutate()}
                disabled={metaSyncMutation.isPending}
                className="gap-1 h-6 text-[10px] px-2"
                data-testid="button-sync-meta"
              >
                <RefreshCw className={`w-3 h-3 ${metaSyncMutation.isPending ? "animate-spin" : ""}`} />
                Sync
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            {!isMetaConnected && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMetaAccessToken("");
                    setSelectedAdAccount("");
                  }}
                  disabled={metaConnectMutation.isPending}
                  data-testid="button-cancel-meta"
                  className="h-6 text-[10px] px-2"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => metaConnectMutation.mutate()}
                  disabled={!metaAccessToken || !selectedAdAccount || metaConnectMutation.isPending}
                  data-testid="button-connect-meta"
                  className="h-6 text-[10px] px-2"
                >
                  {metaConnectMutation.isPending ? "..." : "Connect"}
                </Button>
              </>
            )}
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
