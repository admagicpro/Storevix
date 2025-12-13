import { ReactNode, useRef, useState } from "react";
import { AppSidebar } from "./AppSidebar";
import { Button } from "@/components/ui/button";
import { Upload, Lock, Eye, EyeOff } from "lucide-react";
import { useLocation } from "wouter";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, CheckCircle } from "lucide-react";

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [, setLocation] = useLocation();
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const queryClient = useQueryClient();

  const handleQuickUpload = () => {
    setLocation('/import-csv');
  };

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
      setShowPasswordDialog(false);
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
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <main className="flex-1 overflow-auto">
        <div className="h-16 border-b bg-card flex items-center justify-between px-8">
          <h1 className="font-display font-semibold text-lg">Dashboard</h1>
          <div className="flex items-center gap-4">
             <Button 
               variant="outline" 
               size="sm" 
               className="gap-2"
               onClick={handleQuickUpload}
               data-testid="header-csv-upload"
             >
               <Upload className="w-4 h-4" />
               Update via CSV
             </Button>
             <DropdownMenu>
               <DropdownMenuTrigger asChild>
                 <button className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs hover:bg-primary/20 transition-colors cursor-pointer">
                    JS
                 </button>
               </DropdownMenuTrigger>
               <DropdownMenuContent align="end" className="w-56">
                 <DropdownMenuLabel>Account</DropdownMenuLabel>
                 <DropdownMenuSeparator />
                 <DropdownMenuItem 
                   onClick={() => setShowPasswordDialog(true)}
                   className="gap-2 cursor-pointer"
                   data-testid="menu-password-settings"
                 >
                   <Lock className="w-4 h-4" />
                   {passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
                 </DropdownMenuItem>
               </DropdownMenuContent>
             </DropdownMenu>
          </div>
        </div>
        <div className="p-8">
          {children}
        </div>
      </main>

      <Dialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="w-5 h-5" />
              {passwordStatus?.hasPassword ? "Change Password" : "Set Password"}
            </DialogTitle>
            <DialogDescription>
              {passwordStatus?.hasPassword 
                ? "Update your login password" 
                : "Add a password to enable email/password login"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {passwordError && (
              <div className="flex items-center gap-2 p-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                <AlertCircle className="w-3 h-3 flex-shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordStatus?.hasPassword && (
              <div className="grid gap-1.5">
                <Label className="text-xs">Current Password</Label>
                <div className="relative">
                  <Input 
                    type={showPassword ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="h-8 text-sm pr-8"
                    data-testid="dialog-input-current-password"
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

            <div className="grid gap-1.5">
              <Label className="text-xs">New Password</Label>
              <div className="relative">
                <Input 
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="h-8 text-sm pr-8"
                  data-testid="dialog-input-new-password"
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

            <div className="grid gap-1.5">
              <Label className="text-xs">Confirm New Password</Label>
              <Input 
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                className="h-8 text-sm"
                data-testid="dialog-input-confirm-password"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowPasswordDialog(false)}
            >
              Cancel
            </Button>
            <Button 
              onClick={handlePasswordSave} 
              disabled={passwordMutation.isPending || !newPassword || !confirmPassword || (passwordStatus?.hasPassword && !currentPassword)}
              data-testid="dialog-button-save-password"
            >
              {passwordMutation.isPending ? "Saving..." : "Save Password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
