import { useState, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { 
  ChevronDown, ChevronRight, Power, RefreshCw, Settings2, 
  TrendingUp, TrendingDown, Minus, Zap, History, Target,
  DollarSign, MousePointer, ShoppingCart, AlertCircle, Check,
  Calendar, Play, Pause, Eye, Users, Store
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

interface Campaign {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective: string;
  daily_budget?: string;
  lifetime_budget?: string;
  created_time: string;
  spend: number;
  revenue: number;
  purchases: number;
  roas: number;
  cpp: number;
  budget: number;
  hoursActive: number;
}

interface OptimizationRule {
  id: number;
  storeId: number;
  adAccountId: string;
  isEnabled: boolean;
  targetRoas: string;
  targetCpp: string;
  maxAccountBudget: string;
  minCampaignBudget: string;
  maxHourlyBudgetChange: string;
  enableMomentumScaling: boolean;
  enableNewCampaignProtection: boolean;
  newCampaignProtectionHours: number;
  lastOptimizedAt?: string;
}

interface OptimizationAction {
  campaignId: string;
  campaignName: string;
  actionType: string;
  previousBudget: number;
  newBudget: number;
  roas: number;
  cpp: number;
  score: number;
  reason: string;
}

interface OptimizationLog {
  id: number;
  campaignId: string;
  campaignName: string;
  actionType: string;
  previousBudget: string;
  newBudget: string;
  roas: string;
  cpp: string;
  score: string;
  reason: string;
  success: boolean;
  errorMessage?: string;
  createdAt: string;
}

function formatCurrency(value: number, currency: string = "INR"): string {
  if (currency === "INR") {
    return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getScoreColor(score: number): string {
  if (score >= 1.2) return "text-green-500";
  if (score >= 0.8) return "text-yellow-500";
  if (score >= 0.5) return "text-orange-500";
  return "text-red-500";
}

function getActionBadge(actionType: string) {
  switch (actionType) {
    case "budget_increase":
    case "momentum_adjust":
      return <Badge variant="default" className="bg-green-500/20 text-green-500 border-green-500/30"><TrendingUp className="w-3 h-3 mr-1" />Increase</Badge>;
    case "budget_decrease":
      return <Badge variant="default" className="bg-orange-500/20 text-orange-500 border-orange-500/30"><TrendingDown className="w-3 h-3 mr-1" />Decrease</Badge>;
    case "soft_shutdown":
      return <Badge variant="default" className="bg-red-500/20 text-red-500 border-red-500/30"><Pause className="w-3 h-3 mr-1" />Shutdown</Badge>;
    case "suggestion":
      return <Badge variant="default" className="bg-blue-500/20 text-blue-500 border-blue-500/30"><Eye className="w-3 h-3 mr-1" />Protected</Badge>;
    case "skip":
      return <Badge variant="default" className="bg-gray-500/20 text-gray-500 border-gray-500/30"><Minus className="w-3 h-3 mr-1" />Maintain</Badge>;
    default:
      return <Badge variant="outline">{actionType}</Badge>;
  }
}

function CampaignRow({ 
  campaign, 
  rule,
  isExpanded,
  onToggleExpand,
  onBudgetChange,
  onToggleStatus,
  isTogglingStatus
}: { 
  campaign: Campaign;
  rule?: OptimizationRule;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onBudgetChange: (campaignId: string, newBudget: number) => void;
  onToggleStatus: (campaignId: string, newStatus: string) => void;
  isTogglingStatus: boolean;
}) {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetValue, setBudgetValue] = useState(campaign.budget.toString());
  const isActive = campaign.effective_status === "ACTIVE";
  
  const targetRoas = rule ? parseFloat(rule.targetRoas) : 3;
  const targetCpp = rule ? parseFloat(rule.targetCpp) : 50;
  
  const roasScore = campaign.roas / targetRoas;
  const cppScore = campaign.cpp > 0 ? targetCpp / campaign.cpp : 0;
  const score = (roasScore * 0.6) + (cppScore * 0.4);
  
  const protectionHours = rule?.newCampaignProtectionHours || 48;
  const isNewCampaign = rule?.enableNewCampaignProtection && campaign.hoursActive < protectionHours;

  const handleBudgetSave = () => {
    const newBudget = parseFloat(budgetValue);
    if (!isNaN(newBudget) && newBudget > 0) {
      onBudgetChange(campaign.id, newBudget);
    }
    setEditingBudget(false);
  };

  const handleToggleStatus = () => {
    const newStatus = isActive ? "PAUSED" : "ACTIVE";
    onToggleStatus(campaign.id, newStatus);
  };

  return (
    <TableRow className={cn("group", !isActive && "opacity-60")}>
      <TableCell className="w-10">
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-6 w-6"
          onClick={onToggleExpand}
          data-testid={`expand-campaign-${campaign.id}`}
        >
          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </Button>
      </TableCell>
      <TableCell className="w-12">
        <button
          onClick={handleToggleStatus}
          disabled={isTogglingStatus}
          className={cn(
            "h-6 w-10 rounded-full flex items-center px-1 cursor-pointer transition-colors",
            isActive ? "bg-green-500" : "bg-gray-600",
            isTogglingStatus && "opacity-50 cursor-not-allowed"
          )}
          data-testid={`toggle-campaign-${campaign.id}`}
        >
          <div className={cn(
            "h-4 w-4 rounded-full bg-white shadow transition-transform",
            isActive ? "translate-x-4" : "translate-x-0"
          )} />
        </button>
      </TableCell>
      <TableCell className="font-medium max-w-[200px]">
        <div className="truncate" title={campaign.name}>
          {campaign.name}
        </div>
        {isNewCampaign && (
          <Badge variant="outline" className="text-xs mt-1 bg-blue-500/10 text-blue-400 border-blue-500/30">
            New ({Math.round(protectionHours - campaign.hoursActive)}h protection)
          </Badge>
        )}
      </TableCell>
      <TableCell>
        {rule?.isEnabled ? (
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-yellow-500" />
            <span className={cn("font-medium", getScoreColor(score))}>
              {score.toFixed(2)}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">Off</span>
        )}
      </TableCell>
      <TableCell>
        {editingBudget ? (
          <div className="flex items-center gap-1">
            <Input
              type="number"
              value={budgetValue}
              onChange={(e) => setBudgetValue(e.target.value)}
              className="h-7 w-24 text-sm"
              onKeyDown={(e) => e.key === "Enter" && handleBudgetSave()}
              autoFocus
              data-testid={`budget-input-${campaign.id}`}
            />
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={handleBudgetSave}>
              <Check className="h-3 w-3" />
            </Button>
          </div>
        ) : (
          <span 
            className="cursor-pointer hover:text-primary"
            onClick={() => {
              setBudgetValue(campaign.budget.toString());
              setEditingBudget(true);
            }}
            data-testid={`budget-display-${campaign.id}`}
          >
            {formatCurrency(campaign.budget)}
          </span>
        )}
      </TableCell>
      <TableCell className="text-right">{formatCurrency(campaign.spend)}</TableCell>
      <TableCell className="text-right">{campaign.purchases}</TableCell>
      <TableCell className="text-right">
        <span className={cn(
          campaign.roas >= targetRoas ? "text-green-500" : 
          campaign.roas >= targetRoas * 0.7 ? "text-yellow-500" : "text-red-500"
        )}>
          {campaign.roas.toFixed(2)}x
        </span>
      </TableCell>
      <TableCell className="text-right">
        <span className={cn(
          campaign.cpp <= targetCpp ? "text-green-500" : 
          campaign.cpp <= targetCpp * 1.3 ? "text-yellow-500" : "text-red-500"
        )}>
          {campaign.cpp > 0 ? formatCurrency(campaign.cpp) : "-"}
        </span>
      </TableCell>
    </TableRow>
  );
}

function RuleConfigSheet({ 
  open, 
  onOpenChange, 
  storeId,
  adAccountId,
  rule,
  onSave
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  adAccountId: string;
  rule?: OptimizationRule;
  onSave: () => void;
}) {
  const [targetRoas, setTargetRoas] = useState(rule?.targetRoas || "3.0");
  const [targetCpp, setTargetCpp] = useState(rule?.targetCpp || "50.0");
  const [maxBudget, setMaxBudget] = useState(rule?.maxAccountBudget || "10000");
  const [minBudget, setMinBudget] = useState(rule?.minCampaignBudget || "100");
  const [maxChange, setMaxChange] = useState(rule?.maxHourlyBudgetChange || "0.15");
  const [enableMomentum, setEnableMomentum] = useState(rule?.enableMomentumScaling ?? true);
  const [enableProtection, setEnableProtection] = useState(rule?.enableNewCampaignProtection ?? true);
  const [protectionHours, setProtectionHours] = useState(rule?.newCampaignProtectionHours?.toString() || "48");
  
  const queryClient = useQueryClient();
  
  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/optimization/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          adAccountId,
          targetRoas,
          targetCpp,
          maxAccountBudget: maxBudget,
          minCampaignBudget: minBudget,
          maxHourlyBudgetChange: maxChange,
          enableMomentumScaling: enableMomentum,
          enableNewCampaignProtection: enableProtection,
          newCampaignProtectionHours: parseInt(protectionHours),
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to save settings");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Optimization settings saved");
      queryClient.invalidateQueries({ queryKey: ["optimization-rule"] });
      onSave();
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast.error(error.message);
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[400px] sm:w-[540px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Settings2 className="h-5 w-5" />
            Optimization Settings
          </SheetTitle>
          <SheetDescription>
            Configure ROAS targets and budget automation rules
          </SheetDescription>
        </SheetHeader>
        
        <div className="py-6 space-y-6">
          <div className="space-y-4">
            <h3 className="text-sm font-medium">Performance Targets</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Target ROAS</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={targetRoas}
                  onChange={(e) => setTargetRoas(e.target.value)}
                  data-testid="input-target-roas"
                />
                <p className="text-xs text-muted-foreground">Minimum return on ad spend</p>
              </div>
              <div className="space-y-2">
                <Label>Target CPP (₹)</Label>
                <Input
                  type="number"
                  value={targetCpp}
                  onChange={(e) => setTargetCpp(e.target.value)}
                  data-testid="input-target-cpp"
                />
                <p className="text-xs text-muted-foreground">Maximum cost per purchase</p>
              </div>
            </div>
          </div>
          
          <Separator />
          
          <div className="space-y-4">
            <h3 className="text-sm font-medium">Budget Limits</h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Max Account Budget (₹)</Label>
                <Input
                  type="number"
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(e.target.value)}
                  data-testid="input-max-budget"
                />
              </div>
              <div className="space-y-2">
                <Label>Min Campaign Budget (₹)</Label>
                <Input
                  type="number"
                  value={minBudget}
                  onChange={(e) => setMinBudget(e.target.value)}
                  data-testid="input-min-budget"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Max Hourly Budget Change (%)</Label>
              <Input
                type="number"
                step="0.01"
                value={(parseFloat(maxChange) * 100).toString()}
                onChange={(e) => setMaxChange((parseFloat(e.target.value) / 100).toString())}
                data-testid="input-max-change"
              />
              <p className="text-xs text-muted-foreground">Maximum budget adjustment per hour</p>
            </div>
          </div>
          
          <Separator />
          
          <div className="space-y-4">
            <h3 className="text-sm font-medium">Advanced Settings</h3>
            <div className="flex items-center justify-between">
              <div>
                <Label>Momentum Scaling</Label>
                <p className="text-xs text-muted-foreground">Bonus for consecutive hours above target</p>
              </div>
              <Switch
                checked={enableMomentum}
                onCheckedChange={setEnableMomentum}
                data-testid="switch-momentum"
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>New Campaign Protection</Label>
                <p className="text-xs text-muted-foreground">Protect new campaigns from optimization</p>
              </div>
              <Switch
                checked={enableProtection}
                onCheckedChange={setEnableProtection}
                data-testid="switch-protection"
              />
            </div>
            {enableProtection && (
              <div className="space-y-2">
                <Label>Protection Period (hours)</Label>
                <Input
                  type="number"
                  value={protectionHours}
                  onChange={(e) => setProtectionHours(e.target.value)}
                  data-testid="input-protection-hours"
                />
              </div>
            )}
          </div>
        </div>
        
        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Saving..." : "Save Settings"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function LogsSheet({
  open,
  onOpenChange,
  logs
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  logs: OptimizationLog[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[600px] sm:w-[800px] sm:max-w-[800px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Optimization History
          </SheetTitle>
          <SheetDescription>
            Recent budget adjustments and actions taken
          </SheetDescription>
        </SheetHeader>
        
        <ScrollArea className="h-[calc(100vh-180px)] mt-4">
          <div className="space-y-3">
            {logs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No optimization actions yet
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getActionBadge(log.actionType)}
                      <span className="font-medium truncate max-w-[200px]">{log.campaignName}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-sm">
                    <div>
                      <span className="text-muted-foreground">Budget:</span>{" "}
                      {formatCurrency(parseFloat(log.previousBudget))} → {formatCurrency(parseFloat(log.newBudget))}
                    </div>
                    <div>
                      <span className="text-muted-foreground">ROAS:</span>{" "}
                      {parseFloat(log.roas).toFixed(2)}x
                    </div>
                    <div>
                      <span className="text-muted-foreground">CPP:</span>{" "}
                      {formatCurrency(parseFloat(log.cpp))}
                    </div>
                    <div>
                      <span className="text-muted-foreground">Score:</span>{" "}
                      <span className={getScoreColor(parseFloat(log.score))}>
                        {parseFloat(log.score).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">{log.reason}</p>
                  {!log.success && log.errorMessage && (
                    <div className="flex items-center gap-1 text-xs text-red-500">
                      <AlertCircle className="h-3 w-3" />
                      {log.errorMessage}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

interface MarketingStore {
  userId: string;
  username: string;
  email: string;
  storeId: number;
  storeName: string;
  metaAccounts: { adAccountId: string; adAccountName: string }[];
}

export default function MetaAdsManager() {
  const queryClient = useQueryClient();
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<string>("");
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [showSettings, setShowSettings] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [dryRunResults, setDryRunResults] = useState<OptimizationAction[] | null>(null);

  const { data: accessCheck, isLoading: checkingAccess } = useQuery({
    queryKey: ["optimization-access"],
    queryFn: async () => {
      const adminRes = await fetch("/api/admin/check");
      const adminData = await adminRes.json();
      return {
        isAdmin: adminData.isAdmin || false,
      };
    },
  });

  // Only admin has access to Meta Ads Manager
  const hasAccess = accessCheck?.isAdmin;

  // Fetch all stores with marketing services enabled and Meta connections
  const { data: marketingStores = [], isLoading: loadingStores } = useQuery<MarketingStore[]>({
    queryKey: ["marketing-stores"],
    queryFn: async () => {
      const res = await fetch("/api/admin/marketing-stores");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: hasAccess,
  });

  // Get selected store data
  const selectedStore = marketingStores.find(s => s.storeId === selectedStoreId);
  const metaConnections = selectedStore?.metaAccounts || [];

  // Auto-select first store when data loads
  useEffect(() => {
    if (marketingStores.length > 0 && !selectedStoreId) {
      setSelectedStoreId(marketingStores[0].storeId);
    }
  }, [marketingStores, selectedStoreId]);

  // Auto-select first ad account when store changes
  useEffect(() => {
    if (selectedStoreId === null) {
      setSelectedAccount("");
      return;
    }
    if (metaConnections.length === 0) {
      setSelectedAccount("");
      return;
    }
    const stillValid = metaConnections.some(conn => conn.adAccountId === selectedAccount);
    if (!stillValid) {
      setSelectedAccount(metaConnections[0].adAccountId);
    }
  }, [selectedStoreId, metaConnections, selectedAccount]);

  // Handler for store change - clears account before switching
  const handleStoreChange = useCallback((value: string) => {
    const nextStoreId = Number(value);
    setSelectedAccount("");
    setSelectedStoreId(Number.isNaN(nextStoreId) ? null : nextStoreId);
  }, []);

  const { data: campaigns = [], isLoading: loadingCampaigns, refetch: refetchCampaigns } = useQuery({
    queryKey: ["optimization-campaigns", selectedStoreId, selectedAccount],
    queryFn: async () => {
      const res = await fetch(`/api/meta/optimization/campaigns?storeId=${selectedStoreId}&adAccountId=${selectedAccount}`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to fetch campaigns");
      }
      return res.json();
    },
    enabled: !!selectedStoreId && !!selectedAccount && hasAccess,
    refetchInterval: 60000,
  });

  // Handler for refresh - guards against null values
  const handleRefreshCampaigns = useCallback(() => {
    if (selectedStoreId === null || !selectedAccount) return;
    refetchCampaigns();
  }, [selectedStoreId, selectedAccount, refetchCampaigns]);

  const { data: rule } = useQuery({
    queryKey: ["optimization-rule", selectedStoreId, selectedAccount],
    queryFn: async () => {
      const res = await fetch(`/api/meta/optimization/rules/${selectedAccount}?storeId=${selectedStoreId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!selectedStoreId && !!selectedAccount && hasAccess,
  });

  const { data: logs = [] } = useQuery({
    queryKey: ["optimization-logs", selectedStoreId, selectedAccount],
    queryFn: async () => {
      const res = await fetch(`/api/meta/optimization/logs?storeId=${selectedStoreId}&adAccountId=${selectedAccount}&limit=50`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!selectedStoreId && !!selectedAccount && hasAccess,
  });

  const toggleMutation = useMutation({
    mutationFn: async (isEnabled: boolean) => {
      const res = await fetch("/api/meta/optimization/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: selectedStoreId, adAccountId: selectedAccount, isEnabled }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to toggle optimization");
      }
      return res.json();
    },
    onSuccess: (_, isEnabled) => {
      toast.success(isEnabled ? "AI Optimization enabled" : "AI Optimization disabled");
      queryClient.invalidateQueries({ queryKey: ["optimization-rule"] });
    },
    onError: (error: any) => {
      toast.error(error.message);
    },
  });

  const [togglingCampaign, setTogglingCampaign] = useState<string | null>(null);

  const campaignStatusMutation = useMutation({
    mutationFn: async ({ campaignId, status }: { campaignId: string; status: string }) => {
      setTogglingCampaign(campaignId);
      const res = await fetch("/api/meta/campaign/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: selectedStoreId, adAccountId: selectedAccount, campaignId, status }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to update campaign status");
      }
      return res.json();
    },
    onSuccess: (_, { status }) => {
      toast.success(`Campaign ${status === "ACTIVE" ? "activated" : "paused"}`);
      queryClient.invalidateQueries({ queryKey: ["optimization-campaigns"] });
      setTogglingCampaign(null);
    },
    onError: (error: any) => {
      toast.error(error.message);
      setTogglingCampaign(null);
    },
  });

  const runOptimizationMutation = useMutation({
    mutationFn: async (dryRun: boolean) => {
      const res = await fetch("/api/meta/optimization/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: selectedStoreId, adAccountId: selectedAccount, dryRun }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to run optimization");
      }
      return res.json();
    },
    onSuccess: (data, dryRun) => {
      if (dryRun) {
        setDryRunResults(data.actions);
        toast.success(`Dry run complete: ${data.summary.total} campaigns analyzed`);
      } else {
        setDryRunResults(null);
        toast.success(`Optimization applied: ${data.summary.increases} increases, ${data.summary.decreases} decreases`);
        queryClient.invalidateQueries({ queryKey: ["optimization-campaigns"] });
        queryClient.invalidateQueries({ queryKey: ["optimization-logs"] });
      }
    },
    onError: (error: any) => {
      toast.error(error.message);
    },
  });

  const totalSpend = campaigns.reduce((sum: number, c: Campaign) => sum + c.spend, 0);
  const totalPurchases = campaigns.reduce((sum: number, c: Campaign) => sum + c.purchases, 0);
  const totalRevenue = campaigns.reduce((sum: number, c: Campaign) => sum + c.revenue, 0);
  const overallRoas = totalSpend > 0 ? totalRevenue / totalSpend : 0;
  const overallCpp = totalPurchases > 0 ? totalSpend / totalPurchases : 0;

  if (checkingAccess) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground">Checking access...</p>
        </div>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-yellow-500">
              <AlertCircle className="h-5 w-5" />
              Admin Access Required
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              The Meta Ads Manager is only available to administrators.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (loadingStores) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-muted-foreground">Loading marketing stores...</p>
        </div>
      </div>
    );
  }

  if (marketingStores.length === 0) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-muted-foreground">
              <Users className="h-5 w-5" />
              No Marketing Stores
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">
              No users with Marketing Services enabled and Meta connected found.
              Enable Marketing Services for a user and ensure they have connected their Meta account.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Guard: Wait for store/account selection before rendering full UI
  const isReady = selectedStoreId !== null && selectedAccount !== "";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Zap className="h-6 w-6 text-yellow-500" />
            Meta Ads Manager
          </h1>
          <p className="text-muted-foreground text-sm">Manage ads for Marketing Services users</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Store/User selector */}
          <Select 
            value={selectedStoreId?.toString() || ""} 
            onValueChange={handleStoreChange}
          >
            <SelectTrigger className="w-[220px]" data-testid="select-store">
              <Store className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Select user store" />
            </SelectTrigger>
            <SelectContent>
              {marketingStores.map((store) => (
                <SelectItem key={store.storeId} value={store.storeId.toString()}>
                  <div className="flex flex-col">
                    <span>{store.storeName}</span>
                    <span className="text-xs text-muted-foreground">{store.email}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Ad Account selector */}
          {metaConnections.length > 1 && (
            <Select value={selectedAccount} onValueChange={setSelectedAccount}>
              <SelectTrigger className="w-[200px]" data-testid="select-ad-account">
                <SelectValue placeholder="Select account" />
              </SelectTrigger>
              <SelectContent>
                {metaConnections.map((conn) => (
                  <SelectItem key={conn.adAccountId} value={conn.adAccountId}>
                    {conn.adAccountName || conn.adAccountId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button 
            variant="outline" 
            size="icon"
            onClick={handleRefreshCampaigns}
            disabled={!isReady}
            data-testid="refresh-campaigns"
          >
            <RefreshCw className={cn("h-4 w-4", loadingCampaigns && "animate-spin")} />
          </Button>
          <Button 
            variant="outline"
            onClick={() => setShowLogs(true)}
            data-testid="view-logs"
          >
            <History className="h-4 w-4 mr-2" />
            History
          </Button>
          <Button 
            variant="outline"
            onClick={() => setShowSettings(true)}
            disabled={!isReady}
            data-testid="open-settings"
          >
            <Settings2 className="h-4 w-4 mr-2" />
            Settings
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Spend</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalSpend)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Purchases</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalPurchases}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalRevenue)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">ROAS</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={cn("text-2xl font-bold", overallRoas >= 3 ? "text-green-500" : overallRoas >= 2 ? "text-yellow-500" : "text-red-500")}>
              {overallRoas.toFixed(2)}x
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Avg CPP</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(overallCpp)}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <CardTitle>AI Optimization</CardTitle>
              <div className="flex items-center gap-2">
                <Switch
                  checked={rule?.isEnabled ?? false}
                  onCheckedChange={(checked) => {
                    if (!isReady) return;
                    if (!rule) {
                      setShowSettings(true);
                      toast.info("Please configure settings first");
                      return;
                    }
                    toggleMutation.mutate(checked);
                  }}
                  disabled={toggleMutation.isPending || !isReady}
                  data-testid="toggle-ai-optimization"
                />
                <span className={cn("text-sm", rule?.isEnabled ? "text-green-500" : "text-muted-foreground")}>
                  {rule?.isEnabled ? "Enabled" : "Disabled"}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => runOptimizationMutation.mutate(true)}
                disabled={runOptimizationMutation.isPending || !rule || !isReady}
                data-testid="run-dry-run"
              >
                <Eye className="h-4 w-4 mr-2" />
                Preview Changes
              </Button>
              {rule?.isEnabled && (
                <Button
                  size="sm"
                  onClick={() => runOptimizationMutation.mutate(false)}
                  disabled={runOptimizationMutation.isPending || !isReady}
                  data-testid="run-optimization"
                >
                  <Play className="h-4 w-4 mr-2" />
                  Apply Now
                </Button>
              )}
            </div>
          </div>
          {rule && (
            <CardDescription>
              Target ROAS: {rule.targetRoas}x • Target CPP: ₹{rule.targetCpp} • 
              Last optimized: {rule.lastOptimizedAt ? new Date(rule.lastOptimizedAt).toLocaleString() : "Never"}
            </CardDescription>
          )}
        </CardHeader>
      </Card>

      {dryRunResults && (
        <Card className="border-blue-500/50 bg-blue-500/5">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-blue-500 flex items-center gap-2">
                <Eye className="h-5 w-5" />
                Preview: Proposed Changes
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => setDryRunResults(null)}>
                Dismiss
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {dryRunResults.filter(a => a.actionType !== "skip").map((action) => (
                <div key={action.campaignId} className="flex items-center justify-between p-2 rounded-lg bg-background">
                  <div className="flex items-center gap-2">
                    {getActionBadge(action.actionType)}
                    <span className="font-medium truncate max-w-[200px]">{action.campaignName}</span>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <span>
                      {formatCurrency(action.previousBudget)} → {formatCurrency(action.newBudget)}
                    </span>
                    <span className={getScoreColor(action.score)}>
                      Score: {action.score.toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
              {dryRunResults.filter(a => a.actionType !== "skip").length === 0 && (
                <p className="text-center text-muted-foreground py-2">No budget changes needed</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"></TableHead>
                <TableHead className="w-12">On/Off</TableHead>
                <TableHead>Campaign</TableHead>
                <TableHead>AI Score</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead className="text-right">Spent</TableHead>
                <TableHead className="text-right">Purchases</TableHead>
                <TableHead className="text-right">ROAS</TableHead>
                <TableHead className="text-right">CPP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingCampaigns ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 9 }).map((_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : campaigns.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    No active campaigns found
                  </TableCell>
                </TableRow>
              ) : (
                campaigns.map((campaign: Campaign) => (
                  <CampaignRow
                    key={campaign.id}
                    campaign={campaign}
                    rule={rule}
                    isExpanded={expandedCampaigns.has(campaign.id)}
                    onToggleExpand={() => {
                      setExpandedCampaigns(prev => {
                        const next = new Set(prev);
                        if (next.has(campaign.id)) {
                          next.delete(campaign.id);
                        } else {
                          next.add(campaign.id);
                        }
                        return next;
                      });
                    }}
                    onBudgetChange={(campaignId, newBudget) => {
                      toast.info(`Budget update for campaign ${campaignId} to ₹${newBudget} - API integration pending`);
                    }}
                    onToggleStatus={(campaignId, status) => {
                      campaignStatusMutation.mutate({ campaignId, status });
                    }}
                    isTogglingStatus={togglingCampaign === campaign.id}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {isReady && (
        <RuleConfigSheet
          open={showSettings}
          onOpenChange={setShowSettings}
          storeId={selectedStoreId}
          adAccountId={selectedAccount}
          rule={rule}
          onSave={() => queryClient.invalidateQueries({ queryKey: ["optimization-rule"] })}
        />
      )}

      <LogsSheet
        open={showLogs}
        onOpenChange={setShowLogs}
        logs={logs}
      />
    </div>
  );
}
