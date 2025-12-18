import { useState, useRef, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2, X, ArrowRight, Layers, Clock, FileText, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStoreId } from "@/lib/store";
import { motion, AnimatePresence } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";

interface CSVRow {
  [key: string]: string;
}

interface SheetData {
  name: string;
  columns: string[];
  data: CSVRow[];
  orderIdColumn: string;
  statusColumn: string;
  orderIdConfidence?: number;
  statusConfidence?: number;
  isAutoDetecting?: boolean;
}

interface UpdateResult {
  success: number;
  failed: number;
  skipped: number;
  errors: string[];
}

interface CsvImportProgress {
  storeId: number;
  status: 'idle' | 'processing' | 'completed' | 'error';
  totalOrders: number;
  processedOrders: number;
  successCount: number;
  failedCount: number;
  message: string;
  filename: string;
}

const VALID_STATUSES = ['Delivered', 'RTO', 'Lost', 'Cancelled', 'In Transit', 'NDR', 'Created', 'Manifested'];

export default function UpdateStatus() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [result, setResult] = useState<UpdateResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [backgroundProgress, setBackgroundProgress] = useState<CsvImportProgress | null>(null);
  const [autoSyncPending, setAutoSyncPending] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // WebSocket listener for real-time progress updates
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'csv_import_progress' && data.data?.storeId === storeId) {
          setBackgroundProgress(data.data);
          // Update progress bar from real data
          if (data.data.totalOrders > 0) {
            const percent = Math.round((data.data.processedOrders / data.data.totalOrders) * 100);
            setUploadProgress(percent);
          }
        }
        if (data.type === 'csv_import_complete' && data.data?.storeId === storeId) {
          // Show completion notification
          toast({
            title: "CSV Import Complete",
            description: `Updated ${data.data.success} orders${data.data.failed > 0 ? `, ${data.data.failed} failed` : ''}`,
          });
          // Invalidate queries to refresh data
          queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
          queryClient.invalidateQueries({ queryKey: ["/api/dashboard/kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ['/api/stores', storeId, 'csv-info'] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
          setIsUploading(false);
          setIsProcessing(false);
        }
      } catch (e) {
        // Ignore parse errors
      }
    };

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [storeId, queryClient, toast]);

  // Fetch CSV info (last uploaded file and date)
  const { data: csvInfo } = useQuery({
    queryKey: ['/api/stores', storeId, 'csv-info'],
    queryFn: async () => {
      if (!storeId) return null;
      const res = await fetch(`/api/stores/${storeId}/csv-info`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId
  });

  // Fetch sync times for consistency
  const { data: syncTimes } = useQuery({
    queryKey: ["syncTimes", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/sync-times?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 30000,
  });

  // Fetch all orders to show pending count
  const { data: orders = [] } = useQuery({
    queryKey: ["orders", storeId],
    queryFn: async () => {
      if (!storeId) return [];
      const res = await fetch(`/api/orders?storeId=${storeId}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!storeId
  });

  // Fetch orders never updated via CSV
  const { data: neverUpdatedOrders = [] } = useQuery({
    queryKey: ['/api/orders/never-updated', storeId],
    queryFn: async () => {
      if (!storeId) return [];
      const res = await fetch(`/api/orders/never-updated?storeId=${storeId}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!storeId
  });

  // Calculate status counts
  const statusCounts = {
    total: orders.length,
    created: orders.filter((o: any) => o.status?.toLowerCase() === 'created').length,
    manifested: orders.filter((o: any) => o.status?.toLowerCase() === 'manifested').length,
    delivered: orders.filter((o: any) => o.status?.toLowerCase() === 'delivered').length,
    rto: orders.filter((o: any) => o.status?.toLowerCase() === 'rto').length,
    ndr: orders.filter((o: any) => o.status?.toLowerCase() === 'ndr').length,
    cancelled: orders.filter((o: any) => o.status?.toLowerCase() === 'cancelled').length,
    inTransit: orders.filter((o: any) => o.status?.toLowerCase() === 'in transit').length,
  };

  useEffect(() => {
    if (!isUploading) {
      setUploadProgress(0);
      return;
    }
    
    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 15;
      if (progress > 90) progress = 90;
      setUploadProgress(Math.min(progress, 90));
    }, 200);

    return () => clearInterval(interval);
  }, [isUploading]);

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

  // Simple fallback detection based on column names
  const simpleAutoDetectColumns = (columns: string[]): { orderId: string; status: string } => {
    const orderCol = columns.find(c => 
      c.toLowerCase().includes('order') || 
      c.toLowerCase().includes('awb') ||
      c.toLowerCase() === 'id' ||
      c.toLowerCase().includes('number')
    ) || "";
    
    const statusCol = columns.find(c => 
      c.toLowerCase().includes('status') || 
      c.toLowerCase().includes('delivery') ||
      c.toLowerCase().includes('state')
    ) || "";
    
    return { orderId: orderCol, status: statusCol };
  };

  // Smart auto-detection that compares CSV data against actual orders in database
  const smartAutoDetectColumns = async (
    columns: string[], 
    data: CSVRow[]
  ): Promise<{ 
    orderId: string; 
    status: string; 
    orderIdConfidence: number; 
    statusConfidence: number 
  }> => {
    if (!storeId || data.length === 0) {
      const fallback = simpleAutoDetectColumns(columns);
      return { ...fallback, orderIdConfidence: 0, statusConfidence: 0 };
    }

    try {
      // Prepare column samples
      const columnSamples = columns.map(col => ({
        column: col,
        values: data.slice(0, 200).map(row => row[col]).filter(v => v)
      }));

      const response = await fetch('/api/orders/auto-detect-columns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, columnSamples })
      });

      if (!response.ok) {
        throw new Error('Auto-detect API failed');
      }

      const result = await response.json();
      
      return {
        orderId: result.orderIdColumn || simpleAutoDetectColumns(columns).orderId,
        status: result.statusColumn || simpleAutoDetectColumns(columns).status,
        orderIdConfidence: result.orderIdConfidence || 0,
        statusConfidence: result.statusConfidence || 0
      };
    } catch (error) {
      console.error('Smart auto-detect failed, using fallback:', error);
      const fallback = simpleAutoDetectColumns(columns);
      return { ...fallback, orderIdConfidence: 0, statusConfidence: 0 };
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    
    setFile(selectedFile);
    setResult(null);
    setIsProcessing(true);
    
    const fileName = selectedFile.name.toLowerCase();
    
    if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
      try {
        const XLSX = await import('xlsx');
        const arrayBuffer = await selectedFile.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
        
        // First pass: parse sheets with simple detection
        const parsedSheets: SheetData[] = workbook.SheetNames.map(sheetName => {
          const worksheet = workbook.Sheets[sheetName];
          const jsonData = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 });
          
          if (jsonData.length < 2) {
            return {
              name: sheetName,
              columns: [],
              data: [],
              orderIdColumn: "",
              statusColumn: "",
              isAutoDetecting: true
            };
          }
          
          const headerRow = jsonData[0] as unknown[];
          const headers = headerRow.map(h => String(h || '').trim());
          const data: CSVRow[] = [];
          
          for (let i = 1; i < jsonData.length; i++) {
            const row: CSVRow = {};
            const values = jsonData[i] as unknown[];
            headers.forEach((header, index) => {
              row[header] = String(values?.[index] ?? '').trim();
            });
            if (Object.values(row).some(v => v)) {
              data.push(row);
            }
          }
          
          const { orderId, status } = simpleAutoDetectColumns(headers);
          
          return {
            name: sheetName,
            columns: headers.filter(h => h),
            data,
            orderIdColumn: orderId,
            statusColumn: status,
            isAutoDetecting: true
          };
        }).filter(s => s.data.length > 0);
        
        setSheets(parsedSheets);
        if (parsedSheets.length > 0) {
          setActiveSheet(parsedSheets[0].name);
        }
        setIsProcessing(false);
        
        // Second pass: run smart detection asynchronously for each sheet
        for (const sheet of parsedSheets) {
          if (sheet.columns.length > 0 && sheet.data.length > 0) {
            smartAutoDetectColumns(sheet.columns, sheet.data)
              .then(result => {
                setSheets(prev => prev.map(s => 
                  s.name === sheet.name ? {
                    ...s,
                    orderIdColumn: result.orderId || s.orderIdColumn,
                    statusColumn: result.status || s.statusColumn,
                    orderIdConfidence: result.orderIdConfidence,
                    statusConfidence: result.statusConfidence,
                    isAutoDetecting: false
                  } : s
                ));
              })
              .catch(() => {
                // Clear detecting state on error
                setSheets(prev => prev.map(s => 
                  s.name === sheet.name ? { ...s, isAutoDetecting: false, orderIdConfidence: 0, statusConfidence: 0 } : s
                ));
              });
          } else {
            // No data to detect, clear the flag
            setSheets(prev => prev.map(s => 
              s.name === sheet.name ? { ...s, isAutoDetecting: false } : s
            ));
          }
        }
      } catch (error) {
        console.error('Excel parse error:', error);
        toast({
          title: "Error",
          description: "Failed to parse Excel file",
          variant: "destructive"
        });
        setIsProcessing(false);
      }
    } else {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const text = event.target?.result as string;
        const { data, columns } = parseCSV(text);
        const { orderId, status } = simpleAutoDetectColumns(columns);
        
        // Set initial sheet with simple detection
        setSheets([{
          name: "Sheet 1",
          columns,
          data,
          orderIdColumn: orderId,
          statusColumn: status,
          isAutoDetecting: true
        }]);
        setActiveSheet("Sheet 1");
        setIsProcessing(false);
        
        // Run smart detection asynchronously with error handling
        try {
          const result = await smartAutoDetectColumns(columns, data);
          setSheets([{
            name: "Sheet 1",
            columns,
            data,
            orderIdColumn: result.orderId || orderId,
            statusColumn: result.status || status,
            orderIdConfidence: result.orderIdConfidence,
            statusConfidence: result.statusConfidence,
            isAutoDetecting: false
          }]);
        } catch {
          // Clear detecting state on error
          setSheets([{
            name: "Sheet 1",
            columns,
            data,
            orderIdColumn: orderId,
            statusColumn: status,
            orderIdConfidence: 0,
            statusConfidence: 0,
            isAutoDetecting: false
          }]);
        }
      };
      reader.readAsText(selectedFile);
    }
  };

  const updateSheetMapping = (sheetName: string, field: 'orderIdColumn' | 'statusColumn', value: string) => {
    setSheets(prev => prev.map(sheet => {
      if (sheet.name !== sheetName) return sheet;
      // Preserve other fields, set confidence to 0 for manual override (keeps badge visible)
      const confidenceField = field === 'orderIdColumn' ? 'orderIdConfidence' : 'statusConfidence';
      return { ...sheet, [field]: value, [confidenceField]: 0 };
    }));
  };

  const normalizeStatus = (status: string): string | null => {
    const s = status.toLowerCase().trim();
    
    // Regex patterns for comprehensive status detection
    // Lost is separate - you lose the product (COGS + Shipping + Ads loss)
    const lostPattern = /\b(lost|missing|destroyed|damaged)\b/i;
    // RTO = product returned, only shipping + ads loss
    const rtoPattern = /\b(rto|return(ed)?|rejected|refused|undeliverable|rto_initiated|rto_delivered)\b/i;
    const deliveredPattern = /\b(deliver(ed)?|dlvd|del|pod|completed|success(ful)?)\b/i;
    const cancelledPattern = /\b(cancel(l?ed)?|void(ed)?|abort(ed)?)\b/i;
    // NDR = failed delivery attempt, still has chance to deliver
    const ndrPattern = /\b(ndr|attempted?|ofd|out.?for.?delivery|re.?attempt|fake.?attempt|fail(ed)?)\b/i;
    const manifestedPattern = /\b(manifested?|new|booked|created?|placed|confirmed|ready)\b/i;
    const transitPattern = /\b(transit|pending|shipped|dispatch(ed)?|in.?transit|undelivered|on.?the.?way|picked.?up)\b/i;
    
    // Check Lost first (more specific)
    if (lostPattern.test(s)) {
      return 'Lost';
    }
    
    if (rtoPattern.test(s)) {
      return 'RTO';
    }
    
    if (deliveredPattern.test(s)) {
      return 'Delivered';
    }
    
    if (cancelledPattern.test(s)) {
      return 'Cancelled';
    }
    
    if (ndrPattern.test(s)) {
      return 'NDR';
    }
    
    if (manifestedPattern.test(s)) {
      return 'Manifested';
    }
    
    if (transitPattern.test(s)) {
      return 'In Transit';
    }
    
    return null;
  };

  const getActiveSheet = (): SheetData | undefined => {
    return sheets.find(s => s.name === activeSheet);
  };

  const handleUpload = async () => {
    const sheetsToProcess = sheets.filter(s => s.orderIdColumn && s.statusColumn && s.data.length > 0);
    
    if (sheetsToProcess.length === 0) {
      toast({
        title: "Map Columns",
        description: "Please map AWB and Status columns for at least one sheet",
        variant: "destructive"
      });
      return;
    }
    
    setIsUploading(true);
    setIsProcessing(true);
    setResult(null);
    setBackgroundProgress(null);
    setUploadProgress(0);
    
    try {
      const validUpdates: Array<{awb: string; status: string}> = [];
      const skippedRows: string[] = [];
      
      sheetsToProcess.forEach(sheet => {
        sheet.data.forEach(row => {
          const awb = row[sheet.orderIdColumn]?.toString().trim();
          const rawStatus = row[sheet.statusColumn] || '';
          const normalizedStatus = normalizeStatus(rawStatus);
          
          if (!awb) return;
          
          if (!normalizedStatus) {
            skippedRows.push(`${awb}: Unknown status "${rawStatus}"`);
            return;
          }
          
          validUpdates.push({ awb, status: normalizedStatus });
        });
      });
      
      // Use background processing mode - allows navigation while importing
      const response = await fetch('/api/orders/bulk-update-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          updates: validUpdates,
          filename: file?.name || 'unknown.csv',
          storeId: storeId,
          background: true  // Enable background processing
        })
      });
      
      const data = await response.json();
      
      if (response.ok && data.started) {
        // Background processing started - show initial progress
        toast({
          title: "CSV Import Started",
          description: `Processing ${validUpdates.length} orders in background. You can navigate away - we'll notify you when complete.`,
        });
        // Don't reset isUploading - WebSocket will handle completion
      } else if (response.ok) {
        // Synchronous completion (backward compatibility)
        setUploadProgress(100);
        await new Promise(resolve => setTimeout(resolve, 300));
        setResult({
          ...data,
          skipped: skippedRows.length,
          errors: [...(data.errors || []), ...skippedRows]
        });
        queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
        queryClient.invalidateQueries({ queryKey: ["/api/dashboard/kpis", storeId] });
        toast({
          title: "Status Updated",
          description: `Updated ${data.success} orders${skippedRows.length > 0 ? `, skipped ${skippedRows.length}` : ''}`,
        });
        setIsUploading(false);
        setIsProcessing(false);
      } else {
        toast({
          title: "Update Failed",
          description: data.error || "Failed to update orders",
          variant: "destructive"
        });
        setIsUploading(false);
        setIsProcessing(false);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to process file",
        variant: "destructive"
      });
      setIsUploading(false);
      setIsProcessing(false);
    }
  };

  const resetUpload = () => {
    setFile(null);
    setSheets([]);
    setActiveSheet("");
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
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

  const currentSheet = getActiveSheet();
  const totalRows = sheets.reduce((sum, s) => sum + s.data.length, 0);
  const mappedSheets = sheets.filter(s => s.orderIdColumn && s.statusColumn);
  const hasDifferentFormats = sheets.length > 1 && new Set(sheets.map(s => s.columns.join(','))).size > 1;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-display" data-testid="page-title">Update Status</h2>
          <p className="text-sm text-muted-foreground mt-1">Upload courier CSV/Excel to update delivery statuses</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2" onClick={downloadTemplate} data-testid="download-template">
          <FileSpreadsheet className="w-4 h-4" />
          Download Template
        </Button>
      </div>

      {/* Status Counts - Compact */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 w-full">
        <div className="bg-gradient-to-br from-indigo-500/10 to-indigo-500/5 border border-indigo-200/50 dark:border-indigo-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">Total</div>
          <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{statusCounts.total}</div>
        </div>
        <div className="bg-gradient-to-br from-slate-500/10 to-slate-500/5 border border-slate-200/50 dark:border-slate-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">Created</div>
          <div className="text-sm font-bold text-slate-600 dark:text-slate-400">{statusCounts.created}</div>
        </div>
        <div className="bg-gradient-to-br from-cyan-500/10 to-cyan-500/5 border border-cyan-200/50 dark:border-cyan-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">Manifested</div>
          <div className="text-sm font-bold text-cyan-600 dark:text-cyan-400">{statusCounts.manifested}</div>
        </div>
        <div className="bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-200/50 dark:border-emerald-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">Delivered</div>
          <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{statusCounts.delivered}</div>
        </div>
        <div className="bg-gradient-to-br from-rose-500/10 to-rose-500/5 border border-rose-200/50 dark:border-rose-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">RTO</div>
          <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{statusCounts.rto}</div>
        </div>
        <div className="bg-gradient-to-br from-orange-500/10 to-orange-500/5 border border-orange-200/50 dark:border-orange-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">NDR</div>
          <div className="text-sm font-bold text-orange-600 dark:text-orange-400">{statusCounts.ndr}</div>
        </div>
        <div className="bg-gradient-to-br from-yellow-500/10 to-yellow-500/5 border border-yellow-200/50 dark:border-yellow-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">Cancelled</div>
          <div className="text-sm font-bold text-yellow-600 dark:text-yellow-400">{statusCounts.cancelled}</div>
        </div>
        <div className="bg-gradient-to-br from-blue-500/10 to-blue-500/5 border border-blue-200/50 dark:border-blue-800/50 rounded p-1.5">
          <div className="text-[9px] font-medium text-muted-foreground uppercase">In Transit</div>
          <div className="text-sm font-bold text-blue-600 dark:text-blue-400">{statusCounts.inTransit}</div>
        </div>
      </div>

      {/* Last CSV Info */}
      {csvInfo?.lastCsvFilename && (
        <Card className="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-full">
                <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-blue-900 dark:text-blue-100">Last CSV Import</p>
                <p className="text-xs text-blue-700 dark:text-blue-300">
                  <span className="font-medium">{csvInfo.lastCsvFilename}</span>
                  {(syncTimes?.csv || csvInfo.lastCsvUpdateDate) && (
                    <span className="ml-2">
                      • {formatDistanceToNow(new Date(syncTimes?.csv || csvInfo.lastCsvUpdateDate), { addSuffix: true })}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {!file ? (
        <Card>
          <CardContent className="pt-6">
            <input 
              type="file" 
              ref={fileInputRef}
              accept=".csv,.xlsx,.xls"
              onChange={handleFileSelect}
              className="hidden"
              data-testid="file-input"
            />
            <div 
              className="border-2 border-dashed rounded-xl p-12 flex flex-col items-center justify-center text-center hover:bg-muted/50 hover:border-primary/50 transition-all cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-area"
            >
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Upload className="w-8 h-8 text-primary" />
              </div>
              <h3 className="font-semibold text-lg mb-1">Upload CSV or Excel File</h3>
              <p className="text-sm text-muted-foreground mb-4">Drag and drop or click to browse</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="secondary">.csv</Badge>
                <Badge variant="secondary">.xlsx</Badge>
                <Badge variant="secondary">.xls</Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                    <FileSpreadsheet className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <CardTitle className="text-base">{file.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {sheets.length} sheet{sheets.length !== 1 ? 's' : ''} • {totalRows} rows total
                    </CardDescription>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={resetUpload} className="gap-1">
                  <X className="w-4 h-4" />
                  Remove
                </Button>
              </div>
            </CardHeader>
          </Card>

          {isProcessing ? (
            <Card>
              <CardContent className="py-12 flex flex-col items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary mb-4" />
                <p className="text-sm text-muted-foreground">Processing file...</p>
              </CardContent>
            </Card>
          ) : sheets.length > 0 && (
            <>
              {hasDifferentFormats && (
                <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg text-sm">
                  <Layers className="w-4 h-4 text-amber-600" />
                  <span className="text-amber-800 dark:text-amber-200">
                    Sheets have different column formats. Map each sheet separately below.
                  </span>
                </div>
              )}

              {sheets.length > 1 ? (
                <Tabs value={activeSheet} onValueChange={setActiveSheet}>
                  <TabsList className="w-full justify-start overflow-x-auto">
                    {sheets.map(sheet => (
                      <TabsTrigger key={sheet.name} value={sheet.name} className="gap-2">
                        {sheet.name}
                        <Badge variant="secondary" className="text-[10px] px-1.5">
                          {sheet.data.length}
                        </Badge>
                        {sheet.orderIdColumn && sheet.statusColumn && (
                          <CheckCircle className="w-3 h-3 text-green-500" />
                        )}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  
                  {sheets.map(sheet => (
                    <TabsContent key={sheet.name} value={sheet.name} className="mt-4">
                      <SheetMappingCard 
                        sheet={sheet} 
                        onUpdateMapping={updateSheetMapping}
                        normalizeStatus={normalizeStatus}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              ) : currentSheet && (
                <SheetMappingCard 
                  sheet={currentSheet} 
                  onUpdateMapping={updateSheetMapping}
                  normalizeStatus={normalizeStatus}
                />
              )}

              <Card>
                <CardContent className="py-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4 text-sm">
                        {backgroundProgress?.status === 'processing' ? (
                          <motion.span 
                            className="text-muted-foreground"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                          >
                            Processing: <motion.span 
                              key={backgroundProgress.processedOrders}
                              initial={{ scale: 1.1, color: '#10b981' }}
                              animate={{ scale: 1, color: 'inherit' }}
                              className="font-bold text-emerald-600"
                            >
                              {backgroundProgress.processedOrders}
                            </motion.span>
                            <span className="text-muted-foreground"> / {backgroundProgress.totalOrders} orders</span>
                            <span className="ml-2 text-emerald-600">({backgroundProgress.successCount} updated</span>
                            {backgroundProgress.failedCount > 0 && (
                              <span className="text-rose-500">, {backgroundProgress.failedCount} failed</span>
                            )}
                            <span className="text-emerald-600">)</span>
                          </motion.span>
                        ) : (
                          <span className="text-muted-foreground">
                            Ready to update: <span className="font-medium text-foreground">{mappedSheets.reduce((sum, s) => sum + s.data.length, 0)} rows</span> from {mappedSheets.length} sheet{mappedSheets.length !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <AnimatePresence>
                          {isUploading && (
                            <motion.div 
                              initial={{ opacity: 0, x: 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: 10 }}
                              className="flex items-center gap-2"
                            >
                              <motion.span 
                                key={Math.round(uploadProgress)}
                                initial={{ scale: 1.3, color: '#10b981' }}
                                animate={{ scale: 1, color: '#6366f1' }}
                                transition={{ duration: 0.3 }}
                                className="text-lg font-bold text-primary tabular-nums min-w-[4ch]"
                              >
                                {Math.round(uploadProgress)}%
                              </motion.span>
                            </motion.div>
                          )}
                        </AnimatePresence>
                        <Button 
                          onClick={handleUpload}
                          disabled={mappedSheets.length === 0 || isUploading}
                          className="gap-2 min-w-[140px]"
                          data-testid="update-button"
                        >
                          {isUploading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Updating...
                            </>
                          ) : (
                            <>
                              Update Status
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                    <AnimatePresence>
                      {isUploading && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="space-y-1"
                        >
                          <Progress value={uploadProgress} className="h-3" />
                          {backgroundProgress?.status === 'processing' && (
                            <motion.p 
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              className="text-xs text-muted-foreground text-center"
                            >
                              {backgroundProgress.message} - You can navigate away, we'll notify you when done
                            </motion.p>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {result && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  {result.failed === 0 && result.skipped === 0 ? (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-orange-600" />
                  )}
                  Update Results
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 bg-green-50 dark:bg-green-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold text-green-600">{result.success}</p>
                    <p className="text-xs text-muted-foreground">Updated</p>
                  </div>
                  <div className="p-3 bg-red-50 dark:bg-red-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold text-red-600">{result.failed}</p>
                    <p className="text-xs text-muted-foreground">Not Found</p>
                  </div>
                  <div className="p-3 bg-orange-50 dark:bg-orange-950/30 rounded-lg text-center">
                    <p className="text-2xl font-bold text-orange-600">{result.skipped || 0}</p>
                    <p className="text-xs text-muted-foreground">Skipped</p>
                  </div>
                </div>
                {result.errors.length > 0 && (
                  <div className="mt-3 p-2 bg-muted rounded-lg max-h-32 overflow-y-auto">
                    <p className="text-xs font-medium mb-1">Details:</p>
                    <ul className="text-xs text-muted-foreground space-y-0.5">
                      {result.errors.slice(0, 5).map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                      {result.errors.length > 5 && (
                        <li className="font-medium">...and {result.errors.length - 5} more</li>
                      )}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function SheetMappingCard({ 
  sheet, 
  onUpdateMapping,
  normalizeStatus 
}: { 
  sheet: SheetData; 
  onUpdateMapping: (sheetName: string, field: 'orderIdColumn' | 'statusColumn', value: string) => void;
  normalizeStatus: (status: string) => string | null;
}) {
  const validCount = sheet.data.filter(row => 
    sheet.statusColumn && normalizeStatus(row[sheet.statusColumn] || '')
  ).length;
  const invalidCount = sheet.data.length - validCount;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Column Mapping</CardTitle>
          <CardDescription className="text-xs">Map your file columns to Order ID and Status</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">AWB Column</label>
                {sheet.isAutoDetecting ? (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Detecting...
                  </span>
                ) : sheet.orderIdConfidence !== undefined && sheet.orderIdConfidence > 0 ? (
                  <Badge 
                    variant="outline" 
                    className={`text-[10px] px-1.5 py-0 ${
                      sheet.orderIdConfidence >= 70 
                        ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800' 
                        : sheet.orderIdConfidence >= 30
                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800'
                        : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800'
                    }`}
                  >
                    {sheet.orderIdConfidence >= 70 ? '✓' : '!'} {sheet.orderIdConfidence}% match
                  </Badge>
                ) : null}
              </div>
              <Select 
                value={sheet.orderIdColumn} 
                onValueChange={(v) => onUpdateMapping(sheet.name, 'orderIdColumn', v)}
              >
                <SelectTrigger data-testid="order-column-select" className="h-9">
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent className="max-h-60 overflow-y-auto">
                  {sheet.columns.map(col => (
                    <SelectItem key={col} value={col}>{col}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Status Column</label>
                {sheet.isAutoDetecting ? (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Detecting...
                  </span>
                ) : sheet.statusConfidence !== undefined && sheet.statusConfidence > 0 ? (
                  <Badge 
                    variant="outline" 
                    className={`text-[10px] px-1.5 py-0 ${
                      sheet.statusConfidence >= 70 
                        ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800' 
                        : sheet.statusConfidence >= 30
                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800'
                        : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800'
                    }`}
                  >
                    {sheet.statusConfidence >= 70 ? '✓' : '!'} {sheet.statusConfidence}% match
                  </Badge>
                ) : null}
              </div>
              <Select 
                value={sheet.statusColumn} 
                onValueChange={(v) => onUpdateMapping(sheet.name, 'statusColumn', v)}
              >
                <SelectTrigger data-testid="status-column-select" className="h-9">
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent className="max-h-60 overflow-y-auto">
                  {sheet.columns.map(col => (
                    <SelectItem key={col} value={col}>{col}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="pt-3 border-t">
            <p className="text-xs font-medium mb-2">Status Mapping</p>
            <div className="flex flex-wrap gap-2 text-[10px]">
              <div className="flex items-center gap-1">
                <Badge className="bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300 px-1.5 py-0">Delivered</Badge>
                <span className="text-muted-foreground">DELIVERED, DLVD</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300 px-1.5 py-0">RTO</Badge>
                <span className="text-muted-foreground">RTO, RETURNED</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300 px-1.5 py-0">Lost</Badge>
                <span className="text-muted-foreground">LOST, MISSING, DAMAGED</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300 px-1.5 py-0">Cancelled</Badge>
                <span className="text-muted-foreground">CANCELLED</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 px-1.5 py-0">Manifested</Badge>
                <span className="text-muted-foreground">NEW, MANIFESTED, BOOKED</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 px-1.5 py-0">In Transit</Badge>
                <span className="text-muted-foreground">PENDING, SHIPPED</span>
              </div>
              <div className="flex items-center gap-1">
                <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300 px-1.5 py-0">NDR</Badge>
                <span className="text-muted-foreground">NDR, FAILED, ATTEMPTED</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {sheet.orderIdColumn && sheet.statusColumn && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Preview</CardTitle>
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1">
                  <CheckCircle className="w-3 h-3 text-green-600" />
                  <span className="font-medium">{validCount}</span> valid
                </span>
                {invalidCount > 0 && (
                  <span className="flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-orange-600" />
                    <span className="font-medium">{invalidCount}</span> skip
                  </span>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="max-h-[400px] overflow-y-auto border rounded-lg">
              <Table>
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="text-xs w-32">Order ID</TableHead>
                    <TableHead className="text-xs">CSV Status</TableHead>
                    <TableHead className="text-xs">Maps To</TableHead>
                    <TableHead className="text-xs w-16 text-center">Valid</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sheet.data.map((row, i) => {
                    const rawStatus = row[sheet.statusColumn] || '';
                    const mapped = normalizeStatus(rawStatus);
                    return (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{row[sheet.orderIdColumn]}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{rawStatus}</TableCell>
                        <TableCell className="text-xs font-medium">
                          {mapped ? (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0">{mapped}</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          {mapped ? (
                            <CheckCircle className="w-3.5 h-3.5 text-green-600 mx-auto" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 text-orange-500 mx-auto" />
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="text-center py-2 text-xs text-muted-foreground">
              Showing all {sheet.data.length} rows
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
