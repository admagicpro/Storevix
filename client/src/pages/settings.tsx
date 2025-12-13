import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Lock, Eye, EyeOff, CheckCircle, AlertCircle } from "lucide-react";

export default function Settings() {
  const queryClient = useQueryClient();
  
  // Password settings
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");

  // Password queries and mutations
  const { data: passwordStatus } = useQuery({
    queryKey: ["hasPassword"],
    queryFn: async () => {
      const res = await fetch("/api/auth/has-password");
      if (!res.ok) throw new Error("Failed to check password status");
      return res.json();
    },
  });

  const passwordMutation = useMutation({
    mutationFn: async (data: { currentPassword?: string; newPassword: string }) => {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Failed to set password");
      return result;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["hasPassword"] });
      toast.success(data.message);
      setNewPassword("");
      setConfirmPassword("");
      setCurrentPassword("");
      setPasswordError("");
    },
    onError: (error: any) => {
      setPasswordError(error.message);
    }
  });

  const handlePasswordSave = () => {
    setPasswordError("");
    
    if (newPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      return;
    }
    
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match");
      return;
    }
    
    passwordMutation.mutate({
      currentPassword: passwordStatus?.hasPassword ? currentPassword : undefined,
      newPassword,
    });
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight font-display">Account Settings</h2>
        <p className="text-xs text-muted-foreground mt-1">Manage your account security.</p>
      </div>

      <Card>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-sm">
                {passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
              </CardTitle>
              <CardDescription className="text-xs">
                {passwordStatus?.hasPassword 
                  ? "Update your login password" 
                  : "Add a password to enable email/password login"}
              </CardDescription>
            </div>
          </div>
          {passwordStatus?.hasPassword && (
            <div className="flex items-center gap-1 mt-2 text-xs text-green-600">
              <CheckCircle className="h-3 w-3" />
              Password is set
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-3 px-4 pb-4">
          {passwordError && (
            <div className="flex items-center gap-2 p-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
              <AlertCircle className="w-3 h-3 flex-shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          {passwordStatus?.hasPassword && (
            <div className="grid gap-1.5 max-w-xs">
              <Label className="text-xs">Current Password</Label>
              <div className="relative">
                <Input 
                  type={showPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="h-8 text-sm pr-8"
                  data-testid="input-current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          )}

          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">New Password</Label>
            <div className="relative">
              <Input 
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="h-8 text-sm pr-8"
                data-testid="input-new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="grid gap-1.5 max-w-xs">
            <Label className="text-xs">Confirm New Password</Label>
            <Input 
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              className="h-8 text-sm"
              data-testid="input-confirm-password"
            />
          </div>
        </CardContent>
        <CardFooter className="bg-muted/50 px-4 py-3">
          <Button 
            onClick={handlePasswordSave} 
            disabled={passwordMutation.isPending || !newPassword || !confirmPassword || (passwordStatus?.hasPassword && !currentPassword)} 
            size="sm" 
            className="h-7 text-xs gap-1"
            data-testid="button-save-password"
          >
            <Lock className="h-3 w-3" />
            {passwordMutation.isPending ? "Saving..." : passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
