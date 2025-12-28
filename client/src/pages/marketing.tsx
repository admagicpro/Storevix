import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Wallet, TrendingUp, Receipt, Calendar, IndianRupee, AlertCircle, Clock, CheckCircle2, FileText, HelpCircle, Plus, Loader2, Link } from "lucide-react";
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
    
    // Filter to only daily fee entries (ignore adjustments) for accurate rate calculation
    const dailyFeeLogs = logs.filter((log: any) => 
      log.entryType === "DAILY_FEE" || log.entryType === "BACKFILL"
    );
    
    // Deduplicate logs by date to get unique billing days
    const uniqueDates = new Set(dailyFeeLogs.map((log: any) => {
      const d = new Date(log.billingDate);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }));
    
    // Sort by billingDate ascending to get chronologically last log (most recent date)
    const sortedLogs = [...dailyFeeLogs].sort((a: any, b: any) => {
      const dateA = new Date(a.billingDate);
      const dateB = new Date(b.billingDate);
      return (dateA?.getTime() || 0) - (dateB?.getTime() || 0);
    });
    
    const lastLog = sortedLogs[sortedLogs.length - 1];
    if (!lastLog) return null;
    
    const totalRevenue = parseFloat(lastLog?.mtdRevenue || lastLog?.dailyRevenue || "0");
    
    // Get the fee percentage from the most recent daily log (the effective slab rate)
    // Fallback to 2.5% if feePercent is missing (default slab)
    const effectiveFeePercent = parseFloat(lastLog?.feePercent || "2.5");
    
    // Fee due = revenue × slab rate
    const feeDue = totalRevenue * (effectiveFeePercent / 100);
    
    // Total fees already deducted (from cumulative deductions)
    const totalDeducted = parseFloat(lastLog?.cumulativeDeductions || lastLog?.totalFeeDeductedMtd || "0");
    
    return { 
      totalRevenue, 
      totalFees: totalDeducted, 
      feeDue,
      avgFeePercent: effectiveFeePercent, 
      billingDays: uniqueDates.size 
    };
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
                <table className="w-full text-xs" data-testid="billing-statement-table">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left p-2 font-medium text-xs">Date</th>
                      <th className="text-right p-2 font-medium text-xs">Revenue MTD</th>
                      <th className="text-center p-2 font-medium text-xs">Slab</th>
                      <th className="text-right p-2 font-medium text-xs">Fee Due</th>
                      <th className="text-right p-2 font-medium text-xs">Today's Deduction</th>
                      <th className="text-right p-2 font-medium text-xs">Recharge</th>
                      <th className="text-right p-2 font-medium text-xs">Total Deducted</th>
                      <th className="text-center p-2 font-medium text-xs">Entry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      // Group logs by date - merge recharge with fee entries on same row
                      const logs = invoiceBillingLogs?.logs || [];
                      const groupedByDate: Record<string, { feeLog: any; rechargeTotal: number; adjustmentLog: any }> = {};
                      
                      logs.forEach((log: any) => {
                        const d = new Date(log.billingDate);
                        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                        
                        if (!groupedByDate[dateKey]) {
                          groupedByDate[dateKey] = { feeLog: null, rechargeTotal: 0, adjustmentLog: null };
                        }
                        
                        const entryType = log.entryType || "DAILY_FEE";
                        if (entryType === "RECHARGE") {
                          groupedByDate[dateKey].rechargeTotal += parseFloat(log.expectedMonthlyFee || log.rechargeAmount || "0");
                        } else if (entryType === "ADJUSTMENT" || entryType === "REVENUE_ADJUSTMENT") {
                          groupedByDate[dateKey].adjustmentLog = log;
                        } else {
                          // DAILY_FEE or BACKFILL
                          groupedByDate[dateKey].feeLog = log;
                        }
                      });
                      
                      // Sort dates descending and render
                      const sortedDates = Object.keys(groupedByDate).sort((a, b) => b.localeCompare(a));
                      
                      return sortedDates.map((dateKey) => {
                        const { feeLog, rechargeTotal, adjustmentLog } = groupedByDate[dateKey];
                        const log = feeLog || adjustmentLog; // Use fee log if available, else adjustment
                        
                        if (!log && rechargeTotal === 0) return null;
                        
                        const entryType = log?.entryType || "DAILY_FEE";
                        const isAdjustment = entryType === "ADJUSTMENT" || entryType === "REVENUE_ADJUSTMENT";
                        const hasFeeLog = !!feeLog;
                        
                        // For fee logs, use their values; for recharge-only rows, show dashes
                        const dailyDeduction = hasFeeLog 
                          ? parseFloat(feeLog.dailyDeduction || feeLog.feeAmount || "0")
                          : 0;
                        const adjustmentAmount = isAdjustment 
                          ? parseFloat(adjustmentLog?.adjustmentAmount || "0") 
                          : 0;
                        
                        const mtdRevenue = hasFeeLog
                          ? parseFloat(feeLog.mtdRevenue || feeLog.dailyRevenue || "0")
                          : null;
                        const feeDue = hasFeeLog
                          ? parseFloat(feeLog.feeDue || feeLog.expectedMonthlyFee || "0")
                          : null;
                        const totalDeducted = hasFeeLog 
                          ? parseFloat(feeLog.cumulativeDeductions || feeLog.totalFeeDeductedMtd || "0")
                          : 0;
                        const isPause = hasFeeLog && dailyDeduction === 0 && feeLog.note;
                        const hasRecharge = rechargeTotal > 0;
                        const isRechargeOnly = !hasFeeLog && !adjustmentLog && hasRecharge;
                        
                        // Parse date from dateKey for display
                        const [year, month, day] = dateKey.split('-').map(Number);
                        const displayDate = new Date(year, month - 1, day);
                      
                        return (
                          <tr 
                            key={dateKey} 
                            className={cn(
                              "border-b hover:bg-muted/20",
                              isPause && "bg-yellow-500/5",
                              isAdjustment && "bg-purple-500/5",
                              hasRecharge && "bg-green-500/5"
                            )}
                            data-testid={`statement-row-${dateKey}`}
                          >
                            <td className="p-2">
                              <div className="flex items-center gap-1.5">
                                <Calendar className="h-3 w-3 text-muted-foreground" />
                                {format(displayDate, "d MMM")}
                              </div>
                            </td>
                            <td className="p-2 text-right font-mono">
                              {(isAdjustment || isRechargeOnly) ? (
                                <span className="text-muted-foreground">—</span>
                              ) : hasFeeLog ? (
                                `₹${(mtdRevenue || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="p-2 text-center">
                              {(isAdjustment || isRechargeOnly) ? (
                                <span className="text-muted-foreground">—</span>
                              ) : hasFeeLog ? (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted">
                                  {feeLog.feePercent || "3"}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="p-2 text-right font-mono">
                              {(isAdjustment || isRechargeOnly) ? (
                                <span className="text-muted-foreground">—</span>
                              ) : hasFeeLog ? (
                                `₹${(feeDue || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className={cn(
                              "p-2 text-right font-mono font-medium",
                              isAdjustment 
                                ? (adjustmentAmount > 0 ? "text-green-600" : "text-red-600")
                                : (dailyDeduction > 0 ? "text-red-600" : "text-muted-foreground")
                            )}>
                              {isAdjustment 
                                ? (adjustmentAmount > 0 
                                    ? `+₹${adjustmentAmount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` 
                                    : `-₹${Math.abs(adjustmentAmount).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`)
                                : isRechargeOnly
                                  ? "—"
                                  : (dailyDeduction > 0 
                                      ? `-₹${dailyDeduction.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` 
                                      : "₹0")}
                            </td>
                            <td className={cn(
                              "p-2 text-right font-mono font-medium",
                              hasRecharge ? "text-green-600" : "text-muted-foreground"
                            )}>
                              {hasRecharge 
                                ? `+₹${rechargeTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
                                : "—"}
                            </td>
                            <td className="p-2 text-right font-mono">
                              {hasFeeLog ? `₹${totalDeducted.toLocaleString("en-IN", { maximumFractionDigits: 0 })}` : "—"}
                            </td>
                            <td className="p-2 text-center">
                              <div className="flex gap-1 justify-center">
                                {hasFeeLog && (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger>
                                        <Badge 
                                          variant={isPause ? "outline" : "default"}
                                          className={cn(
                                            "text-[10px] cursor-help px-1.5 py-0",
                                            isPause && "border-yellow-500 text-yellow-600"
                                          )}
                                        >
                                          {feeLog.entryType === "DAILY_FEE" ? (isPause ? "Pause" : "Fee") : 
                                           feeLog.entryType === "BACKFILL" ? "Backfill" : feeLog.entryType}
                                        </Badge>
                                      </TooltipTrigger>
                                      {feeLog.note && (
                                        <TooltipContent className="max-w-xs">
                                          <p className="text-xs">{feeLog.note}</p>
                                        </TooltipContent>
                                      )}
                                    </Tooltip>
                                  </TooltipProvider>
                                )}
                                {hasRecharge && (
                                  <Badge 
                                    variant="default"
                                    className="text-[10px] px-1.5 py-0 bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300"
                                  >
                                    Recharge
                                  </Badge>
                                )}
                                {isAdjustment && (
                                  <Badge 
                                    variant="secondary"
                                    className="text-[10px] px-1.5 py-0 bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300"
                                  >
                                    Adjust
                                  </Badge>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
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
