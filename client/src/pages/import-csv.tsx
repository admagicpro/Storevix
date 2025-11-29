import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, ArrowRight, FileSpreadsheet } from "lucide-react";

export default function ImportCSV() {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight font-display">CSV Status Import</h2>
          <p className="text-muted-foreground mt-2">Update order statuses in bulk from courier reports.</p>
        </div>
        <Button variant="outline" className="gap-2">
          <FileSpreadsheet className="w-4 h-4" />
          Download Template
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>1. Upload File</CardTitle>
            <CardDescription>Upload CSV or Excel file from your courier.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="border-2 border-dashed rounded-lg p-12 flex flex-col items-center justify-center text-center hover:bg-muted/50 transition-colors cursor-pointer">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Upload className="w-6 h-6 text-primary" />
              </div>
              <h3 className="font-medium mb-1">Click to upload or drag and drop</h3>
              <p className="text-sm text-muted-foreground">CSV, XLS, XLSX (Max 10MB)</p>
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>2. Map Columns</CardTitle>
            <CardDescription>Map your file columns to our system fields.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Order ID Column</label>
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="order_id">Order No</SelectItem>
                  <SelectItem value="ref">Reference ID</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Status Column</label>
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="status">Current Status</SelectItem>
                  <SelectItem value="delivery_state">Delivery State</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="pt-4 border-t">
               <label className="text-sm font-medium mb-2 block">Status Mapping</label>
               <Table>
                 <TableHeader>
                   <TableRow>
                     <TableHead className="w-[150px]">CSV Value</TableHead>
                     <TableHead className="w-[30px]"></TableHead>
                     <TableHead>System Status</TableHead>
                   </TableRow>
                 </TableHeader>
                 <TableBody>
                   <TableRow>
                     <TableCell className="font-mono text-xs">DELIVERED / DELIVERED_SUCCESS</TableCell>
                     <TableCell><ArrowRight className="w-4 h-4 text-muted-foreground" /></TableCell>
                     <TableCell>
                        <Select defaultValue="delivered">
                          <SelectTrigger className="h-8" data-testid="select-delivered-mapping">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="delivered">Delivered</SelectItem>
                            <SelectItem value="rto">RTO</SelectItem>
                          </SelectContent>
                        </Select>
                     </TableCell>
                   </TableRow>
                   <TableRow>
                     <TableCell className="font-mono text-xs">RTO / RTO_INITIATED</TableCell>
                     <TableCell><ArrowRight className="w-4 h-4 text-muted-foreground" /></TableCell>
                     <TableCell>
                        <Select defaultValue="rto">
                          <SelectTrigger className="h-8" data-testid="select-rto-mapping">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="delivered">Delivered</SelectItem>
                            <SelectItem value="rto">RTO</SelectItem>
                          </SelectContent>
                        </Select>
                     </TableCell>
                   </TableRow>
                   <TableRow>
                     <TableCell className="font-mono text-xs">FAILED_DELIVERY</TableCell>
                     <TableCell><ArrowRight className="w-4 h-4 text-muted-foreground" /></TableCell>
                     <TableCell>
                        <Select defaultValue="rto">
                          <SelectTrigger className="h-8" data-testid="select-failed-mapping">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="delivered">Delivered</SelectItem>
                            <SelectItem value="rto">RTO</SelectItem>
                            <SelectItem value="in_transit">In Transit</SelectItem>
                          </SelectContent>
                        </Select>
                     </TableCell>
                   </TableRow>
                   <TableRow>
                     <TableCell className="font-mono text-xs">NDR / ATTEMPTED_DELIVERY</TableCell>
                     <TableCell><ArrowRight className="w-4 h-4 text-muted-foreground" /></TableCell>
                     <TableCell>
                        <Select defaultValue="in_transit">
                          <SelectTrigger className="h-8" data-testid="select-ndr-mapping">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="delivered">Delivered</SelectItem>
                            <SelectItem value="rto">RTO</SelectItem>
                            <SelectItem value="in_transit">In Transit</SelectItem>
                          </SelectContent>
                        </Select>
                     </TableCell>
                   </TableRow>
                 </TableBody>
               </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
