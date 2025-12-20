import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle, XCircle, CreditCard } from "lucide-react";

export default function PaymentCallback() {
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<"verifying" | "success" | "failed">("verifying");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const verifyPayment = async () => {
      const params = new URLSearchParams(window.location.search);
      const orderKeyId = params.get("orderKeyId") || params.get("OrderKeyId");
      const type = params.get("type");

      if (!orderKeyId) {
        setStatus("failed");
        setMessage("No payment reference found");
        return;
      }

      try {
        const res = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderKeyId }),
        });

        const data = await res.json();

        if (data.success && data.status === "success") {
          setStatus("success");
          setMessage(data.message || "Payment successful!");
        } else {
          setStatus("failed");
          setMessage(data.message || data.error || "Payment verification failed");
        }
      } catch (error) {
        setStatus("failed");
        setMessage("Failed to verify payment. Please contact support.");
      }
    };

    verifyPayment();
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
            {status === "verifying" && "Verifying Payment..."}
            {status === "success" && "Payment Successful!"}
            {status === "failed" && "Payment Failed"}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          <p className="text-muted-foreground">{message}</p>
          
          {status === "success" && (
            <Button 
              onClick={() => setLocation("/dashboard")}
              className="w-full"
              data-testid="button-go-dashboard"
            >
              Go to Dashboard
            </Button>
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
