import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

export default function Settings() {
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
            <Label>Fixed Shipping Cost per Order ($)</Label>
            <Input type="number" defaultValue="100" />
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
            <Input type="number" defaultValue="30" />
            <p className="text-xs text-muted-foreground">If product COGS is 0, we will assume COGS is 30% of selling price.</p>
          </div>
          
          <Separator className="my-4" />
          
          <div className="grid gap-2 max-w-sm">
            <Label>Manual Ad Spend (Daily Fallback)</Label>
            <Input type="number" defaultValue="500" />
            <p className="text-xs text-muted-foreground">Used if Meta Ads integration is not connected.</p>
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-6 py-4 flex justify-end">
          <Button>Save Changes</Button>
        </CardFooter>
      </Card>
    </div>
  );
}
