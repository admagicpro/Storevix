import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CreditCard, Check, Calendar, ArrowRight, Loader2, Crown, Sparkles, TrendingUp, Zap } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

interface Plan {
  id: string;
  name: string;
  priceInr: number;
  priceUsd: number;
  orderLimit: number;
  description: string;
  popular?: boolean;
  fairUsage?: boolean;
}

export default function Settings() {
  const queryClient = useQueryClient();
  const [upgradingTo, setUpgradingTo] = useState<string | null>(null);

  const { data: user } = useQuery({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) throw new Error("Failed to fetch user");
      return res.json();
    },
  });

  const { data: plansData } = useQuery({
    queryKey: ["billing-plans"],
    queryFn: async () => {
      const res = await fetch("/api/billing/plans");
      if (!res.ok) throw new Error("Failed to fetch plans");
      return res.json();
    },
  });

  const upgradeMutation = useMutation({
    mutationFn: async (planId: string) => {
      const activeStoreId = user?.activeStoreId;
      if (!activeStoreId) {
        throw new Error("Please connect a Shopify store first");
      }
      const res = await fetch("/api/billing/create-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, storeId: activeStoreId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to initiate upgrade");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (data.confirmationUrl) {
        window.location.href = data.confirmationUrl;
      }
    },
    onError: (error: Error) => {
      toast.error(error.message);
      setUpgradingTo(null);
    },
  });

  const handleUpgrade = (planId: string) => {
    setUpgradingTo(planId);
    upgradeMutation.mutate(planId);
  };

  const plans: Plan[] = plansData?.plans || [];
  const currentPlan = user?.effectivePlan || user?.plan || "free";
  const planExpiresAt = user?.planExpiresAt ? new Date(user.planExpiresAt) : null;
  const usageStatus = user?.usageStatus;

  const getPlanIcon = (planId: string) => {
    if (planId === "pro") return <Crown className="h-5 w-5 text-purple-500" />;
    if (planId === "growth") return <TrendingUp className="h-5 w-5 text-blue-500" />;
    if (planId === "basic") return <Sparkles className="h-5 w-5 text-amber-500" />;
    return <Zap className="h-5 w-5 text-gray-400" />;
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Subscription</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage your plan and order limits.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Your Plan
          </CardTitle>
          <CardDescription>
            You're currently on the <strong className="text-foreground">{currentPlan.charAt(0).toUpperCase() + currentPlan.slice(1)}</strong> plan
            {usageStatus && usageStatus.orderLimit && (
              <> with <strong className="text-foreground">{usageStatus.orderLimit.toLocaleString()}</strong> orders/month</>
            )}
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {usageStatus && usageStatus.orderLimit && (
            <div className="mb-4 p-3 bg-muted rounded-lg">
              <div className="flex items-center justify-between text-sm mb-2">
                <span>Monthly Usage</span>
                <span className="font-medium">{usageStatus.orderCount.toLocaleString()} / {usageStatus.orderLimit.toLocaleString()} orders</span>
              </div>
              <div className="h-2 bg-background rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all ${
                    usageStatus.usagePercent > 100 ? 'bg-red-500' : 
                    usageStatus.usagePercent >= 80 ? 'bg-yellow-500' : 'bg-primary'
                  }`}
                  style={{ width: `${Math.min(usageStatus.usagePercent, 100)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Resets on {format(new Date(usageStatus.resetDate), "PPP")}
              </p>
            </div>
          )}

          {planExpiresAt && currentPlan !== "free" && (
            <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg flex items-center gap-2">
              <Calendar className="h-4 w-4 text-amber-600" />
              <span className="text-sm">
                Plan expires on <strong>{format(planExpiresAt, "PPP")}</strong>
              </span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((plan) => {
              const isCurrentPlan = plan.id === currentPlan || (plan.id === 'basic' && currentPlan === 'starter');
              const canUpgrade = plan.id !== "free" && !isCurrentPlan && plans.findIndex(p => p.id === plan.id) > plans.findIndex(p => p.id === currentPlan);
              const isUpgrading = upgradingTo === plan.id;

              return (
                <Card 
                  key={plan.id} 
                  className={`relative ${isCurrentPlan ? "border-primary bg-primary/5" : ""} ${plan.popular ? "ring-2 ring-primary" : ""}`}
                  data-testid={`plan-card-${plan.id}`}
                >
                  {isCurrentPlan && (
                    <Badge className="absolute -top-2 -right-2" variant="default">
                      Current
                    </Badge>
                  )}
                  {plan.popular && !isCurrentPlan && (
                    <Badge className="absolute -top-2 left-1/2 -translate-x-1/2 bg-gradient-to-r from-primary to-purple-600" variant="default">
                      Popular
                    </Badge>
                  )}
                  <CardHeader className="pb-2 pt-4">
                    <div className="flex items-center gap-2">
                      {getPlanIcon(plan.id)}
                      <CardTitle className="text-base">{plan.name}</CardTitle>
                    </div>
                    <div className="mt-2">
                      <span className="text-2xl font-bold">
                        {plan.priceInr === 0 ? "Free" : `₹${plan.priceInr.toLocaleString()}`}
                      </span>
                      {plan.priceInr > 0 && <span className="text-muted-foreground text-sm">/month</span>}
                      {plan.priceUsd > 0 && (
                        <div className="text-sm text-muted-foreground">
                          (${plan.priceUsd}/month)
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 pt-0">
                    <div className="text-sm font-medium text-primary">
                      {plan.orderLimit.toLocaleString()} orders/month
                      {plan.fairUsage && <span className="text-xs text-muted-foreground ml-1">(fair usage)</span>}
                    </div>
                    
                    <ul className="space-y-1.5 text-xs">
                      <li className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-green-500" />
                        Full dashboard access
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-green-500" />
                        Shopify auto-sync
                      </li>
                      {plan.id !== "free" && (
                        <li className="flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 text-green-500" />
                          Priority support
                        </li>
                      )}
                      {plan.id === "pro" && (
                        <li className="flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 text-green-500" />
                          Multi-store support
                        </li>
                      )}
                    </ul>

                    {canUpgrade && (
                      <Button 
                        className="w-full mt-2"
                        size="sm"
                        onClick={() => handleUpgrade(plan.id)}
                        disabled={isUpgrading || upgradeMutation.isPending}
                        data-testid={`button-upgrade-${plan.id}`}
                      >
                        {isUpgrading ? (
                          <>
                            <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                            Redirecting...
                          </>
                        ) : (
                          <>
                            Upgrade
                            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                          </>
                        )}
                      </Button>
                    )}
                    
                    {isCurrentPlan && plan.id !== "free" && (
                      <Button variant="outline" className="w-full mt-2" size="sm" disabled>
                        Renew Plan
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground mt-4 text-center">
            Payments are processed securely via Shopify Billing. Billed monthly through your Shopify account.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
