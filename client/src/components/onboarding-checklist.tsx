import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { 
  ShoppingCart, 
  Megaphone, 
  Truck, 
  Settings, 
  CheckCircle2, 
  ChevronRight,
  X,
  Sparkles,
  ArrowRight
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStoreId } from "@/lib/store";
import { useLocation } from "wouter";
import { motion } from "framer-motion";

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  href: string;
  isComplete: boolean;
  isRequired: boolean;
}

export function OnboardingChecklist() {
  const { storeId } = useStoreId();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();

  // Fetch onboarding state first - this determines if we show the component
  const { data: onboardingState, isLoading: onboardingLoading } = useQuery({
    queryKey: ["onboardingState", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/onboarding-state?storeId=${storeId}`);
      if (!res.ok) return { dismissed: false };
      return res.json();
    },
    enabled: !!storeId,
    staleTime: Infinity,
  });

  // All other queries - only fetch if not dismissed to save resources
  const shouldFetch = !!storeId && !onboardingState?.dismissed;

  const { data: shopifyAuth } = useQuery({
    queryKey: ["shopifyAuth", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shopify/auth?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: shouldFetch,
  });

  const { data: metaConnection } = useQuery({
    queryKey: ["metaConnection", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/meta/connection?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: shouldFetch,
  });

  const { data: shippingStatus } = useQuery({
    queryKey: ["shippingStatus", storeId],
    queryFn: async () => {
      const [shiprocket, delhivery, expressfly, ithink] = await Promise.all([
        fetch(`/api/shiprocket/status?storeId=${storeId}`).then(r => r.ok ? r.json() : null),
        fetch(`/api/delhivery/status?storeId=${storeId}`).then(r => r.ok ? r.json() : null),
        fetch(`/api/expressfly/status?storeId=${storeId}`).then(r => r.ok ? r.json() : null),
        fetch(`/api/ithink/status?storeId=${storeId}`).then(r => r.ok ? r.json() : null),
      ]);
      return {
        hasAnyConnected: shiprocket?.connected || delhivery?.connected || expressfly?.connected || ithink?.connected
      };
    },
    enabled: shouldFetch,
  });

  const { data: costSettings } = useQuery({
    queryKey: ["costSettings", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/cost-settings?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: shouldFetch,
  });

  const dismissMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/onboarding-state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, dismissed: true }),
      });
      if (!res.ok) throw new Error("Failed to dismiss");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["onboardingState", storeId] });
    },
  });

  // Build steps array
  const steps: OnboardingStep[] = [
    {
      id: "shopify",
      title: "Connect Shopify",
      description: "Import your orders and products",
      icon: ShoppingCart,
      href: "/integrations",
      isComplete: !!shopifyAuth?.isConnected,
      isRequired: true,
    },
    {
      id: "meta",
      title: "Connect Meta Ads",
      description: "Track your advertising costs",
      icon: Megaphone,
      href: "/integrations",
      isComplete: !!metaConnection?.connected,
      isRequired: false,
    },
    {
      id: "shipping",
      title: "Connect Shipping Provider",
      description: "Auto-sync delivery statuses",
      icon: Truck,
      href: "/integrations",
      isComplete: !!shippingStatus?.hasAnyConnected,
      isRequired: false,
    },
    {
      id: "costs",
      title: "Configure Cost Settings",
      description: "Set shipping costs & fallback values",
      icon: Settings,
      href: "/integrations",
      isComplete: !!(costSettings?.shippingCost > 0 || costSettings?.fallbackCogs > 0),
      isRequired: false,
    },
  ];

  const completedSteps = steps.filter(s => s.isComplete).length;
  const progress = (completedSteps / steps.length) * 100;
  const allComplete = completedSteps === steps.length;
  const nextStep = steps.find(s => !s.isComplete);

  // Don't render while loading onboarding state (prevents flash)
  if (onboardingLoading) return null;
  
  // Don't render if dismissed or all complete
  if (onboardingState?.dismissed || allComplete) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.3 }}
    >
      <Card className="border-2 border-dashed border-primary/20 bg-gradient-to-br from-primary/5 via-background to-background overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <Sparkles className="w-5 h-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  Get Started with Storevix
                  <Badge variant="secondary" className="text-xs">
                    {completedSteps}/{steps.length} complete
                  </Badge>
                </CardTitle>
                <CardDescription className="text-sm">
                  Complete these steps to unlock all features
                </CardDescription>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              onClick={() => dismissMutation.mutate()}
              data-testid="button-dismiss-onboarding"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
          <Progress value={progress} className="h-2 mt-4" />
        </CardHeader>

        <CardContent className="pt-0 pb-4">
          <div className="grid gap-2">
            {steps.map((step, index) => {
              const Icon = step.icon;
              const isNext = nextStep?.id === step.id;
              
              return (
                <motion.button
                  key={step.id}
                  onClick={() => navigate(step.href)}
                  className={cn(
                    "w-full flex items-center gap-3 p-3 rounded-lg text-left transition-all",
                    step.isComplete 
                      ? "bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800" 
                      : isNext
                        ? "bg-primary/5 border-2 border-primary/30 hover:bg-primary/10"
                        : "bg-muted/30 hover:bg-muted/50 border border-transparent"
                  )}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  data-testid={`onboarding-step-${step.id}`}
                >
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                    step.isComplete 
                      ? "bg-green-500 text-white" 
                      : isNext
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                  )}>
                    {step.isComplete ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <span className="text-sm font-semibold">{index + 1}</span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-sm font-medium",
                        step.isComplete && "text-green-700 dark:text-green-400"
                      )}>
                        {step.title}
                      </span>
                      {step.isRequired && !step.isComplete && (
                        <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                          Required
                        </Badge>
                      )}
                      {step.isComplete && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {step.description}
                    </p>
                  </div>

                  <div className={cn(
                    "p-1.5 rounded-md shrink-0",
                    step.isComplete 
                      ? "bg-green-100 dark:bg-green-900/30" 
                      : "bg-muted"
                  )}>
                    <Icon className={cn(
                      "w-4 h-4",
                      step.isComplete 
                        ? "text-green-600 dark:text-green-400" 
                        : "text-muted-foreground"
                    )} />
                  </div>

                  {!step.isComplete && (
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  )}
                </motion.button>
              );
            })}
          </div>

          {nextStep && (
            <div className="mt-4 flex justify-end">
              <Button 
                onClick={() => navigate(nextStep.href)}
                className="gap-2"
                data-testid="button-continue-setup"
              >
                Continue Setup
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
