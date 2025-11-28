import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Zap, Mail } from "lucide-react";
import { useLocation } from "wouter";

export default function Signup() {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl font-bold font-display">Create Account</CardTitle>
          <CardDescription>Sign up with your preferred method</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            className="w-full gap-2"
            onClick={() => window.location.href = "/shopify-auth"}
            data-testid="button-signup-shopify"
          >
            <Zap className="w-4 h-4" />
            Sign up with Shopify
          </Button>

          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={() => window.location.href = "/api/auth/google"}
            data-testid="button-signup-google"
          >
            <Mail className="w-4 h-4" />
            Sign up with Google
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-muted"></div>
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <div className="text-center text-sm">
            Already have an account?{" "}
            <button
              onClick={() => setLocation("/login")}
              className="text-primary hover:underline font-medium"
            >
              Sign in
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
