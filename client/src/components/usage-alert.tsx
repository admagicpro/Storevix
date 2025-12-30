import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, TrendingUp, Zap, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface UsageStatus {
  plan: string;
  orderCount: number;
  orderLimit: number | null;
  usagePercent: number;
  status: 'normal' | 'warning' | 'soft_limit' | 'hard_limit';
  resetDate: string;
  canCreateOrders: boolean;
  warning?: string;
  reason?: string;
  recommendedPlan?: string;
  planPrices: Record<string, { price: number | null; limit: number | null; name: string; popular?: boolean }>;
}

export function UsageAlert() {
  const [dismissed, setDismissed] = useState(false);
  
  const { data: usageStatus } = useQuery<UsageStatus>({
    queryKey: ["usage-status"],
    queryFn: async () => {
      const res = await fetch("/api/usage-status", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch usage status");
      return res.json();
    },
    staleTime: 60000,
  });

  if (!usageStatus || usageStatus.status === 'normal' || dismissed) {
    return null;
  }

  const getAlertStyle = () => {
    switch (usageStatus.status) {
      case 'hard_limit':
        return 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-400';
      case 'soft_limit':
        return 'bg-orange-500/10 border-orange-500/30 text-orange-700 dark:text-orange-400';
      case 'warning':
        return 'bg-yellow-500/10 border-yellow-500/30 text-yellow-700 dark:text-yellow-400';
      default:
        return 'bg-muted border-border';
    }
  };

  const getIcon = () => {
    switch (usageStatus.status) {
      case 'hard_limit':
        return <AlertTriangle className="h-5 w-5 text-red-500" />;
      case 'soft_limit':
        return <AlertTriangle className="h-5 w-5 text-orange-500" />;
      case 'warning':
        return <TrendingUp className="h-5 w-5 text-yellow-500" />;
      default:
        return <Zap className="h-5 w-5" />;
    }
  };

  const getProgressColor = () => {
    if (usageStatus.usagePercent > 100) return 'bg-red-500';
    if (usageStatus.usagePercent >= 80) return 'bg-yellow-500';
    return 'bg-primary';
  };

  const getMessage = () => {
    if (usageStatus.reason) return usageStatus.reason;
    if (usageStatus.warning) return usageStatus.warning;
    return `You've used ${usageStatus.orderCount} of ${usageStatus.orderLimit} orders this month.`;
  };

  const resetDate = new Date(usageStatus.resetDate);
  const daysUntilReset = Math.ceil((resetDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

  return (
    <div 
      className={cn(
        "relative rounded-lg border p-4 mb-4",
        getAlertStyle()
      )}
      data-testid="usage-alert"
    >
      <button 
        onClick={() => setDismissed(true)}
        className="absolute top-2 right-2 p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
        data-testid="usage-alert-dismiss"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex items-start gap-3">
        {getIcon()}
        <div className="flex-1 space-y-2">
          <div className="font-medium text-sm">
            {usageStatus.status === 'hard_limit' ? 'Order Sync Paused' : 
             usageStatus.status === 'soft_limit' ? 'Order Limit Exceeded' : 
             'Approaching Order Limit'}
          </div>
          <p className="text-sm opacity-90">{getMessage()}</p>
          
          {usageStatus.orderLimit && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>{usageStatus.orderCount.toLocaleString()} / {usageStatus.orderLimit.toLocaleString()} orders</span>
                <span>Resets in {daysUntilReset} days</span>
              </div>
              <div className="h-2 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden">
                <div 
                  className={cn("h-full transition-all", getProgressColor())}
                  style={{ width: `${Math.min(usageStatus.usagePercent, 100)}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button 
              size="sm" 
              variant={usageStatus.status === 'hard_limit' ? 'default' : 'outline'}
              onClick={() => window.location.href = '/settings?tab=billing'}
              data-testid="upgrade-button"
            >
              <Zap className="h-3.5 w-3.5 mr-1.5" />
              Upgrade Plan
            </Button>
            {usageStatus.recommendedPlan && usageStatus.recommendedPlan !== 'custom' && usageStatus.planPrices?.[usageStatus.recommendedPlan] && (
              <span className="text-xs flex items-center opacity-75">
                Recommended: {usageStatus.planPrices[usageStatus.recommendedPlan]?.name} 
                {usageStatus.planPrices[usageStatus.recommendedPlan]?.price != null && 
                  ` (₹${usageStatus.planPrices[usageStatus.recommendedPlan]?.price?.toLocaleString()}/mo)`
                }
              </span>
            )}
            {usageStatus.recommendedPlan === 'custom' && (
              <span className="text-xs flex items-center opacity-75">
                Contact Sales for Custom Plan
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function UsageBadge() {
  const { data: usageStatus } = useQuery<UsageStatus>({
    queryKey: ["usage-status"],
    queryFn: async () => {
      const res = await fetch("/api/usage-status", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch usage status");
      return res.json();
    },
    staleTime: 60000,
  });

  if (!usageStatus || !usageStatus.orderLimit) return null;

  const getBadgeColor = () => {
    switch (usageStatus.status) {
      case 'hard_limit':
        return 'bg-red-500 text-white';
      case 'soft_limit':
        return 'bg-orange-500 text-white';
      case 'warning':
        return 'bg-yellow-500 text-black';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div 
      className={cn(
        "text-xs px-2 py-0.5 rounded-full font-medium",
        getBadgeColor()
      )}
      data-testid="usage-badge"
    >
      {usageStatus.orderCount.toLocaleString()}/{usageStatus.orderLimit.toLocaleString()}
    </div>
  );
}
