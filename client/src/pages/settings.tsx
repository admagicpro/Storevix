import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Info, CreditCard, Check, Calendar, ArrowRight, Loader2, Crown, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

interface Plan {
  id: string;
  name: string;
  priceInr: number;
  dateDays: number | null;
  description: string;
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
    queryKey: ["payment-plans"],
    queryFn: async () => {
      const res = await fetch("/api/payments/plans");
      if (!res.ok) throw new Error("Failed to fetch plans");
      return res.json();
    },
  });

  const upgradeMutation = useMutation({
    mutationFn: async (plan: string) => {
      const res = await fetch("/api/payments/upgrade-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to initiate upgrade");
      }
      return res.json();
    },
    onSuccess: (data) => {
      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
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
  const currentPlan = user?.plan || "free";
  const planExpiresAt = user?.planExpiresAt ? new Date(user.planExpiresAt) : null;
  const maxDataDays = user?.maxDataDays || 7;

  const getPlanIcon = (planId: string) => {
    if (planId === "pro") return <Crown className="h-5 w-5" />;
    if (planId === "starter") return <Sparkles className="h-5 w-5" />;
    return null;
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Settings</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage your account and subscription.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Your Plan
          </CardTitle>
          <CardDescription>
            You're currently on the {currentPlan.charAt(0).toUpperCase() + currentPlan.slice(1)} plan with {maxDataDays === 3650 ? "unlimited" : `${maxDataDays} days`} of data access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {planExpiresAt && currentPlan !== "free" && (
            <div className="mb-4 p-3 bg-muted rounded-lg flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">
                Plan expires on <strong>{format(planExpiresAt, "PPP")}</strong>
              </span>
            </div>
          )}

          <div className="grid md:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const isCurrentPlan = plan.id === currentPlan;
              const canUpgrade = plan.id !== "free" && !isCurrentPlan;
              const isUpgrading = upgradingTo === plan.id;

              return (
                <Card 
                  key={plan.id} 
                  className={`relative ${isCurrentPlan ? "border-primary bg-primary/5" : ""}`}
                  data-testid={`plan-card-${plan.id}`}
                >
                  {isCurrentPlan && (
                    <Badge className="absolute -top-2 -right-2" variant="default">
                      Current
                    </Badge>
                  )}
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      {getPlanIcon(plan.id)}
                      <CardTitle className="text-lg">{plan.name}</CardTitle>
                    </div>
                    <div className="mt-2">
                      <span className="text-3xl font-bold">
                        {plan.priceInr === 0 ? "Free" : `₹${plan.priceInr}`}
                      </span>
                      {plan.priceInr > 0 && <span className="text-muted-foreground">/month</span>}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm text-muted-foreground">{plan.description}</p>
                    
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-green-500" />
                        {plan.dateDays === null ? "Unlimited data history" : `Last ${plan.dateDays} days of data`}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-green-500" />
                        {plan.id === "free" ? "Basic analytics" : "Full analytics"}
                      </li>
                      {plan.id === "pro" && (
                        <li className="flex items-center gap-2">
                          <Check className="h-4 w-4 text-green-500" />
                          Auto courier sync
                        </li>
                      )}
                    </ul>

                    {canUpgrade && (
                      <Button 
                        className="w-full mt-4"
                        onClick={() => handleUpgrade(plan.id)}
                        disabled={isUpgrading || upgradeMutation.isPending}
                        data-testid={`button-upgrade-${plan.id}`}
                      >
                        {isUpgrading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Redirecting...
                          </>
                        ) : (
                          <>
                            Upgrade to {plan.name}
                            <ArrowRight className="ml-2 h-4 w-4" />
                          </>
                        )}
                      </Button>
                    )}
                    
                    {isCurrentPlan && plan.id !== "free" && (
                      <Button variant="outline" className="w-full mt-4" disabled>
                        Renew Plan
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground mt-4 text-center">
            Payments are processed securely via Paygic. Subscriptions are manual (no auto-renewal).
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-blue-600" />
            <div>
              <CardTitle className="text-sm">Other Settings</CardTitle>
              <CardDescription className="text-xs">Cost settings and account management</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              <strong>Cost Settings:</strong> Go to <span className="font-medium">Integrations</span> page to manage shipping costs, COGS fallback values, and ad spend settings.
            </p>
            <p className="text-muted-foreground">
              <strong>Password:</strong> Click on your avatar in the top-right corner to change your password.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
