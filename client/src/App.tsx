import { Router, Route, Switch, useLocation, Link } from "wouter";
import { QueryClientProvider, QueryClient, useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { ThemeProvider, useTheme } from "next-themes";
import { LayoutDashboard, ShoppingCart, Package, IndianRupee, QrCode, Upload, Zap, LogOut, Sun, Moon, Menu, X, TrendingUp, BarChart3, Shield, AlertTriangle, ChevronLeft, ChevronRight, Store, Plus, Check, ChevronDown, Wallet, Lock, Eye, EyeOff, AlertCircle, Settings as SettingsIcon, Pencil, RefreshCw, Brain, MapPin, PackageSearch, Rocket } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Dashboard from "@/pages/dashboard";
import Orders from "@/pages/orders";
import Products from "@/pages/products";
import Settings from "@/pages/settings";
import PackingScanner from "@/pages/packing-scanner";
import ImportCSV from "@/pages/import-csv";
import Integrations from "@/pages/integrations";
import Analytics from "@/pages/analytics";
import Intelligence from "@/pages/intelligence";
import StatePerformance from "@/pages/state-performance";
import ProductPerformance from "@/pages/product-performance";
import InventoryPlanner from "@/pages/inventory-planner";
import PotentialProducts from "@/pages/potential-products";
import Admin from "@/pages/admin";
import AdminLogin from "@/pages/admin-login";
import Marketing from "@/pages/marketing";
import MetaAdsManager from "@/pages/meta-ads-manager";
import OnboardingTour from "@/components/onboarding-tour";
import { OrderNotificationToast } from "@/components/order-notification";
import { PWAInstallPrompt, PWAInstallGate } from "@/components/pwa-install-prompt";
import Landing from "@/pages/landing";
import Login from "@/pages/login";
import ShopifyAuth from "@/pages/shopify-auth";
import NotFound from "@/pages/not-found";
import { RefundPolicy, TermsAndConditions, ShippingPolicy, PrivacyPolicy, ContactUs } from "@/pages/policy";
import PaymentCallback from "@/pages/payment-callback";
import { cn } from "@/lib/utils";
import { clearStoreCache, useStoreId } from "@/lib/store";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const queryClient = new QueryClient();

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  const isDark = resolvedTheme === 'dark';

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="h-9 w-9 rounded-lg"
      data-testid="theme-toggle"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </Button>
  );
}

interface NavLinkProps {
  href: string;
  icon: any;
  children: React.ReactNode;
  onNavigate?: () => void;
}

function NavLink({ href, icon: Icon, children, onNavigate }: NavLinkProps) {
  const [location] = useLocation();
  const isActive = location === href || (href !== '/' && location.startsWith(href));

  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
        isActive
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
      )}
      data-testid={`nav-${href.replace('/', '') || 'dashboard'}`}
      aria-current={isActive ? 'page' : undefined}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {children}
    </Link>
  );
}

function InsightsDropdown({ collapsed, onNavigate, currentPath }: { collapsed: boolean; onNavigate?: () => void; currentPath: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const isInsightsActive = currentPath.startsWith('/intelligence');
  
  const insightsLinks = [
    { href: '/intelligence/state', label: 'State Performance', icon: MapPin },
    { href: '/intelligence/products', label: 'Product Performance', icon: Package },
    { href: '/intelligence/inventory', label: 'Inventory Planner', icon: PackageSearch },
    { href: '/intelligence/potential', label: 'Potential Products', icon: Rocket },
  ];

  if (collapsed) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className={cn(
              "flex items-center justify-center w-full px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
              isInsightsActive
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
            )}
            data-testid="nav-insights-collapsed"
          >
            <Brain className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" className="w-48">
          <DropdownMenuLabel>Intelligent Insights</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {insightsLinks.map((link) => (
            <DropdownMenuItem key={link.href} asChild>
              <Link href={link.href} onClick={onNavigate} className="flex items-center gap-2 cursor-pointer">
                <link.icon className="h-4 w-4" />
                {link.label}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="space-y-0.5">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "flex items-center justify-between w-full px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
          isInsightsActive
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
        )}
        data-testid="nav-insights-dropdown"
      >
        <div className="flex items-center gap-3">
          <Brain className="h-4 w-4" />
          Intelligent Insights
        </div>
        <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
      </button>
      
      {isOpen && (
        <div className="ml-4 pl-3 border-l border-border space-y-0.5">
          {insightsLinks.map((link) => {
            const isActive = currentPath === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                )}
                data-testid={`nav-${link.href.replace(/\//g, '-').slice(1)}`}
              >
                <link.icon className="h-3.5 w-3.5" />
                {link.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StoreDropdown({ user, onLogout }: { user: any; onLogout: () => void }) {
  const { storeId, stores, currentStore, switchStore, addStore, renameStore } = useStoreId();
  const [showAddStore, setShowAddStore] = useState(false);
  const [newStoreName, setNewStoreName] = useState("");
  const [newStoreUrl, setNewStoreUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [renameStoreName, setRenameStoreName] = useState("");
  const [storeToRename, setStoreToRename] = useState<{id: number; name: string; shopifyUrl?: string} | null>(null);
  const [renaming, setRenaming] = useState(false);
  const queryClient = useQueryClient();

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

  const handleSwitchStore = async (id: number) => {
    if (id !== storeId) {
      const success = await switchStore(id);
      if (success) {
        toast.success("Switched to store");
      }
    }
  };

  const handleAddStore = async () => {
    if (!newStoreName.trim()) {
      toast.error("Store name required");
      return;
    }
    setAdding(true);
    const store = await addStore(newStoreName, newStoreUrl || undefined);
    setAdding(false);
    if (store) {
      toast.success("Store added successfully");
      setShowAddStore(false);
      setNewStoreName("");
      setNewStoreUrl("");
    } else {
      toast.error("Failed to add store");
    }
  };

  const handleOpenRename = (store: {id: number; name: string; shopifyUrl?: string}) => {
    setStoreToRename(store);
    setRenameStoreName(store.name);
    setShowRenameDialog(true);
  };

  const handleRenameStore = async () => {
    if (!storeToRename || !renameStoreName.trim()) {
      toast.error("Store name required");
      return;
    }
    setRenaming(true);
    const success = await renameStore(storeToRename.id, renameStoreName.trim());
    setRenaming(false);
    if (success) {
      toast.success("Store renamed successfully");
      setShowRenameDialog(false);
      setStoreToRename(null);
      setRenameStoreName("");
    } else {
      toast.error("Failed to rename store");
    }
  };

  const handleFetchShopifyName = async () => {
    if (!storeToRename) return;
    setRenaming(true);
    try {
      const res = await fetch(`/api/shopify/store-info?storeId=${storeToRename.id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.shopName) {
          setRenameStoreName(data.shopName);
          toast.success("Fetched store name from Shopify");
        } else {
          toast.error("Could not get store name from Shopify");
        }
      } else {
        toast.error("Not connected to Shopify or failed to fetch");
      }
    } catch (error) {
      toast.error("Failed to fetch from Shopify");
    }
    setRenaming(false);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="flex items-center gap-2 pl-3 border-l border-border h-auto py-1.5 hover:bg-muted/50" data-testid="store-dropdown-trigger">
            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center text-white font-semibold text-sm shadow-md">
              {user.email?.charAt(0).toUpperCase() || user.username?.charAt(0).toUpperCase() || 'S'}
            </div>
            <div className="text-left">
              <p className="text-sm font-medium">{user.email || user.username}</p>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Store className="h-3 w-3" />
                {currentStore?.name || 'No store'}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 text-muted-foreground ml-1" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium">{user.email || user.username}</p>
              <p className="text-xs text-muted-foreground">Store Owner</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
            Your Stores
          </DropdownMenuLabel>
          {stores.length === 0 ? (
            <div className="px-2 py-3 text-center">
              <p className="text-sm text-muted-foreground">No stores yet</p>
              <p className="text-xs text-muted-foreground">Add your first store below</p>
            </div>
          ) : (
            stores.map((store) => (
              <div key={store.id} className="flex items-center gap-1 px-2 py-1.5 hover:bg-muted/50 rounded-sm">
                <div 
                  className="flex items-center gap-2 flex-1 cursor-pointer"
                  onClick={() => handleSwitchStore(store.id)}
                  data-testid={`store-switch-${store.id}`}
                >
                  <div className="h-6 w-6 rounded bg-primary/10 flex items-center justify-center">
                    <Store className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{store.name}</p>
                    {store.shopifyUrl && (
                      <p className="text-[10px] text-muted-foreground truncate">{store.shopifyUrl.replace('https://', '').replace('.myshopify.com', '')}</p>
                    )}
                  </div>
                  {store.id === storeId && (
                    <Check className="h-4 w-4 text-primary flex-shrink-0" />
                  )}
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenRename(store);
                  }}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                  data-testid={`store-rename-${store.id}`}
                  title="Rename store"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem 
            onClick={() => setShowAddStore(true)}
            className="flex items-center gap-2 cursor-pointer text-primary"
            data-testid="add-store-button"
          >
            <Plus className="h-4 w-4" />
            <span>Add Another Store</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem 
            onClick={() => setShowPasswordDialog(true)}
            className="flex items-center gap-2 cursor-pointer"
            data-testid="menu-password-settings"
          >
            <Lock className="h-4 w-4" />
            <span>{passwordStatus?.hasPassword ? "Change Password" : "Set Password"}</span>
          </DropdownMenuItem>
          <DropdownMenuItem 
            onClick={onLogout}
            className="flex items-center gap-2 cursor-pointer text-red-500 focus:text-red-500"
            data-testid="logout-button"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={showAddStore} onOpenChange={setShowAddStore}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Store</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="store-name">Store Name *</Label>
              <Input
                id="store-name"
                placeholder="My New Store"
                value={newStoreName}
                onChange={(e) => setNewStoreName(e.target.value)}
                data-testid="input-new-store-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="shopify-url">Shopify URL (optional)</Label>
              <Input
                id="shopify-url"
                placeholder="yourstore.myshopify.com"
                value={newStoreUrl}
                onChange={(e) => setNewStoreUrl(e.target.value)}
                data-testid="input-new-store-url"
              />
              <p className="text-xs text-muted-foreground">
                You can connect Shopify later in Integrations
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddStore(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddStore} disabled={adding || !newStoreName.trim()}>
              {adding ? "Adding..." : "Add Store"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRenameDialog} onOpenChange={setShowRenameDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename Store</DialogTitle>
            <DialogDescription>
              Update your store name or fetch it from Shopify
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="rename-store">Store Name</Label>
              <div className="flex gap-2">
                <Input
                  id="rename-store"
                  placeholder="Store name"
                  value={renameStoreName}
                  onChange={(e) => setRenameStoreName(e.target.value)}
                  data-testid="input-rename-store"
                  className="flex-1"
                />
                {storeToRename?.shopifyUrl && (
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleFetchShopifyName}
                    disabled={renaming}
                    title="Fetch name from Shopify"
                    data-testid="btn-fetch-shopify-name"
                  >
                    <RefreshCw className={cn("h-4 w-4", renaming && "animate-spin")} />
                  </Button>
                )}
              </div>
              {storeToRename?.shopifyUrl && (
                <p className="text-xs text-muted-foreground">
                  Connected to: {storeToRename.shopifyUrl.replace('.myshopify.com', '')}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRenameDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleRenameStore} disabled={renaming || !renameStoreName.trim()}>
              {renaming ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
            <Button variant="outline" onClick={() => setShowPasswordDialog(false)}>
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
    </>
  );
}

function AuthenticatedApp() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [location, setLocation] = useLocation();
  
  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((res) => {
        if (res.ok) return res.json();
        throw new Error("Not authenticated");
      }),
      fetch("/api/admin/check").then((res) => res.json()).catch(() => ({ isAdmin: false }))
    ])
      .then(([userData, adminData]) => {
        setUser(userData);
        const userIsAdmin = adminData.isAdmin || false;
        setIsAdmin(userIsAdmin);
        
        // Auto-redirect admin users to admin dashboard
        if (userIsAdmin && (location === "/" || location === "/dashboard")) {
          setLocation("/admin");
        }
        
        if (!userData.tourCompleted && !userIsAdmin) {
          setShowTour(true);
        }
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const handleTourComplete = async () => {
    try {
      await fetch("/api/auth/complete-tour", { method: "POST" });
      setShowTour(false);
      setUser((prev: any) => ({ ...prev, tourCompleted: true }));
    } catch (error) {
      console.error("Failed to complete tour:", error);
      setShowTour(false);
    }
  };

  const handleTourSkip = async () => {
    try {
      await fetch("/api/auth/complete-tour", { method: "POST" });
      setShowTour(false);
      setUser((prev: any) => ({ ...prev, tourCompleted: true }));
    } catch (error) {
      console.error("Failed to skip tour:", error);
      setShowTour(false);
    }
  };

  const closeSidebar = () => setSidebarOpen(false);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-background">
        <div className="text-center">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" aria-hidden="true" />
          <p className="text-muted-foreground text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearStoreCache(); // Clear cached store data on logout
    queryClient.clear(); // Clear React Query cache
    window.location.href = "/login";
  };

  // Render based on auth state - Router is handled by parent App component
  if (!user) {
    return (
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/signup" component={Login} />
        <Route path="/admin-login" component={AdminLogin} />
        <Route path="/shopify-auth" component={ShopifyAuth} />
        <Route path="/refund-policy" component={RefundPolicy} />
        <Route path="/terms" component={TermsAndConditions} />
        <Route path="/shipping-policy" component={ShippingPolicy} />
        <Route path="/privacy-policy" component={PrivacyPolicy} />
        <Route path="/contact" component={ContactUs} />
        <Route path="/payment-callback" component={PaymentCallback} />
        <Route path="/" component={Landing} />
        <Route component={Landing} />
      </Switch>
    );
  }

  return (
    <PWAInstallGate>
      <AuthenticatedContent 
        user={user} 
        showTour={showTour}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        sidebarCollapsed={sidebarCollapsed}
        setSidebarCollapsed={setSidebarCollapsed}
        sidebarHovered={sidebarHovered}
        setSidebarHovered={setSidebarHovered}
        closeSidebar={closeSidebar}
        handleTourComplete={handleTourComplete}
        handleTourSkip={handleTourSkip}
        handleLogout={handleLogout}
        isAdmin={isAdmin}
      />
    </PWAInstallGate>
  );
}

function AuthenticatedContent({ 
  user, 
  showTour, 
  sidebarOpen, 
  setSidebarOpen, 
  sidebarCollapsed,
  setSidebarCollapsed,
  sidebarHovered,
  setSidebarHovered,
  closeSidebar, 
  handleTourComplete, 
  handleTourSkip, 
  handleLogout,
  isAdmin
}: {
  user: any;
  showTour: boolean;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  sidebarHovered: boolean;
  setSidebarHovered: (hovered: boolean) => void;
  closeSidebar: () => void;
  handleTourComplete: () => void;
  handleTourSkip: () => void;
  handleLogout: () => void;
  isAdmin: boolean;
}) {
  const [location] = useLocation();
  const isPolicyPage = ['/refund-policy', '/terms', '/shipping-policy', '/privacy-policy', '/contact'].includes(location);
  const isAdminPage = location.startsWith('/admin');
  const { storeId } = useStoreId();

  const { data: metaBalance } = useQuery({
    queryKey: ["meta-balance", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/meta/balance?storeId=${storeId}`);
      return res.json();
    },
    enabled: !!storeId,
    refetchInterval: 60000,
    staleTime: 30000,
  });

  const { data: deliveryStats } = useQuery({
    queryKey: ["delivery-stats", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/dashboard/delivery-stats?storeId=${storeId}&days=30`);
      return res.json();
    },
    enabled: !!storeId,
    refetchInterval: 60000,
    staleTime: 30000,
  });

  const deliveryRate = deliveryStats?.deliveryRate ?? 0;

  const { data: marketingWallet } = useQuery({
    queryKey: ["marketing-wallet-status"],
    queryFn: async () => {
      const res = await fetch("/api/marketing/my-wallet");
      return res.json();
    },
    staleTime: 60000,
  });

  const hasMarketing = marketingWallet?.enabled ?? false;

  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [forceRechargeAcknowledged, setForceRechargeAcknowledged] = useState(false);

  const walletBalance = hasMarketing && marketingWallet?.wallet 
    ? parseFloat(marketingWallet.wallet.balance || "0") 
    : null;
  const walletStatus = marketingWallet?.wallet?.status;
  const showLowBalanceBanner = hasMarketing && walletBalance !== null && 
    (walletBalance < 20000 || walletStatus === "paused") && !bannerDismissed;
  const showForceRechargeModal = hasMarketing && walletBalance !== null && 
    (walletBalance < -10000 || walletStatus === "paused") && !forceRechargeAcknowledged;

  // Policy pages render without the sidebar layout
  if (isPolicyPage) {
    return (
      <Switch>
        <Route path="/refund-policy" component={RefundPolicy} />
        <Route path="/terms" component={TermsAndConditions} />
        <Route path="/shipping-policy" component={ShippingPolicy} />
        <Route path="/privacy-policy" component={PrivacyPolicy} />
        <Route path="/contact" component={ContactUs} />
      </Switch>
    );
  }

  // Admin page uses its own full-screen layout with sidebar
  if (isAdminPage) {
    return <Admin />;
  }

  return (
    <>
      {showTour && (
        <OnboardingTour onComplete={handleTourComplete} onSkip={handleTourSkip} />
      )}
      <div className="flex h-screen bg-background">
        {/* Mobile Header */}
        <header className="lg:hidden fixed top-0 left-0 right-0 z-50 h-14 bg-background/95 backdrop-blur-sm border-b border-border px-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-primary via-purple-500 to-pink-500 flex items-center justify-center">
                <TrendingUp className="h-3.5 w-3.5 text-white" />
              </div>
              <span className="font-display font-bold">Storevix</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center text-white font-semibold text-sm shadow-md">
              {user.username?.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {/* Sidebar Overlay */}
        {sidebarOpen && (
          <div 
            className="lg:hidden fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={closeSidebar}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <aside 
          className={cn(
            "fixed lg:static inset-y-0 left-0 z-50 bg-card border-r border-border flex flex-col transition-all duration-300",
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
            sidebarCollapsed && !sidebarHovered ? "lg:w-16" : "w-64"
          )}
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => setSidebarHovered(false)}
          aria-label="Main navigation"
        >
          {/* Logo with Collapse Toggle */}
          <div className="p-4 border-b border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary via-purple-500 to-pink-500 flex items-center justify-center shadow-md flex-shrink-0">
                  <TrendingUp className="h-4 w-4 text-white" />
                </div>
                {(!sidebarCollapsed || sidebarHovered) && <h1 className="text-lg font-bold font-display">Storevix</h1>}
              </div>
              <button
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="hidden lg:flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" role="navigation">
            <NavLink href="/" icon={LayoutDashboard} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Dashboard"}</NavLink>
            
            {/* Intelligent Insights Dropdown */}
            <InsightsDropdown 
              collapsed={sidebarCollapsed && !sidebarHovered} 
              onNavigate={closeSidebar}
              currentPath={location}
            />
            
            <NavLink href="/orders" icon={ShoppingCart} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Orders"}</NavLink>
            <NavLink href="/import-csv" icon={Upload} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Update Status"}</NavLink>
            <NavLink href="/integrations" icon={Zap} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Integrations"}</NavLink>
            <NavLink href="/settings" icon={SettingsIcon} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Settings"}</NavLink>
            
            {hasMarketing && (
              <NavLink href="/marketing" icon={Wallet} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Billing"}</NavLink>
            )}
            
            {isAdmin && (
              <>
                <div className="my-2 border-t border-border" />
                <NavLink href="/admin" icon={Shield} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Admin"}</NavLink>
                <NavLink href="/meta-ads" icon={TrendingUp} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Meta Ads"}</NavLink>
              </>
            )}
          </nav>

          {/* Tools Section */}
          <div className="border-t border-border p-3">
            {(!sidebarCollapsed || sidebarHovered) && <p className="px-3 py-1 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Tools</p>}
            <div className="space-y-1">
              <NavLink href="/packing-scanner" icon={QrCode} onNavigate={closeSidebar}>{(sidebarCollapsed && !sidebarHovered) ? "" : "Packing Scanner"}</NavLink>
            </div>
          </div>

          {/* Logout */}
          <div className="p-3 border-t border-border">
            <button
              onClick={handleLogout}
              className={cn(
                "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors",
                (sidebarCollapsed && !sidebarHovered) && "justify-center"
              )}
              data-testid="button-logout"
              aria-label="Log out of your account"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {(!sidebarCollapsed || sidebarHovered) && "Logout"}
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-auto pt-14 lg:pt-0">
          {/* Desktop Header with Avatar */}
          <div className="hidden lg:flex items-center justify-end gap-3 px-6 py-3 border-b border-border bg-background/50 backdrop-blur-sm sticky top-0 z-10">
            <TooltipProvider>
              {/* Meta Token Expired Warning */}
              {metaBalance?.tokenExpired && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link href="/integrations">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-red-500/10 border-red-500/30 animate-pulse cursor-pointer hover:bg-red-500/20 transition-colors">
                        <svg className="h-4 w-4 text-red-500" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 2C6.477 2 2 6.477 2 12c0 5.013 3.693 9.153 8.505 9.876V14.65H8.031v-2.629h2.474v-1.749c0-2.896 1.411-4.167 3.818-4.167 1.153 0 1.762.085 2.051.124v2.294h-1.642c-1.022 0-1.379.969-1.379 2.061v1.437h2.995l-.406 2.629h-2.588v7.247C18.235 21.236 22 17.062 22 12c0-5.523-4.477-10-10-10z"/>
                        </svg>
                        <span className="text-sm font-medium text-red-500">Reconnect</span>
                        <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                      </div>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    <div className="space-y-1">
                      <p className="font-medium text-red-400">Meta Token Expired!</p>
                      <p className="text-xs">Your Meta access token has expired. Click to reconnect and restore ad spend tracking.</p>
                      {metaBalance.expiredAccounts?.length > 0 && (
                        <p className="text-xs text-muted-foreground">Affected: {metaBalance.expiredAccounts.join(", ")}</p>
                      )}
                    </div>
                  </TooltipContent>
                </Tooltip>
              )}
              {metaBalance?.connected && typeof metaBalance?.balance === 'number' && !isNaN(metaBalance.balance) && !metaBalance?.tokenExpired && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className={cn(
                      "flex items-center gap-2 px-3 py-1.5 rounded-lg border",
                      metaBalance.balance < 2000 
                        ? "bg-red-500/10 border-red-500/30 animate-pulse" 
                        : "bg-gradient-to-r from-blue-500/10 to-purple-500/10 border-blue-500/20"
                    )}>
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2C6.477 2 2 6.477 2 12c0 5.013 3.693 9.153 8.505 9.876V14.65H8.031v-2.629h2.474v-1.749c0-2.896 1.411-4.167 3.818-4.167 1.153 0 1.762.085 2.051.124v2.294h-1.642c-1.022 0-1.379.969-1.379 2.061v1.437h2.995l-.406 2.629h-2.588v7.247C18.235 21.236 22 17.062 22 12c0-5.523-4.477-10-10-10z" className={metaBalance.balance < 2000 ? "text-red-500" : "text-blue-500"}/>
                      </svg>
                      <span className={cn("text-sm font-medium", metaBalance.balance < 2000 && "text-red-500")}>
                        ₹{metaBalance.balance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                      {metaBalance.balance < 2000 && (
                        <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                      )}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    {metaBalance.balance < 2000 ? (
                      <div className="space-y-1">
                        <p className="font-medium text-red-400">Low Balance Warning!</p>
                        <p className="text-xs">Add funds to avoid algorithm disruption. Low balance affects ad delivery and performance.</p>
                      </div>
                    ) : (
                      <p>Meta Ads Balance{metaBalance.accountCount > 1 ? ` (${metaBalance.accountCount} accounts)` : metaBalance.accountNames ? ` (${metaBalance.accountNames})` : ''}</p>
                    )}
                  </TooltipContent>
                </Tooltip>
              )}
              {hasMarketing && marketingWallet?.wallet && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Link href="/marketing">
                      <div className={cn(
                        "flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors hover:opacity-80",
                        parseFloat(marketingWallet.wallet.balance || "0") < 5000
                          ? "bg-red-500/10 border-red-500/30 animate-pulse"
                          : parseFloat(marketingWallet.wallet.balance || "0") < 20000
                            ? "bg-yellow-500/10 border-yellow-500/30"
                            : "bg-green-500/10 border-green-500/20"
                      )} data-testid="header-wallet-balance">
                        <Wallet className={cn(
                          "h-4 w-4",
                          parseFloat(marketingWallet.wallet.balance || "0") < 5000
                            ? "text-red-500"
                            : parseFloat(marketingWallet.wallet.balance || "0") < 20000
                              ? "text-yellow-500"
                              : "text-green-500"
                        )} />
                        <span className={cn(
                          "text-sm font-medium",
                          parseFloat(marketingWallet.wallet.balance || "0") < 5000 && "text-red-500",
                          parseFloat(marketingWallet.wallet.balance || "0") >= 5000 && parseFloat(marketingWallet.wallet.balance || "0") < 20000 && "text-yellow-600 dark:text-yellow-400",
                          parseFloat(marketingWallet.wallet.balance || "0") >= 20000 && "text-green-600 dark:text-green-400"
                        )}>
                          ₹{parseFloat(marketingWallet.wallet.balance || "0").toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </span>
                        {parseFloat(marketingWallet.wallet.balance || "0") < 5000 && (
                          <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                        )}
                      </div>
                    </Link>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    {parseFloat(marketingWallet.wallet.balance || "0") < 5000 ? (
                      <div className="space-y-1">
                        <p className="font-medium text-red-400">Low Wallet Balance!</p>
                        <p className="text-xs">Add funds to avoid service pause. Pausing ads hurts Meta's algorithm learning.</p>
                      </div>
                    ) : (
                      <p>Marketing Wallet Balance - Click to view details</p>
                    )}
                  </TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border",
                    deliveryRate >= 70 
                      ? "bg-green-500/10 border-green-500/20 text-green-600 dark:text-green-400"
                      : deliveryRate >= 50
                        ? "bg-yellow-500/10 border-yellow-500/20 text-yellow-600 dark:text-yellow-400"
                        : "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
                  )}>
                    <Package className="h-4 w-4" />
                    <span className="text-sm font-medium">{deliveryRate.toFixed(1)}%</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Delivery Rate (Last 30 Days)</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <ThemeToggle />
            <StoreDropdown user={user} onLogout={handleLogout} />
          </div>
          <div className="p-2 sm:p-4 lg:p-6 max-w-7xl mx-auto">
            {showLowBalanceBanner && (
              <div className={cn(
                "mb-4 p-3 rounded-lg border flex items-center justify-between gap-3",
                walletBalance !== null && walletBalance < 5000
                  ? "bg-red-500/10 border-red-500/30"
                  : "bg-yellow-500/10 border-yellow-500/30"
              )} data-testid="low-balance-banner">
                <div className="flex items-center gap-3">
                  <AlertTriangle className={cn(
                    "h-5 w-5 flex-shrink-0",
                    walletBalance !== null && walletBalance < 5000 ? "text-red-500" : "text-yellow-500"
                  )} />
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                    <span className={cn(
                      "font-medium text-sm",
                      walletBalance !== null && walletBalance < 5000 ? "text-red-600 dark:text-red-400" : "text-yellow-600 dark:text-yellow-400"
                    )}>
                      {walletStatus === "paused" ? "Billing Paused" : walletBalance !== null && walletBalance < 0 ? "Negative Balance" : "Low Wallet Balance"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {walletStatus === "paused" 
                        ? "Your marketing services are paused. Recharge to resume."
                        : "Pausing ads disrupts Meta's algorithm learning and hurts your ROAS."}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Link href="/marketing">
                    <Button size="sm" variant={walletBalance !== null && walletBalance < 5000 ? "destructive" : "default"} className="text-xs" data-testid="banner-recharge-button">
                      Recharge Now
                    </Button>
                  </Link>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-7 w-7 p-0" 
                    onClick={() => setBannerDismissed(true)}
                    data-testid="banner-dismiss-button"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/dashboard" component={Dashboard} />
              <Route path="/analytics" component={Analytics} />
              <Route path="/intelligence" component={Intelligence} />
              <Route path="/intelligence/state" component={StatePerformance} />
              <Route path="/intelligence/products" component={ProductPerformance} />
              <Route path="/intelligence/inventory" component={InventoryPlanner} />
              <Route path="/intelligence/potential" component={PotentialProducts} />
              <Route path="/orders" component={Orders} />
              <Route path="/products" component={Products} />
              <Route path="/packing-scanner" component={PackingScanner} />
              <Route path="/import-csv" component={ImportCSV} />
              <Route path="/integrations" component={Integrations} />
              <Route path="/settings" component={Settings} />
              <Route path="/marketing" component={Marketing} />
              <Route path="/meta-ads" component={MetaAdsManager} />
              <Route path="/admin" component={Admin} />
              <Route path="/payment-callback" component={PaymentCallback} />
              <Route component={NotFound} />
            </Switch>
          </div>
        </main>
      </div>

      <Dialog open={showForceRechargeModal} onOpenChange={() => {}}>
        <DialogContent className="sm:max-w-md" onPointerDownOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-500">
              <AlertCircle className="h-5 w-5" />
              Urgent: Wallet Requires Recharge
            </DialogTitle>
            <DialogDescription>
              Your wallet balance is critically low (₹{walletBalance?.toLocaleString('en-IN', { maximumFractionDigits: 0 }) || 0}). 
              Marketing services may be interrupted.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20">
              <p className="text-sm text-red-600 dark:text-red-400 font-medium">
                Pausing ads severely impacts Meta's algorithm learning and significantly hurts your ROAS.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                It can take 3-7 days for ad performance to recover after restarting.
              </p>
            </div>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button 
              variant="outline" 
              onClick={() => setForceRechargeAcknowledged(true)}
              className="sm:order-1"
              data-testid="force-modal-dismiss"
            >
              I Understand, Dismiss
            </Button>
            <Link href="/marketing" className="w-full sm:w-auto sm:order-2" onClick={() => setForceRechargeAcknowledged(true)}>
              <Button className="w-full" variant="destructive" data-testid="force-modal-recharge">
                <Wallet className="h-4 w-4 mr-2" />
                Recharge Wallet Now
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <OrderNotificationToast />
        <Toaster position="top-right" />
        <PWAInstallPrompt />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
