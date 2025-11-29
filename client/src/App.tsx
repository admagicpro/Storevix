import { Router, Route, Switch } from "wouter";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { ThemeProvider } from "next-themes";
import { SidebarProvider, Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarMenuButton } from "@/components/ui/sidebar";
import { LayoutDashboard, ShoppingCart, Package, Settings as SettingsIcon, QrCode, Upload, Zap, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import Dashboard from "@/pages/dashboard";
import Orders from "@/pages/orders";
import Products from "@/pages/products";
import Settings from "@/pages/settings";
import PackingScanner from "@/pages/packing-scanner";
import ImportCSV from "@/pages/import-csv";
import Integrations from "@/pages/integrations";
import Login from "@/pages/login";
import Signup from "@/pages/signup";
import ShopifyAuth from "@/pages/shopify-auth";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient();

function AuthenticatedApp() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => {
        if (res.ok) return res.json();
        throw new Error("Not authenticated");
      })
      .then((data) => setUser(data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="flex items-center justify-center h-screen">Loading...</div>;
  }

  if (!user) {
    return (
      <Router>
        <Route path="/login" component={Login} />
        <Route path="/signup" component={Signup} />
        <Route path="/shopify-auth" component={ShopifyAuth} />
        <Route component={Login} />
      </Router>
    );
  }

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  return (
    <Router>
      <SidebarProvider>
        <div className="flex h-screen bg-background">
          <Sidebar className="border-r">
            <SidebarHeader className="border-b p-4 space-y-4">
              <h1 className="text-xl font-bold font-display text-primary">Profit Dashboard</h1>
              <div className="text-xs text-muted-foreground truncate">{user.username}</div>
            </SidebarHeader>
            <SidebarContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/" className="flex items-center gap-2">
                      <LayoutDashboard className="w-4 h-4" />
                      Dashboard
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/orders" className="flex items-center gap-2">
                      <ShoppingCart className="w-4 h-4" />
                      Orders
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/products" className="flex items-center gap-2">
                      <Package className="w-4 h-4" />
                      Products
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/packing-scanner" className="flex items-center gap-2">
                      <QrCode className="w-4 h-4" />
                      Packing Scanner
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/import-csv" className="flex items-center gap-2">
                      <Upload className="w-4 h-4" />
                      Import CSV
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/integrations" className="flex items-center gap-2">
                      <Zap className="w-4 h-4" />
                      Integrations
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <a href="/settings" className="flex items-center gap-2">
                      <SettingsIcon className="w-4 h-4" />
                      Settings
                    </a>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem className="mt-auto">
                  <SidebarMenuButton onClick={handleLogout}>
                    <LogOut className="w-4 h-4" />
                    Logout
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarContent>
          </Sidebar>

          <main className="flex-1 overflow-auto">
            <div className="p-8 max-w-7xl">
              <Switch>
                <Route path="/" component={Dashboard} />
                <Route path="/orders" component={Orders} />
                <Route path="/products" component={Products} />
                <Route path="/packing-scanner" component={PackingScanner} />
                <Route path="/import-csv" component={ImportCSV} />
                <Route path="/integrations" component={Integrations} />
                <Route path="/settings" component={Settings} />
                <Route component={NotFound} />
              </Switch>
            </div>
          </main>
        </div>
      </SidebarProvider>
    </Router>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
        <AuthenticatedApp />
        <Toaster position="top-right" />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
