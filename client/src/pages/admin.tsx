import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Users, DollarSign, ShoppingCart, Crown, Sparkles, Search, ChevronDown, ChevronUp, Shield, Store, Calendar, Loader2, ArrowLeft } from "lucide-react";
import { useState, useMemo } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useLocation } from "wouter";

interface AdminOverview {
  totalUsers: number;
  freeUsers: number;
  starterUsers: number;
  proUsers: number;
  activeTrials: number;
  mrr: number;
  totalOrders: number;
}

interface AdminUser {
  id: string;
  username: string;
  role: string;
  plan: string;
  effectivePlan: string;
  isOnTrial: boolean;
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  monthlyOrderCount: number;
  totalOrders: number;
  hasShopifyConnected: boolean;
  storeId: number | null;
  createdAt: string;
}

async function fetchAdminOverview(): Promise<AdminOverview> {
  const res = await fetch("/api/admin/overview");
  if (!res.ok) {
    if (res.status === 403) throw new Error("Admin access required");
    throw new Error("Failed to fetch admin overview");
  }
  return res.json();
}

async function fetchAdminUsers(): Promise<AdminUser[]> {
  const res = await fetch("/api/admin/users");
  if (!res.ok) {
    if (res.status === 403) throw new Error("Admin access required");
    throw new Error("Failed to fetch users");
  }
  return res.json();
}

async function updateUserPlan(userId: string, plan: string): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/plan`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) throw new Error("Failed to update user plan");
}

async function updateUserRole(userId: string, role: string): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error("Failed to update user role");
}

async function fetchCurrentUser(): Promise<{ role: string }> {
  const res = await fetch("/api/auth/me");
  if (!res.ok) throw new Error("Not authenticated");
  return res.json();
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(value);
}

function StatCard({ title, value, subtitle, icon: Icon, color }: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: any;
  color: string;
}) {
  return (
    <Card className="relative overflow-hidden">
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
            )}
          </div>
          <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="h-5 w-5 text-white" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PlanBadge({ plan, isOnTrial }: { plan: string; isOnTrial: boolean }) {
  if (isOnTrial) {
    return (
      <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20">
        <Sparkles className="h-3 w-3 mr-1" />
        Trial
      </Badge>
    );
  }
  
  switch (plan) {
    case 'pro':
      return (
        <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20">
          <Crown className="h-3 w-3 mr-1" />
          Pro
        </Badge>
      );
    case 'starter':
      return (
        <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/20">
          <Sparkles className="h-3 w-3 mr-1" />
          Starter
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="bg-gray-500/10 text-gray-500 border-gray-500/20">
          Free
        </Badge>
      );
  }
}

function RoleBadge({ role }: { role: string }) {
  if (role === 'admin') {
    return (
      <Badge variant="outline" className="bg-red-500/10 text-red-500 border-red-500/20">
        <Shield className="h-3 w-3 mr-1" />
        Admin
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      User
    </Badge>
  );
}

export default function Admin() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<string>("createdAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [editingPlan, setEditingPlan] = useState<string>("");
  const [editingRole, setEditingRole] = useState<string>("");

  const { data: currentUser, isLoading: userLoading } = useQuery({
    queryKey: ["current-user"],
    queryFn: fetchCurrentUser,
    staleTime: 30000,
  });

  const isAdmin = currentUser?.role === 'admin';

  const { data: overview, isLoading: overviewLoading, error: overviewError } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: fetchAdminOverview,
    enabled: isAdmin,
  });

  const { data: users, isLoading: usersLoading, error: usersError } = useQuery({
    queryKey: ["admin-users"],
    queryFn: fetchAdminUsers,
    enabled: isAdmin,
  });

  const updatePlanMutation = useMutation({
    mutationFn: ({ userId, plan }: { userId: string; plan: string }) => 
      updateUserPlan(userId, plan),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("User plan updated successfully");
      setSelectedUser(null);
    },
    onError: (error) => {
      toast.error("Failed to update plan: " + (error as Error).message);
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) => 
      updateUserRole(userId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("User role updated successfully");
      setSelectedUser(null);
    },
    onError: (error) => {
      toast.error("Failed to update role: " + (error as Error).message);
    },
  });

  const filteredAndSortedUsers = useMemo(() => {
    if (!users) return [];
    
    let filtered = users.filter((user) => {
      const matchesSearch = user.username.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesPlan = planFilter === "all" || user.plan === planFilter;
      return matchesSearch && matchesPlan;
    });
    
    filtered.sort((a, b) => {
      let aVal: any, bVal: any;
      
      switch (sortField) {
        case "username":
          aVal = a.username.toLowerCase();
          bVal = b.username.toLowerCase();
          break;
        case "plan":
          aVal = a.plan;
          bVal = b.plan;
          break;
        case "totalOrders":
          aVal = a.totalOrders;
          bVal = b.totalOrders;
          break;
        case "createdAt":
        default:
          aVal = new Date(a.createdAt).getTime();
          bVal = new Date(b.createdAt).getTime();
          break;
      }
      
      if (sortDirection === "asc") {
        return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
      } else {
        return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
      }
    });
    
    return filtered;
  }, [users, searchQuery, planFilter, sortField, sortDirection]);

  const toggleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  const SortIcon = ({ field }: { field: string }) => {
    if (sortField !== field) return null;
    return sortDirection === "asc" ? (
      <ChevronUp className="h-4 w-4" />
    ) : (
      <ChevronDown className="h-4 w-4" />
    );
  };

  if (userLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <Shield className="h-16 w-16 text-muted-foreground mb-4" />
        <h1 className="text-2xl font-bold mb-2">Access Denied</h1>
        <p className="text-muted-foreground mb-4">
          You don't have permission to access the admin dashboard.
        </p>
        <Button 
          variant="outline" 
          onClick={() => setLocation("/")}
          data-testid="button-back-to-dashboard"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Dashboard
        </Button>
      </div>
    );
  }

  if (overviewError || usersError) {
    const errorMessage = (overviewError || usersError)?.message;
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <h1 className="text-2xl font-bold mb-2">Error Loading Admin Dashboard</h1>
        <p className="text-muted-foreground">{errorMessage}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" />
            Admin Dashboard
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage users, monitor MRR, and track platform usage
          </p>
        </div>
      </div>

      {overviewLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-6">
                <div className="h-16 bg-muted rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : overview && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Monthly Recurring Revenue"
              value={formatCurrency(overview.mrr)}
              subtitle="From paid subscriptions"
              icon={DollarSign}
              color="bg-gradient-to-br from-green-500 to-emerald-600"
            />
            <StatCard
              title="Total Users"
              value={overview.totalUsers}
              subtitle={`${overview.activeTrials} active trials`}
              icon={Users}
              color="bg-gradient-to-br from-blue-500 to-indigo-600"
            />
            <StatCard
              title="Paying Customers"
              value={overview.starterUsers + overview.proUsers}
              subtitle={`${overview.starterUsers} Starter, ${overview.proUsers} Pro`}
              icon={Crown}
              color="bg-gradient-to-br from-purple-500 to-pink-600"
            />
            <StatCard
              title="Total Orders Tracked"
              value={overview.totalOrders.toLocaleString()}
              subtitle="Across all stores"
              icon={ShoppingCart}
              color="bg-gradient-to-br from-amber-500 to-orange-600"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold">{overview.freeUsers}</p>
                <p className="text-sm text-muted-foreground">Free Users</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-blue-500">{overview.starterUsers}</p>
                <p className="text-sm text-muted-foreground">Starter ($19/mo)</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-purple-500">{overview.proUsers}</p>
                <p className="text-sm text-muted-foreground">Pro ($35/mo)</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-amber-500">{overview.activeTrials}</p>
                <p className="text-sm text-muted-foreground">Active Trials</p>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              User Management
            </CardTitle>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search users..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 w-full sm:w-64"
                  data-testid="input-search-users"
                />
              </div>
              <Select value={planFilter} onValueChange={setPlanFilter}>
                <SelectTrigger className="w-full sm:w-32" data-testid="select-plan-filter">
                  <SelectValue placeholder="All Plans" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Plans</SelectItem>
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="starter">Starter</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {usersLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <ScrollArea className="w-full">
              <div className="min-w-[800px]">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th 
                        className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground"
                        onClick={() => toggleSort("username")}
                      >
                        <div className="flex items-center gap-1">
                          Username
                          <SortIcon field="username" />
                        </div>
                      </th>
                      <th className="text-left py-3 px-4 font-medium text-muted-foreground">Role</th>
                      <th 
                        className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground"
                        onClick={() => toggleSort("plan")}
                      >
                        <div className="flex items-center gap-1">
                          Plan
                          <SortIcon field="plan" />
                        </div>
                      </th>
                      <th 
                        className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground"
                        onClick={() => toggleSort("totalOrders")}
                      >
                        <div className="flex items-center gap-1">
                          Orders
                          <SortIcon field="totalOrders" />
                        </div>
                      </th>
                      <th className="text-left py-3 px-4 font-medium text-muted-foreground">Shopify</th>
                      <th 
                        className="text-left py-3 px-4 font-medium text-muted-foreground cursor-pointer hover:text-foreground"
                        onClick={() => toggleSort("createdAt")}
                      >
                        <div className="flex items-center gap-1">
                          Joined
                          <SortIcon field="createdAt" />
                        </div>
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAndSortedUsers.map((user) => (
                      <tr key={user.id} className="border-b border-border hover:bg-muted/50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center text-white font-semibold text-sm">
                              {user.username.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-medium">{user.username}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <RoleBadge role={user.role} />
                        </td>
                        <td className="py-3 px-4">
                          <PlanBadge plan={user.plan} isOnTrial={user.isOnTrial} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-sm">
                            <span className="font-medium">{user.totalOrders.toLocaleString()}</span>
                            <span className="text-muted-foreground"> total</span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {user.monthlyOrderCount} this month
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {user.hasShopifyConnected ? (
                            <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20">
                              <Store className="h-3 w-3 mr-1" />
                              Connected
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              Not connected
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-sm text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {format(new Date(user.createdAt), "MMM d, yyyy")}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedUser(user);
                              setEditingPlan(user.plan);
                              setEditingRole(user.role);
                            }}
                            data-testid={`button-edit-user-${user.id}`}
                          >
                            Edit
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {filteredAndSortedUsers.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-muted-foreground">
                          No users found matching your criteria
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedUser} onOpenChange={() => setSelectedUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User: {selectedUser?.username}</DialogTitle>
            <DialogDescription>
              Update user's plan or role. Changes take effect immediately.
            </DialogDescription>
          </DialogHeader>
          
          {selectedUser && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Subscription Plan</label>
                <Select value={editingPlan} onValueChange={setEditingPlan}>
                  <SelectTrigger data-testid="select-edit-plan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free">Free (500 orders/month)</SelectItem>
                    <SelectItem value="starter">Starter ($19/month - Unlimited)</SelectItem>
                    <SelectItem value="pro">Pro ($35/month - Unlimited)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium">User Role</label>
                <Select value={editingRole} onValueChange={setEditingRole}>
                  <SelectTrigger data-testid="select-edit-role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p className="font-medium mb-1">User Stats</p>
                <p className="text-muted-foreground">
                  Total Orders: {selectedUser.totalOrders.toLocaleString()} | 
                  Monthly: {selectedUser.monthlyOrderCount} | 
                  Shopify: {selectedUser.hasShopifyConnected ? "Connected" : "Not connected"}
                </p>
                {selectedUser.isOnTrial && selectedUser.trialEndsAt && (
                  <p className="text-amber-500 mt-1">
                    Trial ends: {format(new Date(selectedUser.trialEndsAt), "MMM d, yyyy")}
                  </p>
                )}
              </div>
            </div>
          )}
          
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedUser(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!selectedUser) return;
                
                const planChanged = editingPlan !== selectedUser.plan;
                const roleChanged = editingRole !== selectedUser.role;
                
                if (planChanged) {
                  updatePlanMutation.mutate({ userId: selectedUser.id, plan: editingPlan });
                }
                if (roleChanged) {
                  updateRoleMutation.mutate({ userId: selectedUser.id, role: editingRole });
                }
                if (!planChanged && !roleChanged) {
                  setSelectedUser(null);
                }
              }}
              disabled={updatePlanMutation.isPending || updateRoleMutation.isPending}
              data-testid="button-save-user"
            >
              {(updatePlanMutation.isPending || updateRoleMutation.isPending) && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
