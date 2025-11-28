import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MOCK_PRODUCTS } from "@/lib/mockData";
import { AlertCircle, Save } from "lucide-react";

export default function Products() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-bold tracking-tight font-display">Products</h2>
        <Button>Sync Products</Button>
      </div>

      <Card className="border-orange-200 bg-orange-50 dark:bg-orange-950/20 dark:border-orange-900">
        <CardContent className="flex items-center gap-4 p-4">
          <AlertCircle className="text-orange-600 w-5 h-5" />
          <p className="text-sm text-orange-800 dark:text-orange-200">
            <strong>3 Products</strong> are missing COGS values. Profit calculation for these products will use the fallback average.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Selling Price</TableHead>
                <TableHead>COGS (Cost Price)</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {MOCK_PRODUCTS.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <img src={product.image} alt="" className="h-10 w-10 rounded-md object-cover bg-muted" />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">{product.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {product.variants} variants
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{product.sku}</TableCell>
                  <TableCell>₹{product.price}</TableCell>
                  <TableCell>
                    <Input 
                      className="w-32 h-8" 
                      placeholder="0.00" 
                      defaultValue={product.cogs || ''} 
                    />
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" className="h-8 w-8">
                      <Save className="w-4 h-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
