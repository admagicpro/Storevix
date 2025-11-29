import { useState, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface CSVRow {
  [key: string]: string;
}

interface UpdateResult {
  success: number;
  failed: number;
  errors: string[];
}

export default function UpdateStatus() {
  const [file, setFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<CSVRow[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [orderIdColumn, setOrderIdColumn] = useState<string>("");
  const [statusColumn, setStatusColumn] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<UpdateResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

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
      
      // Auto-detect columns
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

  const normalizeStatus = (status: string): string => {
    const s = status.toLowerCase().trim();
    
    // Delivered mappings
    if (s.includes('delivered') || s === 'dlvd' || s === 'del') {
      return 'Delivered';
    }
    
    // RTO mappings
    if (s.includes('rto') || s.includes('return') || s.includes('failed') || 
        s === 'rto_initiated' || s === 'rto_delivered' || s === 'returned') {
      return 'RTO';
    }
    
    // Cancelled mappings
    if (s.includes('cancel') || s === 'cancelled' || s === 'canceled') {
      return 'Cancelled';
    }
    
    // NDR mappings (stays as In Transit)
    if (s.includes('ndr') || s.includes('attempted') || s === 'undelivered') {
      return 'In Transit';
    }
    
    // Default - keep as is but capitalize
    return status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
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
      const updates = csvData.map(row => ({
        orderNumber: row[orderIdColumn]?.toString().trim(),
        status: normalizeStatus(row[statusColumn] || '')
      })).filter(u => u.orderNumber && u.status);
      
      const response = await fetch('/api/orders/bulk-update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        setResult(data);
        toast({
          title: "Status Updated",
          description: `Successfully updated ${data.success} orders`,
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
    const template = "Order ID,Status\n#1001,Delivered\n#1002,RTO\n#1003,Cancelled\n#1004,NDR";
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
          <p className="text-muted-foreground mt-2">Update order delivery statuses from your courier's CSV export.</p>
        </div>
        <Button variant="outline" className="gap-2" onClick={downloadTemplate} data-testid="download-template">
          <FileSpreadsheet className="w-4 h-4" />
          Download Template
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>1. Upload CSV File</CardTitle>
            <CardDescription>Upload CSV file exported from your courier (Pickify, Shiprocket, etc.)</CardDescription>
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
            <CardDescription>Select which columns contain Order ID and Status.</CardDescription>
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
              <label className="text-sm font-medium mb-2 block">Status Mapping (Automatic)</label>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>CSV Value</TableHead>
                    <TableHead>Maps To</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-mono text-xs">DELIVERED, DLVD, DEL</TableCell>
                    <TableCell><span className="text-green-600 font-medium">Delivered</span></TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">RTO, RETURNED, FAILED</TableCell>
                    <TableCell><span className="text-red-600 font-medium">RTO</span></TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">CANCELLED, CANCELED</TableCell>
                    <TableCell><span className="text-orange-600 font-medium">Cancelled</span></TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono text-xs">NDR, ATTEMPTED, UNDELIVERED</TableCell>
                    <TableCell><span className="text-blue-600 font-medium">In Transit (NDR)</span></TableCell>
                  </TableRow>
                </TableBody>
              </Table>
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
              {result.failed === 0 ? (
                <CheckCircle className="w-5 h-5 text-green-600" />
              ) : (
                <AlertCircle className="w-5 h-5 text-orange-600" />
              )}
              Update Results
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                <p className="text-2xl font-bold text-green-600">{result.success}</p>
                <p className="text-sm text-muted-foreground">Orders Updated</p>
              </div>
              <div className="p-4 bg-red-50 dark:bg-red-950 rounded-lg">
                <p className="text-2xl font-bold text-red-600">{result.failed}</p>
                <p className="text-sm text-muted-foreground">Failed</p>
              </div>
            </div>
            {result.errors.length > 0 && (
              <div className="mt-4 p-3 bg-muted rounded-lg">
                <p className="text-sm font-medium mb-2">Errors:</p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  {result.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {result.errors.length > 5 && (
                    <li>...and {result.errors.length - 5} more</li>
                  )}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {csvData.length > 0 && orderIdColumn && statusColumn && (
        <Card>
          <CardHeader>
            <CardTitle>Preview (First 10 rows)</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order ID</TableHead>
                  <TableHead>CSV Status</TableHead>
                  <TableHead>Will Map To</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {csvData.slice(0, 10).map((row, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono">{row[orderIdColumn]}</TableCell>
                    <TableCell>{row[statusColumn]}</TableCell>
                    <TableCell className="font-medium">{normalizeStatus(row[statusColumn] || '')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
