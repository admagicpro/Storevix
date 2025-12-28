import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Wallet, TrendingUp, Receipt, Calendar, IndianRupee, AlertCircle, Clock, CheckCircle2, ArrowDown, ArrowUp, FileText, HelpCircle, Plus, Loader2, Link } from "lucide-react";
import { format, startOfMonth, subMonths } from "date-fns";
import { cn } from "@/lib/utils";
import { useState, useMemo } from "react";
import { toast } from "sonner";

export default function Marketing() {
  const queryClient = useQueryClient();
  const [selectedInvoiceMonth, setSelectedInvoiceMonth] = useState<string>(() => {
    const now = new Date();
    return format(startOfMonth(now), "yyyy-MM");
  });
  const [rechargeDialogOpen, setRechargeDialogOpen] = useState(false);
  const [rechargeAmount, setRechargeAmount] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState("");

  const { data: walletData, isLoading: walletLoading } = useQuery({
    queryKey: ["my-wallet"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-wallet", { credentials: "include" });
      return res.json();
    },
  });

  const { data: feePreview, isLoading: feeLoading } = useQuery({
    queryKey: ["my-fee-preview"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-fee-preview", { credentials: "include" });
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: transactionsData } = useQuery({
    queryKey: ["my-transactions"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-transactions", { credentials: "include" });
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: billingLogsData } = useQuery({
    queryKey: ["my-billing-logs"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-billing-logs", { credentials: "include" });
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: invoiceBillingLogs } = useQuery({
    queryKey: ["my-billing-logs", selectedInvoiceMonth],
    queryFn: async () => {
      const res = await fetch(`/api/marketing/my-billing-logs?month=${selectedInvoiceMonth}-01`, { credentials: "include" });
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: myRechargeRequests } = useQuery({
    queryKey: ["my-recharge-requests"],
    queryFn: async () => {
      const res = await fetch("/api/recharge-requests", { credentials: "include" });
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const submitRechargeMutation = useMutation({
    mutationFn: async (data: { amount: number; screenshotUrl?: string }) => {
      const res = await fetch("/api/recharge-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to submit recharge request");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Recharge request submitted successfully");
      queryClient.invalidateQueries({ queryKey: ["my-recharge-requests"] });
      queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
      setRechargeDialogOpen(false);
      setRechargeAmount("");
      setScreenshotUrl("");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to submit request");
    },
  });

  const handleSubmitRecharge = () => {
    const amount = parseFloat(rechargeAmount);
    if (!amount || amount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }
    let validatedUrl: string | undefined;
    const trimmedUrl = screenshotUrl.trim();
    if (trimmedUrl) {
      try {
        const url = new URL(trimmedUrl);
        if (!["http:", "https:"].includes(url.protocol)) {
          toast.error("Please enter a valid http/https URL for screenshot");
          return;
        }
        validatedUrl = trimmedUrl;
      } catch {
        toast.error("Please enter a valid URL for the screenshot");
        return;
      }
    }
    submitRechargeMutation.mutate({ amount, screenshotUrl: validatedUrl });
  };

  const invoiceSummary = useMemo(() => {
    const logs = invoiceBillingLogs?.logs || [];
    if (logs.length === 0) return null;
    
    // Get final MTD revenue from the last log entry
    const lastLog = logs[logs.length - 1];
    const totalRevenue = parseFloat(lastLog?.mtdRevenue || lastLog?.dailyRevenue || "0");
    
    // Sum all daily deductions
    const totalFees = logs.reduce((sum: number, log: any) => 
      sum + parseFloat(log.dailyDeduction || log.feeAmount || "0"), 0);
    
    const avgFeePercent = totalRevenue > 0 
      ? (totalFees / totalRevenue) * 100 
      : 0;
    
    return { totalRevenue, totalFees, avgFeePercent, billingDays: logs.length };
  }, [invoiceBillingLogs]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const date = subMonths(now, i);
      options.push({
        value: format(startOfMonth(date), "yyyy-MM"),
        label: format(date, "MMMM yyyy"),
      });
    }
    return options;
  }, []);

  if (walletLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!walletData?.enabled) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center px-4">
        <Wallet className="h-16 w-16 text-muted-foreground/50 mb-4" />
        <h2 className="text-xl font-semibold mb-2">Marketing Services Not Enabled</h2>
        <p className="text-muted-foreground max-w-md">
          Marketing services are not enabled for your account. Please contact support to enable marketing features.
        </p>
      </div>
    );
  }

  const wallet = walletData.wallet;
  const balance = parseFloat(wallet.balance || "0");
  const minimumFee = parseFloat(wallet.minimumFee || "20000");
  const transactions = transactionsData?.transactions || [];
  const billingLogs = billingLogsData?.logs || [];

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-green-500/10 text-green-600 border-green-500/20";
      case "paused":
        return "bg-yellow-500/10 text-yellow-600 border-yellow-500/20";
      case "disabled":
        return "bg-red-500/10 text-red-600 border-red-500/20";
      default:
        return "bg-gray-500/10 text-gray-600 border-gray-500/20";
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "active":
        return <CheckCircle2 className="h-4 w-4" />;
      case "paused":
        return <Clock className="h-4 w-4" />;
      default:
        return <AlertCircle className="h-4 w-4" />;
    }
  };

  const pendingRequests = (myRechargeRequests?.requests || []).filter((r: any) => r.status === "pending");

  return (
    <div className="space-y-6" data-testid="marketing-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Billing & Wallet</h1>
          <p className="text-muted-foreground">Manage your marketing wallet and view billing details</p>
        </div>
        <Button 
          onClick={() => setRechargeDialogOpen(true)}
          data-testid="button-recharge-wallet"
          className="gap-2"
        >
          <Plus className="h-4 w-4" />
          Recharge Wallet
        </Button>
      </div>

      <Dialog open={rechargeDialogOpen} onOpenChange={setRechargeDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Recharge Wallet</DialogTitle>
            <DialogDescription>
              Submit a recharge request. Add your payment screenshot link for faster processing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="amount">Amount (₹)</Label>
              <Input
                id="amount"
                type="number"
                placeholder="Enter amount"
                value={rechargeAmount}
                onChange={(e) => setRechargeAmount(e.target.value)}
                data-testid="input-recharge-amount"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="screenshot-url">Payment Screenshot URL (Optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="screenshot-url"
                  type="url"
                  placeholder="Paste image URL (e.g., from Google Drive, Imgur)"
                  value={screenshotUrl}
                  onChange={(e) => setScreenshotUrl(e.target.value)}
                  data-testid="input-screenshot-url"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Upload your screenshot to Google Drive or any image host and paste the link here
              </p>
              {screenshotUrl && (
                <div className="mt-2">
                  <img 
                    src={screenshotUrl} 
                    alt="Payment screenshot preview" 
                    className="max-h-24 rounded border"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRechargeDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={handleSubmitRecharge}
              disabled={submitRechargeMutation.isPending || !rechargeAmount}
              data-testid="button-submit-recharge"
            >
              {submitRechargeMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pendingRequests.length > 0 && (
        <Card className="border-yellow-500/30 bg-yellow-500/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-yellow-600">
              <Clock className="h-4 w-4" />
              <span className="text-sm font-medium">
                You have {pendingRequests.length} pending recharge request(s) awaiting approval
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card data-testid="wallet-balance-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Wallet className="h-4 w-4" />
              Wallet Balance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ₹{balance.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            </div>
            {feePreview?.enabled && (
              (() => {
                const remainingFee = (feePreview.finalFee || 0) - (feePreview.cumulativeDeductions || 0);
                const projectedBalance = balance - remainingFee;
                return projectedBalance < 0 ? (
                  <p className="text-xs text-red-500 mt-1 font-medium">
                    After fees: -₹{Math.abs(projectedBalance).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </p>
                ) : null;
              })()
            )}
            <Badge className={cn("mt-2", getStatusColor(wallet.status))}>
              {getStatusIcon(wallet.status)}
              <span className="ml-1 capitalize">{wallet.status}</span>
            </Badge>
          </CardContent>
        </Card>

        <Card data-testid="minimum-fee-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <IndianRupee className="h-4 w-4" />
              Minimum Monthly Fee
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ₹{minimumFee.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Base charge per month</p>
          </CardContent>
        </Card>

        {feePreview?.enabled && (
          <>
            <Card data-testid="mtd-revenue-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  MTD Revenue
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger>
                        <HelpCircle className="h-3 w-3 text-muted-foreground/50" />
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">
                        <p><strong>Net Revenue</strong> = Total Sales minus Cancelled orders. Agency fees are calculated on your actual sales for the month.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  ₹{(feePreview.mtdRevenue || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Fee: {feePreview.feePercent}%
                </p>
              </CardContent>
            </Card>

            <Card data-testid="expected-fee-card">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <Receipt className="h-4 w-4" />
                  Expected Fee
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  ₹{(feePreview.finalFee || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {feePreview.remainingDays} days remaining
                </p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {feePreview?.enabled && (
        <Card data-testid="fee-breakdown-card">
          <CardHeader>
            <CardTitle className="text-lg">Current Month Fee Breakdown</CardTitle>
            <CardDescription>Detailed view of your fee calculation</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Expected Monthly Fee</p>
                <p className="text-lg font-semibold">
                  ₹{(feePreview.expectedMonthlyFee || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Already Deducted</p>
                <p className="text-lg font-semibold">
                  ₹{(feePreview.cumulativeDeductions || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Daily Deduction</p>
                <p className="text-lg font-semibold">
                  ₹{(feePreview.dailyDeduction || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </p>
              </div>
            </div>
            {!feePreview.canDeduct && (
              <div className="mt-4 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg flex items-center gap-2 text-yellow-600 dark:text-yellow-400">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <p className="text-sm">
                  Insufficient balance for next daily deduction. Please recharge your wallet.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="transactions-card">
          <CardHeader>
            <CardTitle className="text-lg">Recent Transactions</CardTitle>
            <CardDescription>Your wallet transaction history</CardDescription>
          </CardHeader>
          <CardContent>
            {transactions.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">No transactions yet</p>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {transactions.slice(0, 20).map((tx: any) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
                    data-testid={`transaction-${tx.id}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={cn(
                        "h-8 w-8 rounded-full flex items-center justify-center",
                        tx.type === "credit" ? "bg-green-500/10" : "bg-red-500/10"
                      )}>
                        {tx.type === "credit" ? (
                          <ArrowDown className="h-4 w-4 text-green-500" />
                        ) : (
                          <ArrowUp className="h-4 w-4 text-red-500" />
                        )}
                      </div>
                      <div>
                        <p className="font-medium text-sm">{tx.reason || (tx.type === "credit" ? "Recharge" : "Deduction")}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(tx.createdAt), "MMM d, yyyy h:mm a")}
                        </p>
                      </div>
                    </div>
                    <div className={cn(
                      "font-semibold",
                      tx.type === "credit" ? "text-green-600" : "text-red-600"
                    )}>
                      {tx.type === "credit" ? "+" : "-"}₹{parseFloat(tx.amount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="billing-logs-card">
          <CardHeader>
            <CardTitle className="text-lg">Daily Billing Logs</CardTitle>
            <CardDescription>Daily fee deductions this month</CardDescription>
          </CardHeader>
          <CardContent>
            {billingLogs.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">No billing logs yet</p>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {billingLogs.map((log: any) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-muted/50"
                    data-testid={`billing-log-${log.id}`}
                  >
                    <div className="flex items-center gap-3">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="font-medium text-sm">
                          {format(new Date(log.billingDate), "MMM d, yyyy")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Revenue: ₹{parseFloat(log.dailyRevenue || "0").toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-red-600">
                        -₹{parseFloat(log.feeAmount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      </p>
                      <Badge variant={log.status === "success" ? "default" : "destructive"} className="text-xs">
                        {log.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card data-testid="billing-statement-card">
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Billing Statement
              </CardTitle>
              <CardDescription>Daily fee statement like bank passbook</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedInvoiceMonth} onValueChange={setSelectedInvoiceMonth}>
                <SelectTrigger className="w-[180px]" data-testid="invoice-month-select">
                  <SelectValue placeholder="Select month" />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => setRechargeDialogOpen(true)}
                className="gap-1"
              >
                <Plus className="h-3 w-3" />
                Recharge
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {invoiceSummary ? (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-4">
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Final Revenue (MTD)</p>
                  <p className="text-xl font-bold text-green-600">
                    ₹{invoiceSummary.totalRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Total Fees Deducted</p>
                  <p className="text-xl font-bold text-red-600">
                    ₹{invoiceSummary.totalFees.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Effective Fee Rate</p>
                  <p className="text-xl font-bold">
                    {invoiceSummary.avgFeePercent.toFixed(2)}%
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Billing Days</p>
                  <p className="text-xl font-bold">
                    {invoiceSummary.billingDays}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="billing-statement-table">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left p-3 font-medium">Date</th>
                      <th className="text-right p-3 font-medium">Revenue MTD</th>
                      <th className="text-center p-3 font-medium">Slab</th>
                      <th className="text-right p-3 font-medium">Fee Due</th>
                      <th className="text-right p-3 font-medium">Today's Deduction</th>
                      <th className="text-right p-3 font-medium">Total Deducted</th>
                      <th className="text-center p-3 font-medium">Entry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(invoiceBillingLogs?.logs || []).map((log: any, index: number) => {
                      const dailyDeduction = parseFloat(log.dailyDeduction || log.feeAmount || "0");
                      const mtdRevenue = parseFloat(log.mtdRevenue || log.dailyRevenue || "0");
                      const feeDue = parseFloat(log.feeDue || log.expectedMonthlyFee || "0");
                      const totalDeducted = parseFloat(log.cumulativeDeductions || log.totalFeeDeductedMtd || "0");
                      const isPause = dailyDeduction === 0 && log.note;
                      const entryType = log.entryType || (dailyDeduction === 0 ? "Pause" : "Fee");
                      
                      return (
                        <tr 
                          key={log.id} 
                          className={cn(
                            "border-b hover:bg-muted/20",
                            isPause && "bg-yellow-500/5"
                          )}
                          data-testid={`statement-row-${log.id}`}
                        >
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <Calendar className="h-3 w-3 text-muted-foreground" />
                              {format(new Date(log.billingDate), "d MMM")}
                            </div>
                          </td>
                          <td className="p-3 text-right font-mono">
                            ₹{mtdRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                          </td>
                          <td className="p-3 text-center">
                            <span className="text-xs px-2 py-1 rounded bg-muted">
                              {log.feePercent || "3"}%
                            </span>
                          </td>
                          <td className="p-3 text-right font-mono">
                            ₹{feeDue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                          </td>
                          <td className={cn(
                            "p-3 text-right font-mono font-medium",
                            dailyDeduction > 0 ? "text-red-600" : "text-muted-foreground"
                          )}>
                            {dailyDeduction > 0 ? `-₹${dailyDeduction.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` : "₹0"}
                          </td>
                          <td className="p-3 text-right font-mono">
                            ₹{totalDeducted.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                          </td>
                          <td className="p-3 text-center">
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger>
                                  <Badge 
                                    variant={isPause ? "outline" : entryType === "MINIMUM_FEE_ADJUSTMENT" ? "destructive" : "default"}
                                    className={cn(
                                      "text-xs cursor-help",
                                      isPause && "border-yellow-500 text-yellow-600"
                                    )}
                                  >
                                    {entryType === "DAILY_FEE" ? (isPause ? "Pause" : "Fee") : 
                                     entryType === "MINIMUM_FEE_ADJUSTMENT" ? "Min Fee" :
                                     entryType === "RECHARGE" ? "Recharge" : entryType}
                                  </Badge>
                                </TooltipTrigger>
                                {log.note && (
                                  <TooltipContent className="max-w-xs">
                                    <p className="text-xs">{log.note}</p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </TooltipProvider>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              
              {selectedInvoiceMonth === format(startOfMonth(new Date()), "yyyy-MM") && (
                <p className="text-xs text-muted-foreground text-center">
                  Showing till-date entries for current month. Final invoice will be available at month end.
                </p>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground text-center py-8">No billing data for this month</p>
          )}
        </CardContent>
      </Card>

      <Card data-testid="how-billing-works-card">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <HelpCircle className="h-5 w-5" />
            How Billing Works
          </CardTitle>
          <CardDescription>
            Understand how daily fees are calculated with example scenarios
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <div className="p-4 rounded-lg bg-blue-500/5 border border-blue-500/20 mb-6">
              <h4 className="font-semibold text-blue-600 dark:text-blue-400 mt-0">Daily Fee Formula</h4>
              <p className="text-sm mb-2">
                <strong>Fee Due</strong> = Revenue MTD × Slab %<br/>
                <strong>Today's Deduction</strong> = max(0, Fee Due - Total Already Deducted)
              </p>
              <p className="text-xs text-muted-foreground mb-0">
                When slab changes reduce fee due below what's already deducted, deduction pauses until revenue grows again.
              </p>
            </div>

            <h4 className="font-medium">Example 1: Normal Case with Slab Reduction</h4>
            <p className="text-sm text-muted-foreground mb-2">
              When revenue crosses ₹10L, slab drops from 3% to 2.5%. Previous 3% deductions may cover new 2.5% fee temporarily.
            </p>
            <div className="overflow-x-auto">
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="p-2 text-left">Date</th>
                    <th className="p-2 text-right">Revenue MTD</th>
                    <th className="p-2 text-center">Slab</th>
                    <th className="p-2 text-right">Fee Due</th>
                    <th className="p-2 text-right">Deduction</th>
                    <th className="p-2 text-right">Total Deducted</th>
                    <th className="p-2 text-center">Entry</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr><td className="p-2">19 Dec</td><td className="p-2 text-right">₹10,00,000</td><td className="p-2 text-center">3%</td><td className="p-2 text-right">₹30,000</td><td className="p-2 text-right text-red-600">₹1,500</td><td className="p-2 text-right">₹30,000</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                  <tr className="bg-yellow-500/5"><td className="p-2">20 Dec</td><td className="p-2 text-right">₹10,50,000</td><td className="p-2 text-center">2.5%</td><td className="p-2 text-right">₹26,250</td><td className="p-2 text-right text-muted-foreground">₹0</td><td className="p-2 text-right">₹30,000</td><td className="p-2 text-center"><Badge variant="outline" className="text-xs border-yellow-500 text-yellow-600">Pause</Badge></td></tr>
                  <tr className="bg-yellow-500/5"><td className="p-2">21 Dec</td><td className="p-2 text-right">₹11,00,000</td><td className="p-2 text-center">2.5%</td><td className="p-2 text-right">₹27,500</td><td className="p-2 text-right text-muted-foreground">₹0</td><td className="p-2 text-right">₹30,000</td><td className="p-2 text-center"><Badge variant="outline" className="text-xs border-yellow-500 text-yellow-600">Pause</Badge></td></tr>
                  <tr><td className="p-2">24 Dec</td><td className="p-2 text-right">₹12,50,000</td><td className="p-2 text-center">2.5%</td><td className="p-2 text-right">₹31,250</td><td className="p-2 text-right text-red-600">₹1,250</td><td className="p-2 text-right">₹31,250</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                </tbody>
              </table>
            </div>

            <h4 className="font-medium mt-6">Example 2: Minimum Fee Applied</h4>
            <p className="text-sm text-muted-foreground mb-2">
              If calculated fees are below minimum (₹20,000), the difference is adjusted at month-end.
            </p>
            <div className="overflow-x-auto">
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="p-2 text-left">Date</th>
                    <th className="p-2 text-right">Revenue MTD</th>
                    <th className="p-2 text-center">Slab</th>
                    <th className="p-2 text-right">Fee Due</th>
                    <th className="p-2 text-right">Deduction</th>
                    <th className="p-2 text-right">Total Deducted</th>
                    <th className="p-2 text-center">Entry</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr><td className="p-2">8 Dec</td><td className="p-2 text-right">₹4,00,000</td><td className="p-2 text-center">3%</td><td className="p-2 text-right">₹12,000</td><td className="p-2 text-right text-red-600">₹1,500</td><td className="p-2 text-right">₹12,000</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                  <tr className="bg-red-500/5"><td className="p-2">30 Dec</td><td className="p-2 text-right">₹4,00,000</td><td className="p-2 text-center">Min</td><td className="p-2 text-right">₹20,000</td><td className="p-2 text-right text-red-600">₹8,000</td><td className="p-2 text-right">₹20,000</td><td className="p-2 text-center"><Badge variant="destructive" className="text-xs">Min Fee</Badge></td></tr>
                </tbody>
              </table>
            </div>

            <h4 className="font-medium mt-6">Example 3: Recharge Flow</h4>
            <p className="text-sm text-muted-foreground mb-2">
              Wallet can go negative. Recharge adds balance; fees continue deducting.
            </p>
            <div className="overflow-x-auto">
              <table className="text-xs w-full">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="p-2 text-left">Date</th>
                    <th className="p-2 text-left">Event</th>
                    <th className="p-2 text-right">Amount</th>
                    <th className="p-2 text-right">Wallet Balance</th>
                    <th className="p-2 text-center">Entry</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr><td className="p-2">1 Dec</td><td className="p-2">Daily Fee</td><td className="p-2 text-right text-red-600">-₹3,000</td><td className="p-2 text-right">₹2,000</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                  <tr><td className="p-2">2 Dec</td><td className="p-2">Daily Fee</td><td className="p-2 text-right text-red-600">-₹4,000</td><td className="p-2 text-right text-red-600">-₹2,000</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                  <tr className="bg-green-500/5"><td className="p-2">5 Dec</td><td className="p-2">Recharge</td><td className="p-2 text-right text-green-600">+₹10,000</td><td className="p-2 text-right">₹3,000</td><td className="p-2 text-center"><Badge className="text-xs bg-green-500">Recharge</Badge></td></tr>
                  <tr><td className="p-2">6 Dec</td><td className="p-2">Daily Fee</td><td className="p-2 text-right text-red-600">-₹4,000</td><td className="p-2 text-right text-red-600">-₹1,000</td><td className="p-2 text-center"><Badge variant="default" className="text-xs">Fee</Badge></td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
