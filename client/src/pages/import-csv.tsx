import { useState, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2, Truck, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchOrders } from "@/lib/api";
import { useStoreId } from "@/lib/store";

interface CSVRow {
  [key: string]: string;
}

interface UpdateResult {
  success: number;
  failed: number;
  skipped: number;
  errors: string[];
}

const VALID_STATUSES = ['Delivered', 'RTO', 'Cancelled', 'In Transit'];

export default function UpdateStatus() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<CSVRow[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [orderIdColumn, setOrderIdColumn] = useState<string>("");
  const [statusColumn, setStatusColumn] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<UpdateResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: orders = [], isLoading: ordersLoading } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: () => fetchOrders(storeId),
    enabled: !!storeId,
  });

  const pendingOrders = orders.filter((o: any) => {
    const status = o.status.toLowerCase();
    return status === 'in transit' || status === 'ndr' || status === 'pending';
  });

  const parseCSV = (text: string): { data: CSVRow[]; columns: string[] } => {
    const lines = text.trim().split('\n');
    if (lines.length < 2) return { data: [], columns: [] };
    
    const headers = lines[0].split(',').map(h => h.trim().replace(/^["']|["']$/g, ''));
    const data: CSVRow[] = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim().replace(/^["']|["']$/g, ''));
      const row: CSVRow = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });
      data.push(row);
    }
    
    return { data, columns: headers };
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    
    setFile(selectedFile);
    setResult(null);
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const { data, columns: cols } = parseCSV(text);
      setCsvData(data);
      setColumns(cols);
      
      const orderCol = cols.find(c => 
        c.toLowerCase().includes('order') || 
        c.toLowerCase().includes('id') ||
        c.toLowerCase().includes('number')
      );
      const statusCol = cols.find(c => 
        c.toLowerCase().includes('status') || 
        c.toLowerCase().includes('delivery') ||
        c.toLowerCase().includes('state')
      );
      
      if (orderCol) setOrderIdColumn(orderCol);
      if (statusCol) setStatusColumn(statusCol);
    };
    reader.readAsText(selectedFile);
  };

  const normalizeStatus = (status: string): string | null => {
    const s = status.toLowerCase().trim();
    
    // Check RTO FIRST before Delivered, so "RTO Delivered" is caught as RTO
    if (s.includes('rto') || s.includes('return') || s.includes('failed') || 
        s === 'rto_initiated' || s === 'rto_delivered' || s === 'returned') {
      return 'RTO';
    }
    
    if (s.includes('delivered') || s === 'dlvd' || s === 'del') {
      return 'Delivered';
    }
    
    if (s.includes('cancel') || s === 'cancelled' || s === 'canceled') {
      return 'Cancelled';
    }
    
    if (s.includes('ndr') || s === 'ndr' || s.includes('attempted') || s === 'attempted') {
      return 'NDR';
    }
    
    if (s.includes('created') || s === 'created') {
      return 'Created';
    }
    
    if (s.includes('in transit') || s.includes('transit') || s.includes('pending') || s === 'undelivered') {
      return 'In Transit';
    }
    
    return null;
  };

  const handleUpload = async () => {
    if (!orderIdColumn || !statusColumn) {
      toast({
        title: "Select Columns",
        description: "Please select both Order ID and Status columns",
        variant: "destructive"
      });
      return;
    }
    
    setIsUploading(true);
    setResult(null);
    
    try {
      const validUpdates: Array<{orderNumber: string; status: string}> = [];
      const skippedRows: string[] = [];
      
      csvData.forEach(row => {
        const orderNumber = row[orderIdColumn]?.toString().trim();
        const rawStatus = row[statusColumn] || '';
        const normalizedStatus = normalizeStatus(rawStatus);
        
        if (!orderNumber) return;
        
        if (!normalizedStatus) {
          skippedRows.push(`${orderNumber}: Unknown status "${rawStatus}"`);
          return;
        }
        
        validUpdates.push({ orderNumber, status: normalizedStatus });
      });
      
      const response = await fetch('/api/orders/bulk-update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: validUpdates })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        setResult({
          ...data,
          skipped: skippedRows.length,
          errors: [...(data.errors || []), ...skippedRows]
        });
        queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
        queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
        toast({
          title: "Status Updated",
          description: `Updated ${data.success} orders${skippedRows.length > 0 ? `, skipped ${skippedRows.length}` : ''}`,
        });
      } else {
        toast({
          title: "Update Failed",
          description: data.error || "Failed to update orders",
          variant: "destructive"
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to process CSV file",
        variant: "destructive"
      });
    } finally {
      setIsUploading(false);
    }
  };

  const downloadTemplate = () => {
    const template = "Order ID,Status\n#1001,Delivered\n#1002,RTO\n#1003,Cancelled";
    const blob = new Blob([template], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'status_update_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight font-display" data-testid="page-title">Update Status</h2>
          <p className="text-muted-foreground mt-2">Update delivery statuses from your courier's CSV export.</p>
        </div>
        <Button variant="outline" className="gap-2" onClick={downloadTemplate} data-testid="download-template">
          <FileSpreadsheet className="w-4 h-4" />
          Download Template
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-600" />
              <CardTitle>Orders Pending Delivery Status</CardTitle>
            </div>
            <Badge variant="secondary" className="text-lg px-3 py-1">
              {pendingOrders.length}
            </Badge>
          </div>
          <CardDescription>
            These orders are "In Transit" and need delivery status updates from your courier.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {ordersLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : pendingOrders.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <CheckCircle className="h-12 w-12 mx-auto mb-3 text-green-500" />
              <p className="font-medium">All orders have delivery status!</p>
              <p className="text-sm">No pending orders need status updates.</p>
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto border rounded-lg">
              <Table>
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead>Order #</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingOrders.slice(0, 50).map((order: any) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-mono font-medium">{order.orderNumber}</TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {order.items[0]?.name || 'Unknown'}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(order.orderDate).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short'
                        })}
                      </TableCell>
                      <TableCell className="text-right">
                        ₹{Number(order.sellingPrice).toLocaleString('en-IN')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {pendingOrders.length > 50 && (
                <div className="text-center py-2 text-sm text-muted-foreground border-t">
                  Showing 50 of {pendingOrders.length} orders
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>1. Upload CSV File</CardTitle>
            <CardDescription>Upload CSV from your courier (Pickify, Shiprocket, etc.)</CardDescription>
          </CardHeader>
          <CardContent>
            <input 
              type="file" 
              ref={fileInputRef}
              accept=".csv"
              onChange={handleFileSelect}
              className="hidden"
              data-testid="file-input"
            />
            <div 
              className="border-2 border-dashed rounded-lg p-12 flex flex-col items-center justify-center text-center hover:bg-muted/50 transition-colors cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-area"
            >
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Upload className="w-6 h-6 text-primary" />
              </div>
              {file ? (
                <>
                  <h3 className="font-medium mb-1 text-green-600">{file.name}</h3>
                  <p className="text-sm text-muted-foreground">{csvData.length} rows found</p>
                </>
              ) : (
                <>
                  <h3 className="font-medium mb-1">Click to upload CSV</h3>
                  <p className="text-sm text-muted-foreground">CSV files only</p>
                </>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>2. Map Columns</CardTitle>
            <CardDescription>Select Order ID and Status columns.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <label className="text-sm font-medium">Order ID Column</label>
              <Select value={orderIdColumn} onValueChange={setOrderIdColumn} disabled={columns.length === 0}>
                <SelectTrigger data-testid="order-column-select">
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent className="max-h-60 overflow-y-auto">
                  {columns.map(col => (
                    <SelectItem key={col} value={col}>{col}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium">Status Column</label>
              <Select value={statusColumn} onValueChange={setStatusColumn} disabled={columns.length === 0}>
                <SelectTrigger data-testid="status-column-select">
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent className="max-h-60 overflow-y-auto">
                  {columns.map(col => (
                    <SelectItem key={col} value={col}>{col}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="pt-4 border-t">
              <label className="text-sm font-medium mb-2 block">Status Mapping</label>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Badge className="bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300">Delivered</Badge>
                  <span className="text-muted-foreground">DELIVERED, DLVD, DEL</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300">RTO</Badge>
                  <span className="text-muted-foreground">RTO, RETURNED, FAILED</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-300">Cancelled</Badge>
                  <span className="text-muted-foreground">CANCELLED, CANCELED</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300">In Transit</Badge>
                  <span className="text-muted-foreground">NDR, PENDING, ATTEMPTED</span>
                </div>
              </div>
            </div>
            
            <Button 
              className="w-full mt-4" 
              onClick={handleUpload}
              disabled={!file || !orderIdColumn || !statusColumn || isUploading}
              data-testid="update-button"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                'Update Status'
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {result.failed === 0 && result.skipped === 0 ? (
                <CheckCircle className="w-5 h-5 text-green-600" />
              ) : (
                <AlertCircle className="w-5 h-5 text-orange-600" />
              )}
              Update Results
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                <p className="text-2xl font-bold text-green-600">{result.success}</p>
                <p className="text-sm text-muted-foreground">Updated</p>
              </div>
              <div className="p-4 bg-red-50 dark:bg-red-950 rounded-lg">
                <p className="text-2xl font-bold text-red-600">{result.failed}</p>
                <p className="text-sm text-muted-foreground">Not Found</p>
              </div>
              <div className="p-4 bg-orange-50 dark:bg-orange-950 rounded-lg">
                <p className="text-2xl font-bold text-orange-600">{result.skipped || 0}</p>
                <p className="text-sm text-muted-foreground">Skipped</p>
              </div>
            </div>
            {result.errors.length > 0 && (
              <div className="mt-4 p-3 bg-muted rounded-lg max-h-40 overflow-y-auto">
                <p className="text-sm font-medium mb-2">Details:</p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  {result.errors.slice(0, 10).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {result.errors.length > 10 && (
                    <li className="font-medium">...and {result.errors.length - 10} more</li>
                  )}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {csvData.length > 0 && orderIdColumn && statusColumn && (() => {
        const validCount = csvData.filter(row => normalizeStatus(row[statusColumn] || '')).length;
        const invalidCount = csvData.length - validCount;
        
        return (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>CSV Preview</CardTitle>
              <div className="flex items-center gap-4 text-sm">
                <span className="flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                  <span className="font-medium">{validCount}</span> valid
                </span>
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-orange-600" />
                  <span className="font-medium">{invalidCount}</span> will skip
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-h-80 overflow-y-auto border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order ID</TableHead>
                  <TableHead>CSV Status</TableHead>
                  <TableHead>Will Map To</TableHead>
                  <TableHead>Valid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {csvData.map((row, i) => {
                  const rawStatus = row[statusColumn] || '';
                  const mapped = normalizeStatus(rawStatus);
                  return (
                    <TableRow key={i}>
                      <TableCell className="font-mono">{row[orderIdColumn]}</TableCell>
                      <TableCell>{rawStatus}</TableCell>
                      <TableCell className="font-medium">
                        {mapped || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        {mapped ? (
                          <CheckCircle className="w-4 h-4 text-green-600" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-orange-600" />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          </CardContent>
        </Card>
        );
      })()}
    </div>
  );
}
