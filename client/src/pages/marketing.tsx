import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Wallet, TrendingUp, Receipt, Calendar, IndianRupee, AlertCircle, Clock, CheckCircle2, ArrowDown, ArrowUp, FileText, HelpCircle } from "lucide-react";
import { format, startOfMonth, subMonths } from "date-fns";
import { cn } from "@/lib/utils";
import { useState, useMemo } from "react";

export default function Marketing() {
  const [selectedInvoiceMonth, setSelectedInvoiceMonth] = useState<string>(() => {
    const now = new Date();
    return format(startOfMonth(now), "yyyy-MM");
  });

  const { data: walletData, isLoading: walletLoading } = useQuery({
    queryKey: ["my-wallet"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-wallet");
      return res.json();
    },
  });

  const { data: feePreview, isLoading: feeLoading } = useQuery({
    queryKey: ["my-fee-preview"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-fee-preview");
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: transactionsData } = useQuery({
    queryKey: ["my-transactions"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-transactions");
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: billingLogsData } = useQuery({
    queryKey: ["my-billing-logs"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-billing-logs");
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const { data: invoiceBillingLogs } = useQuery({
    queryKey: ["my-billing-logs", selectedInvoiceMonth],
    queryFn: async () => {
      const res = await fetch(`/api/marketing/my-billing-logs?month=${selectedInvoiceMonth}-01`);
      return res.json();
    },
    enabled: walletData?.enabled,
  });

  const invoiceSummary = useMemo(() => {
    const logs = invoiceBillingLogs?.logs || [];
    if (logs.length === 0) return null;
    
    const totalRevenue = logs.reduce((sum: number, log: any) => 
      sum + parseFloat(log.dailyRevenue || "0"), 0);
    const totalFees = logs.reduce((sum: number, log: any) => 
      sum + parseFloat(log.feeAmount || "0"), 0);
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

  return (
    <div className="space-y-6" data-testid="marketing-page">
      <div>
        <h1 className="text-2xl font-bold">Billing & Wallet</h1>
        <p className="text-muted-foreground">Manage your marketing wallet and view billing details</p>
      </div>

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
                        <p>Revenue from <strong>Delivered orders only</strong>. Agency fees are calculated on money you've actually received, not on in-transit or RTO orders.</p>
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

      <Card data-testid="monthly-invoices-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Monthly Invoices
              </CardTitle>
              <CardDescription>View billing summary by month</CardDescription>
            </div>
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
          </div>
        </CardHeader>
        <CardContent>
          {invoiceSummary ? (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-4">
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Total Revenue</p>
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
                  <p className="text-sm text-muted-foreground">Avg Fee Rate</p>
                  <p className="text-xl font-bold">
                    {invoiceSummary.avgFeePercent.toFixed(1)}%
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">Billing Days</p>
                  <p className="text-xl font-bold">
                    {invoiceSummary.billingDays}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-medium mb-3">Daily Breakdown</h4>
                <div className="space-y-2 max-h-[300px] overflow-y-auto">
                  {(invoiceBillingLogs?.logs || []).map((log: any) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
                      data-testid={`invoice-log-${log.id}`}
                    >
                      <div className="flex items-center gap-3">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <p className="font-medium text-sm">
                            {format(new Date(log.billingDate), "MMM d, yyyy")}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Revenue: ₹{parseFloat(log.dailyRevenue || "0").toLocaleString("en-IN", { maximumFractionDigits: 0 })} | 
                            Rate: {log.feePercent}%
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
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground text-center py-8">No billing data for this month</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
