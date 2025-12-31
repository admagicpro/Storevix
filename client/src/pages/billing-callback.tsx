import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle, XCircle, CreditCard } from "lucide-react";

export default function BillingCallback() {
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<"verifying" | "success" | "failed">("verifying");
  const [message, setMessage] = useState("");
  const [plan, setPlan] = useState("");

  useEffect(() => {
    const verifyBilling = async () => {
      const params = new URLSearchParams(window.location.search);
      const chargeId = params.get("charge_id");
      const planId = params.get("plan");

      if (planId) {
        setPlan(planId);
      }

      if (!chargeId) {
        setStatus("failed");
        setMessage("No billing reference found");
        return;
      }

      try {
        const res = await fetch(`/api/billing/confirm?charge_id=${chargeId}&plan=${planId || ""}`);
        
        if (res.redirected) {
          window.location.href = res.url;
          return;
        }

        const data = await res.json();

        if (data.success) {
          setStatus("success");
          setMessage(data.message || "Subscription activated successfully!");
        } else {
          setStatus("failed");
          setMessage(data.message || data.error || "Billing verification failed");
        }
      } catch (error) {
        setStatus("failed");
        setMessage("Failed to verify billing. Please contact support.");
      }
    };

    verifyBilling();
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4">
            {status === "verifying" && (
              <Loader2 className="h-16 w-16 text-blue-500 animate-spin" />
            )}
            {status === "success" && (
              <CheckCircle className="h-16 w-16 text-green-500" />
            )}
            {status === "failed" && (
              <XCircle className="h-16 w-16 text-red-500" />
            )}
          </div>
          <CardTitle className="text-2xl">
            {status === "verifying" && "Activating Subscription..."}
            {status === "success" && "Subscription Activated!"}
            {status === "failed" && "Activation Failed"}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-muted-foreground">{message}</p>
          
          {status === "success" && (
            <div className="space-y-3">
              <div className="p-4 bg-green-500/10 rounded-lg border border-green-500/20">
                <p className="text-sm text-green-600 dark:text-green-400">
                  Welcome to the <strong className="capitalize">{plan}</strong> plan! 
                  Your subscription is now active and billed through your Shopify account.
                </p>
              </div>
              <Button 
                onClick={() => setLocation("/dashboard")}
                className="w-full"
                data-testid="button-go-dashboard"
              >
                Go to Dashboard
              </Button>
            </div>
          )}
          
          {status === "failed" && (
            <div className="space-y-2">
              <Button 
                onClick={() => setLocation("/settings")}
                className="w-full"
                data-testid="button-try-again"
              >
                <CreditCard className="mr-2 h-4 w-4" />
                Try Again
              </Button>
              <Button 
                variant="outline"
                onClick={() => setLocation("/dashboard")}
                className="w-full"
                data-testid="button-go-back"
              >
                Go Back
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
