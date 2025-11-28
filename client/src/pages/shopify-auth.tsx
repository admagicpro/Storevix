import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

export default function ShopifyAuth() {
  const [shopUrl, setShopUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    
    if (!shopUrl.trim()) {
      setError("Please enter your Shopify store URL");
      return;
    }

    setLoading(true);
    
    // Remove protocol and trailing slash if present
    let cleanUrl = shopUrl.trim().toLowerCase();
    if (cleanUrl.includes("://")) {
      cleanUrl = cleanUrl.split("://")[1];
    }
    cleanUrl = cleanUrl.replace(/\/$/, "");
    
    // Ensure it ends with .myshopify.com
    if (!cleanUrl.includes(".myshopify.com")) {
      if (cleanUrl.includes(".")) {
        setError("Please enter a valid Shopify store URL (e.g., mystore.myshopify.com)");
        setLoading(false);
        return;
      }
      cleanUrl = `${cleanUrl}.myshopify.com`;
    }

    // Redirect to Shopify OAuth
    window.location.href = `/api/auth/shopify?shop=${encodeURIComponent(cleanUrl)}`;
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl font-bold font-display">Connect Shopify Store</CardTitle>
          <CardDescription>Enter your Shopify store URL to get started</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-md text-red-700">
                <AlertCircle className="w-4 h-4" />
                <span className="text-sm">{error}</span>
              </div>
            )}
            
            <div className="space-y-2">
              <label className="text-sm font-medium">Shopify Store URL</label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">https://</span>
                <Input
                  type="text"
                  placeholder="yourstore.myshopify.com"
                  value={shopUrl}
                  onChange={(e) => setShopUrl(e.target.value)}
                  required
                  data-testid="input-shopify-url"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                You can find this in your Shopify admin settings
              </p>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={loading}
              data-testid="button-connect-shopify"
            >
              {loading ? "Connecting..." : "Connect with Shopify"}
            </Button>

            <div className="text-center text-sm">
              <button
                type="button"
                onClick={() => window.history.back()}
                className="text-primary hover:underline font-medium"
              >
                Back to Login
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
