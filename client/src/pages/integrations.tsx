import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CheckCircle2, AlertCircle } from "lucide-react";

export default function Integrations() {
  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div>
        <h2 className="text-3xl font-bold tracking-tight font-display">Integrations</h2>
        <p className="text-muted-foreground mt-2">Connect your store and ad accounts to sync data.</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#95BF47] rounded-lg flex items-center justify-center">
                <span className="font-bold text-white text-2xl">S</span>
              </div>
              <div>
                <CardTitle>Shopify</CardTitle>
                <CardDescription>Sync orders, products, and customer data</CardDescription>
              </div>
            </div>
            <Badge variant="outline" className="bg-emerald-50 text-emerald-600 border-emerald-200 flex gap-1">
              <CheckCircle2 className="w-3 h-3" /> Connected
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="shopify-url">Store URL</Label>
            <Input id="shopify-url" defaultValue="my-awesome-store.myshopify.com" readOnly />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="access-token">Access Token</Label>
            <Input id="access-token" type="password" value="shpat_xxxxxxxxxxxx" readOnly />
          </div>
        </CardContent>
        <CardFooter className="flex justify-between bg-muted/50 px-6 py-4">
          <span className="text-xs text-muted-foreground">Last synced: 5 mins ago</span>
          <Button variant="outline" size="sm">Re-sync Data</Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#1877F2] rounded-lg flex items-center justify-center">
                <span className="font-bold text-white text-2xl">∞</span>
              </div>
              <div>
                <CardTitle>Meta Ads</CardTitle>
                <CardDescription>Sync ad spend to calculate ROAS</CardDescription>
              </div>
            </div>
            <Badge variant="outline" className="bg-yellow-50 text-yellow-600 border-yellow-200 flex gap-1">
              <AlertCircle className="w-3 h-3" /> Not Connected
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
           <p className="text-sm text-muted-foreground">Connect your Meta Ads account to automatically pull daily ad spend and attribute it to your orders for accurate profit calculation.</p>
        </CardContent>
        <CardFooter className="bg-muted/50 px-6 py-4">
          <Button className="w-full sm:w-auto">Connect Facebook Ads</Button>
        </CardFooter>
      </Card>
    </div>
  );
}
