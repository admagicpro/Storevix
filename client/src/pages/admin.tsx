import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { 
  Users, DollarSign, ShoppingCart, Crown, Sparkles, Search, 
  Shield, Store, Calendar, Loader2, ArrowLeft, UserCheck, 
  Eye, EyeOff, Ticket, Settings, BarChart3, TrendingUp,
  Plus, Trash2, Edit, LogIn, ChevronDown, X, AlertTriangle, User,
  Wallet, CreditCard, RefreshCw, History, Percent, Play, CheckCircle, XCircle, Pause, FileText, ExternalLink, IndianRupee, Check, Zap
} from "lucide-react";
import { useState, useMemo, useEffect, useRef } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";
import { AdminLayout } from "@/components/admin-layout";
import MetaAdsManager from "@/pages/meta-ads-manager";

function AnimatedNumber({ value, formatter, decimals = 0 }: { value: number; formatter?: (n: number) => string; decimals?: number }) {
  const [displayValue, setDisplayValue] = useState(value);
  const previousValueRef = useRef(value);
  
  useEffect(() => {
    const startValue = previousValueRef.current;
    const endValue = value;
    
    if (startValue === endValue) return;
    
    const duration = 800;
    const startTime = performance.now();
    let animationFrame: number;
    
    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      const easeOutQuart = 1 - Math.pow(1 - progress, 4);
      const current = startValue + (endValue - startValue) * easeOutQuart;
      
      setDisplayValue(current);
      
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate);
      } else {
        previousValueRef.current = endValue;
      }
    };
    
    animationFrame = requestAnimationFrame(animate);
    
    return () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, [value]);
  
  const roundedValue = decimals > 0 
    ? Number(displayValue.toFixed(decimals)) 
    : Math.round(displayValue);
  const formatted = formatter ? formatter(roundedValue) : roundedValue.toString();
  return <>{formatted}</>;
}

const ADMIN_EMAIL = "osmgrowthfactory@gmail.com";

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
  email?: string;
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
  canUseTokenConnection: boolean;
  bonusDays: number;
  createdAt: string;
}

interface Coupon {
  id: number;
  code: string;
  userId: string | null;
  discountPercent: number;
  discountType: string;
  validForPlan: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

interface UserDiscount {
  id: number;
  userId: string;
  discountPercent: number;
  reason: string | null;
  appliedBy: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

interface PlatformPricing {
  id: number;
  pricingModel: string;
  starterMonthlyPrice: string;
  proMonthlyPrice: string;
  basePrice: string;
  pricePerOrder: string;
  tier1Limit: number;
  tier1Price: string;
  tier2Limit: number;
  tier2Price: string;
  tier3Limit: number;
  tier3Price: string;
  autoUpgrade: boolean;
}

interface AdminStats {
  dailySignups: Array<{ date: string; count: number }>;
  dailyOrders: Array<{ date: string; count: number }>;
  monthlyRevenue: Array<{ month: string; revenue: number }>;
}

interface MarketingWalletWithUser {
  id: number;
  userId: string;
  balance: string;
  isEnabled: boolean;
  minimumFee: string;
  status: string;
  walletStartDate: string | null;
  createdAt: string;
  username?: string;
  email?: string;
}

interface WalletTransaction {
  id: number;
  walletId: number;
  type: string;
  amount: string;
  balanceAfter: string;
  description: string | null;
  referenceId: string | null;
  createdAt: string;
}

interface RevenueSlab {
  id: number;
  minRevenue: string;
  maxRevenue: string | null;
  feePercent: string;
  createdAt: string;
}

interface BillingLog {
  id: number;
  walletId: number;
  billingDate: string;
  mtdRevenue: string;
  applicableSlab: string;
  feePercent: string;
  expectedMonthlyFee: string;
  dailyDeduction: string;
  cumulativeDeductions: string;
  success: boolean;
  errorMessage: string | null;
  createdAt: string;
}

interface FeePreview {
  mtdRevenue: number;
  applicableSlab: { feePercent: string; minRevenue: string; maxRevenue: string | null } | null;
  expectedMonthlyFee: number;
  minimumFee: number;
  finalFee: number;
  cumulativeDeductions: number;
  remainingDays: number;
  dailyDeduction: number;
  currentBalance: number;
  canDeduct: boolean;
}

interface MarketingAnalytics {
  summary: {
    totalClients: number;
    activeClients: number;
    pausedClients: number;
    totalRevenue: number;
    totalAdSpend: number;
    avgRoas: number;
    totalFees: number;
    totalWalletBalance: number;
    predictedMonthlyFees: number;
    dayOfMonth: number;
    daysInMonth: number;
  };
  clients: Array<{
    userId: string;
    email: string;
    username: string;
    storeName: string;
    storeId: number;
    revenue: number;
    adSpend: number;
    roas: number;
    fees: number;
    cumulativeDeductions: number;
    balance: number;
    status: string;
    feePercent: number;
    lastSyncedAt: string | null;
    isStale: boolean;
  }>;
  staleClients: Array<{
    userId: string;
    storeId: number;
    storeName: string;
    lastSyncedAt: string | null;
  }>;
  dateRange: {
    start: string;
    end: string;
  };
}

async function fetchMarketingWallets(): Promise<MarketingWalletWithUser[]> {
  const res = await fetch("/api/admin/marketing/wallets", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch wallets");
  return res.json();
}

async function fetchMarketingAnalytics(startDate?: string, endDate?: string): Promise<MarketingAnalytics> {
  const params = new URLSearchParams();
  if (startDate) params.append("startDate", startDate);
  if (endDate) params.append("endDate", endDate);
  const res = await fetch(`/api/admin/marketing-analytics?${params.toString()}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch marketing analytics");
  return res.json();
}

async function fetchGlobalSlabs(): Promise<RevenueSlab[]> {
  const res = await fetch("/api/admin/marketing/slabs", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch slabs");
  return res.json();
}

async function fetchWalletTransactions(userId: string): Promise<WalletTransaction[]> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/transactions`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch transactions");
  return res.json();
}

async function fetchBillingLogs(userId: string): Promise<BillingLog[]> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/billing-logs`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch billing logs");
  return res.json();
}

async function fetchFeePreview(userId: string): Promise<FeePreview> {
  const res = await fetch(`/api/admin/marketing/billing/preview/${userId}`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch fee preview");
  return res.json();
}

interface UserSlabOverride {
  customSlabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }> | null;
  customMinimumFee: string | null;
}

async function fetchUserSlabOverride(userId: string): Promise<UserSlabOverride> {
  const res = await fetch(`/api/admin/marketing/user/${userId}/slabs`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch user slab override");
  return res.json();
}

async function updateUserSlabOverride(userId: string, customSlabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }> | null, customMinimumFee: string | null): Promise<void> {
  const res = await fetch(`/api/admin/marketing/user/${userId}/slabs`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ customSlabs, customMinimumFee }),
  });
  if (!res.ok) throw new Error("Failed to update user slab override");
}

async function enableMarketingService(userId: string): Promise<void> {
  const res = await fetch(`/api/admin/marketing/enable/${userId}`, { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to enable service");
}

async function disableMarketingService(userId: string): Promise<void> {
  const res = await fetch(`/api/admin/marketing/disable/${userId}`, { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to disable service");
}

async function removeStoreFromMarketing(storeId: number): Promise<void> {
  const res = await fetch(`/api/admin/marketing/remove-store/${storeId}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) throw new Error("Failed to remove store from marketing");
}

async function rechargeWallet(userId: string, amount: number, description: string): Promise<void> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/recharge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ amount, description }),
  });
  if (!res.ok) throw new Error("Failed to recharge wallet");
}

async function deductWallet(userId: string, amount: number, description: string): Promise<void> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/deduct`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ amount, description }),
  });
  if (!res.ok) throw new Error("Failed to deduct from wallet");
}

async function updateMinimumFee(userId: string, minimumFee: number): Promise<void> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/minimum-fee`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ minimumFee }),
  });
  if (!res.ok) throw new Error("Failed to update minimum fee");
}

async function updateWalletStartDate(userId: string, walletStartDate: string | null): Promise<void> {
  const res = await fetch(`/api/admin/marketing/wallet/${userId}/start-date`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ walletStartDate }),
  });
  if (!res.ok) throw new Error("Failed to update wallet start date");
}

async function updateGlobalSlabs(slabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }>): Promise<void> {
  const res = await fetch("/api/admin/marketing/slabs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ slabs }),
  });
  if (!res.ok) throw new Error("Failed to update slabs");
}

async function runDailyBilling(userId: string): Promise<void> {
  const res = await fetch(`/api/admin/marketing/billing/run/${userId}`, { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to run billing");
}

async function runAllBilling(): Promise<void> {
  const res = await fetch("/api/admin/marketing/billing/run-all", { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to run billing for all");
}

async function syncAllMarketingClients(): Promise<{
  processed: number;
  successful: number;
  failed: number;
  results: Array<{
    userId: string;
    storeName: string;
    success: boolean;
    ordersCount?: number;
    error?: string;
  }>;
}> {
  const res = await fetch("/api/admin/marketing/sync-all", { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to sync marketing clients");
  return res.json();
}

async function runMonthEndWithSync(): Promise<{
  syncResults: { processed: number; successful: number; failed: number };
  billingResults: { processed: number; successful: number; failed: number; totalAdjustment: number };
}> {
  const res = await fetch("/api/admin/marketing/month-end-with-sync", { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to run month-end process");
  return res.json();
}

async function fetchAdminCheck(): Promise<{ isAdmin: boolean; email?: string }> {
  const res = await fetch("/api/admin/check", { credentials: "include" });
  return res.json();
}

async function fetchAdminOverview(): Promise<AdminOverview> {
  const res = await fetch("/api/admin/overview", { credentials: "include" });
  if (!res.ok) throw new Error("Admin access required");
  return res.json();
}

async function fetchAdminUsers(): Promise<AdminUser[]> {
  const res = await fetch("/api/admin/users", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch users");
  return res.json();
}

async function fetchAdminStats(): Promise<AdminStats> {
  const res = await fetch("/api/admin/stats", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch stats");
  return res.json();
}

async function fetchCoupons(): Promise<Coupon[]> {
  const res = await fetch("/api/admin/coupons", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch coupons");
  return res.json();
}

async function fetchUserDiscounts(): Promise<UserDiscount[]> {
  const res = await fetch("/api/admin/user-discounts", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch discounts");
  return res.json();
}

async function fetchPlatformPricing(): Promise<PlatformPricing> {
  const res = await fetch("/api/admin/pricing", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch pricing");
  return res.json();
}

async function fetchImpersonationStatus(): Promise<{ impersonating: boolean; originalAdminId?: string }> {
  const res = await fetch("/api/admin/impersonation-status", { credentials: "include" });
  return res.json();
}

async function impersonateUser(userId: string): Promise<any> {
  const res = await fetch(`/api/admin/impersonate/${userId}`, { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to impersonate");
  return res.json();
}

async function stopImpersonation(): Promise<void> {
  const res = await fetch("/api/admin/stop-impersonation", { method: "POST", credentials: "include" });
  if (!res.ok) throw new Error("Failed to stop impersonation");
}

async function updateUserPlan(userId: string, plan: string): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/plan`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) throw new Error("Failed to update plan");
}

async function updateUserRole(userId: string, role: string): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error("Failed to update role");
}

async function updateTokenPermission(userId: string, canUseTokenConnection: boolean): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/token-permission`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ canUseTokenConnection }),
  });
  if (!res.ok) throw new Error("Failed to update token permission");
}

async function updateBonusDays(userId: string, bonusDays: number): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}/bonus-days`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ bonusDays }),
  });
  if (!res.ok) throw new Error("Failed to update bonus days");
}

async function deleteUser(userId: string): Promise<void> {
  const res = await fetch(`/api/admin/users/${userId}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.error || "Failed to delete user");
  }
}

async function createCoupon(coupon: Partial<Coupon>): Promise<Coupon> {
  const res = await fetch("/api/admin/coupons", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(coupon),
  });
  if (!res.ok) throw new Error("Failed to create coupon");
  return res.json();
}

async function deleteCoupon(id: number): Promise<void> {
  const res = await fetch(`/api/admin/coupons/${id}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) throw new Error("Failed to delete coupon");
}

async function createUserDiscount(discount: Partial<UserDiscount>): Promise<UserDiscount> {
  const res = await fetch("/api/admin/user-discounts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(discount),
  });
  if (!res.ok) throw new Error("Failed to create discount");
  return res.json();
}

async function deleteUserDiscount(id: number): Promise<void> {
  const res = await fetch(`/api/admin/user-discounts/${id}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) throw new Error("Failed to delete discount");
}

async function updatePlatformPricing(pricing: Partial<PlatformPricing>): Promise<PlatformPricing> {
  const res = await fetch("/api/admin/pricing", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(pricing),
  });
  if (!res.ok) throw new Error("Failed to update pricing");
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
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{title}</p>
            <p className="text-xl font-bold mt-1">{value}</p>
            {subtitle && (
              <p className="text-[10px] text-muted-foreground mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className={`h-8 w-8 rounded-lg flex items-center justify-center ${color}`}>
            <Icon className="h-4 w-4 text-white" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function PlanBadge({ plan, isOnTrial }: { plan: string; isOnTrial: boolean }) {
  if (isOnTrial) {
    return (
      <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20 text-[10px]">
        <Sparkles className="h-2.5 w-2.5 mr-0.5" />
        Trial
      </Badge>
    );
  }
  
  switch (plan) {
    case 'pro':
      return (
        <Badge variant="outline" className="bg-purple-500/10 text-purple-500 border-purple-500/20 text-[10px]">
          <Crown className="h-2.5 w-2.5 mr-0.5" />
          Pro
        </Badge>
      );
    case 'starter':
      return (
        <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/20 text-[10px]">
          Starter
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="bg-gray-500/10 text-gray-500 border-gray-500/20 text-[10px]">
          Free
        </Badge>
      );
  }
}

export default function Admin() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [activeSection, setActiveSection] = useState("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [editingPlan, setEditingPlan] = useState<string>("");
  const [editingRole, setEditingRole] = useState<string>("");
  const [editingBonusDays, setEditingBonusDays] = useState<number>(0);
  
  const [showCouponDialog, setShowCouponDialog] = useState(false);
  const [newCoupon, setNewCoupon] = useState({ code: "", discountPercent: 20, validForPlan: "pro" });
  
  const [showDiscountDialog, setShowDiscountDialog] = useState(false);
  const [discountUserId, setDiscountUserId] = useState("");
  const [newDiscount, setNewDiscount] = useState({ discountPercent: 20, reason: "" });
  
  const [pricingModel, setPricingModel] = useState("fixed");

  const [selectedWalletUser, setSelectedWalletUser] = useState<MarketingWalletWithUser | null>(null);
  const [showRechargeDialog, setShowRechargeDialog] = useState(false);
  const [showDeductDialog, setShowDeductDialog] = useState(false);
  const [showTransactionsDialog, setShowTransactionsDialog] = useState(false);
  const [showBillingLogsDialog, setShowBillingLogsDialog] = useState(false);
  const [showSlabsDialog, setShowSlabsDialog] = useState(false);
  const [showAddUserDialog, setShowAddUserDialog] = useState(false);
  const [addUserSearch, setAddUserSearch] = useState("");
  const [walletAmount, setWalletAmount] = useState("");
  const [walletDescription, setWalletDescription] = useState("");
  const [editingMinFee, setEditingMinFee] = useState<string>("");
  const [editingStartDate, setEditingStartDate] = useState<{ userId: string; date: string } | null>(null);
  const [showUserSlabsDialog, setShowUserSlabsDialog] = useState(false);
  
  // Enable Marketing Wizard state (now with per-store support)
  const [showEnableWizard, setShowEnableWizard] = useState(false);
  const [wizardUser, setWizardUser] = useState<{ id: string; email?: string; username?: string } | null>(null);
  const [wizardStore, setWizardStore] = useState<{ id: number; name: string; shopifyUrl?: string | null } | null>(null);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardStartDate, setWizardStartDate] = useState("");
  const [wizardMinFee, setWizardMinFee] = useState("20000");
  const [wizardCustomSlabs, setWizardCustomSlabs] = useState<Array<{ minRevenue: string; maxRevenue: string; feePercent: string }>>([]);
  const [editingUserSlabs, setEditingUserSlabs] = useState<Array<{ minRevenue: string; maxRevenue: string; feePercent: string }>>([]);
  const [editingUserMinFee, setEditingUserMinFee] = useState<string>("");
  const [showRechargeRequestsDialog, setShowRechargeRequestsDialog] = useState(false);
  const [refreshingStoreNames, setRefreshingStoreNames] = useState(false);
  
  // Revenue adjustment state
  const [editingBillingLog, setEditingBillingLog] = useState<BillingLog | null>(null);
  const [adjustedRevenue, setAdjustedRevenue] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  
  // Marketing Analytics date filter and sort
  const [analyticsDatePreset, setAnalyticsDatePreset] = useState<string>("thisMonth");
  const [analyticsSortBy, setAnalyticsSortBy] = useState<string>("revenue");
  const [analyticsSortDir, setAnalyticsSortDir] = useState<"asc" | "desc">("desc");
  
  // Background sync tracking for stale clients
  const [syncingStoreIds, setSyncingStoreIds] = useState<number[]>([]);
  const [syncTriggered, setSyncTriggered] = useState(false);
  
  // Individual store sync tracking (manual sync by admin)
  const [manualSyncingStoreIds, setManualSyncingStoreIds] = useState<Set<number>>(new Set());
  
  // Calculate date range based on preset - memoized to prevent query key thrashing
  const analyticsDateRange = useMemo((): { startDate: string; endDate: string } | undefined => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    
    switch (analyticsDatePreset) {
      case "today":
        return { startDate: today.toISOString(), endDate: endOfDay.toISOString() };
      case "yesterday": {
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayEnd = new Date(yesterday);
        yesterdayEnd.setHours(23, 59, 59, 999);
        return { startDate: yesterday.toISOString(), endDate: yesterdayEnd.toISOString() };
      }
      case "last7days": {
        const start = new Date(today);
        start.setDate(start.getDate() - 6);
        return { startDate: start.toISOString(), endDate: endOfDay.toISOString() };
      }
      case "last30days": {
        const start = new Date(today);
        start.setDate(start.getDate() - 29);
        return { startDate: start.toISOString(), endDate: endOfDay.toISOString() };
      }
      case "thisMonth": {
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        return { startDate: monthStart.toISOString(), endDate: endOfDay.toISOString() };
      }
      case "lastMonth": {
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
        return { startDate: lastMonthStart.toISOString(), endDate: lastMonthEnd.toISOString() };
      }
      default:
        return undefined;
    }
  }, [analyticsDatePreset]);

  const { data: adminCheck, isLoading: checkLoading } = useQuery({
    queryKey: ["admin-check"],
    queryFn: fetchAdminCheck,
  });

  const { data: impersonationStatus } = useQuery({
    queryKey: ["impersonation-status"],
    queryFn: fetchImpersonationStatus,
    refetchInterval: 5000,
  });

  const isAdmin = !!(adminCheck?.isAdmin && adminCheck?.email === ADMIN_EMAIL);
  const isImpersonating = !!(impersonationStatus?.impersonating && impersonationStatus?.originalAdminId);

  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: fetchAdminOverview,
    enabled: isAdmin,
  });

  const { data: users, isLoading: usersLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: fetchAdminUsers,
    enabled: isAdmin,
  });

  const { data: stats } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: fetchAdminStats,
    enabled: isAdmin,
  });

  const { data: coupons } = useQuery({
    queryKey: ["admin-coupons"],
    queryFn: fetchCoupons,
    enabled: isAdmin,
  });

  const { data: userDiscounts } = useQuery({
    queryKey: ["admin-user-discounts"],
    queryFn: fetchUserDiscounts,
    enabled: isAdmin,
  });

  const { data: pricing } = useQuery({
    queryKey: ["admin-pricing"],
    queryFn: fetchPlatformPricing,
    enabled: isAdmin,
  });

  const { data: marketingWallets, isLoading: walletsLoading } = useQuery({
    queryKey: ["admin-marketing-wallets"],
    queryFn: fetchMarketingWallets,
    enabled: isAdmin && activeSection === "marketing",
  });

  const { data: globalSlabs } = useQuery({
    queryKey: ["admin-global-slabs"],
    queryFn: fetchGlobalSlabs,
    enabled: isAdmin && activeSection === "marketing",
  });

  const { data: marketingAnalytics, isLoading: analyticsLoading, refetch: refetchAnalytics } = useQuery({
    queryKey: ["admin-marketing-analytics", analyticsDateRange?.startDate, analyticsDateRange?.endDate],
    queryFn: () => fetchMarketingAnalytics(analyticsDateRange?.startDate, analyticsDateRange?.endDate),
    enabled: isAdmin && (activeSection === "marketing" || activeSection === "marketingAnalytics"),
    refetchInterval: syncingStoreIds.length > 0 ? 5000 : false, // Poll every 5s when syncing
  });

  const { data: pendingRechargeRequests, refetch: refetchRechargeRequests } = useQuery({
    queryKey: ["admin-pending-recharge-requests"],
    queryFn: async () => {
      const res = await fetch("/api/admin/recharge-requests/pending", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch pending recharge requests");
      return res.json();
    },
    enabled: isAdmin && (activeSection === "marketing" || activeSection === "marketingAnalytics"),
  });

  // Fetch user's stores when wizard opens (for per-store billing)
  const { data: wizardUserStores, isLoading: wizardStoresLoading } = useQuery({
    queryKey: ["admin-user-stores", wizardUser?.id],
    queryFn: async () => {
      if (!wizardUser?.id) return { stores: [] };
      const res = await fetch(`/api/admin/users/${wizardUser.id}/stores`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch user stores");
      return res.json();
    },
    enabled: isAdmin && showEnableWizard && !!wizardUser?.id,
  });

  // Auto-trigger background sync for stale clients when analytics loads
  useEffect(() => {
    if (marketingAnalytics?.staleClients && marketingAnalytics.staleClients.length > 0 && !syncTriggered) {
      const staleStoreIds = marketingAnalytics.staleClients.map(c => c.storeId);
      setSyncingStoreIds(staleStoreIds);
      setSyncTriggered(true);
      
      // Trigger background sync
      fetch("/api/admin/marketing-sync-stale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ storeIds: staleStoreIds }),
      }).catch(err => console.error("Background sync error:", err));
    }
  }, [marketingAnalytics?.staleClients, syncTriggered]);

  // Poll sync status and clear when complete
  useEffect(() => {
    if (syncingStoreIds.length === 0) return;
    
    const checkStatus = async () => {
      try {
        const res = await fetch("/api/admin/marketing-sync-status", { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json();
        
        // Check if all syncs are complete
        const stillSyncing = syncingStoreIds.filter(id => {
          const status = data.statuses?.[id];
          return status && status.status === 'syncing';
        });
        
        if (stillSyncing.length === 0) {
          setSyncingStoreIds([]);
          refetchAnalytics(); // Final refresh
        }
      } catch (err) {
        console.error("Sync status check error:", err);
      }
    };
    
    const interval = setInterval(checkStatus, 3000);
    return () => clearInterval(interval);
  }, [syncingStoreIds, refetchAnalytics]);
  
  // Sort analytics clients
  const sortedClients = useMemo(() => {
    if (!marketingAnalytics?.clients) return [];
    const clients = [...marketingAnalytics.clients];
    clients.sort((a, b) => {
      let aVal: number, bVal: number;
      switch (analyticsSortBy) {
        case "revenue": aVal = a.revenue; bVal = b.revenue; break;
        case "adSpend": aVal = a.adSpend; bVal = b.adSpend; break;
        case "roas": aVal = a.roas; bVal = b.roas; break;
        case "fees": aVal = a.fees; bVal = b.fees; break;
        case "balance": aVal = a.balance; bVal = b.balance; break;
        default: aVal = a.revenue; bVal = b.revenue;
      }
      return analyticsSortDir === "desc" ? bVal - aVal : aVal - bVal;
    });
    return clients;
  }, [marketingAnalytics?.clients, analyticsSortBy, analyticsSortDir]);

  const { data: walletTransactions } = useQuery({
    queryKey: ["admin-wallet-transactions", selectedWalletUser?.userId],
    queryFn: () => fetchWalletTransactions(selectedWalletUser!.userId),
    enabled: !!selectedWalletUser && showTransactionsDialog,
  });

  const { data: billingLogs } = useQuery({
    queryKey: ["admin-billing-logs", selectedWalletUser?.userId],
    queryFn: () => fetchBillingLogs(selectedWalletUser!.userId),
    enabled: !!selectedWalletUser && showBillingLogsDialog,
  });

  const { data: feePreview } = useQuery({
    queryKey: ["admin-fee-preview", selectedWalletUser?.userId],
    queryFn: () => fetchFeePreview(selectedWalletUser!.userId),
    enabled: !!selectedWalletUser,
  });

  const { data: userSlabOverride } = useQuery({
    queryKey: ["admin-user-slab-override", selectedWalletUser?.userId],
    queryFn: () => fetchUserSlabOverride(selectedWalletUser!.userId),
    enabled: !!selectedWalletUser && showUserSlabsDialog,
  });

  const updateUserSlabsMutation = useMutation({
    mutationFn: ({ userId, customSlabs, customMinimumFee }: { 
      userId: string; 
      customSlabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }> | null; 
      customMinimumFee: string | null;
    }) => updateUserSlabOverride(userId, customSlabs, customMinimumFee),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      queryClient.invalidateQueries({ queryKey: ["admin-user-slab-override", variables.userId] });
      toast.success("User fee slabs updated");
      setShowUserSlabsDialog(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Hydrate user slab form when data loads
  useEffect(() => {
    if (showUserSlabsDialog && userSlabOverride) {
      if (userSlabOverride.customSlabs && userSlabOverride.customSlabs.length > 0) {
        setEditingUserSlabs(userSlabOverride.customSlabs.map(s => ({
          minRevenue: String(s.minRevenue),
          maxRevenue: s.maxRevenue ? String(s.maxRevenue) : "",
          feePercent: String(s.feePercent)
        })));
      }
      if (userSlabOverride.customMinimumFee) {
        setEditingUserMinFee(userSlabOverride.customMinimumFee);
      }
    }
  }, [showUserSlabsDialog, userSlabOverride]);

  const enableServiceMutation = useMutation({
    mutationFn: enableMarketingService,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Marketing service enabled");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const disableServiceMutation = useMutation({
    mutationFn: disableMarketingService,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Marketing service disabled");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const adjustRevenueMutation = useMutation({
    mutationFn: async ({ logId, newRevenue, reason }: { logId: number; newRevenue: number; reason: string }) => {
      const res = await fetch(`/api/admin/marketing/billing-log/${logId}/adjust-revenue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ newRevenue, reason }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to adjust revenue");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["admin-billing-logs", selectedWalletUser?.userId] });
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      const adjustment = data.walletAdjustment;
      toast.success(
        `Revenue adjusted. Fee changed: ₹${parseFloat(data.oldFee).toLocaleString()} → ₹${parseFloat(data.newFee).toLocaleString()}. ` +
        `Wallet ${adjustment.type === 'credit' ? 'credited' : 'debited'}: ₹${parseFloat(adjustment.amount).toLocaleString()}`
      );
      setEditingBillingLog(null);
      setAdjustedRevenue("");
      setAdjustmentReason("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeStoreMutation = useMutation({
    mutationFn: removeStoreFromMarketing,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Store removed from marketing services");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rechargeMutation = useMutation({
    mutationFn: ({ userId, amount, description }: { userId: string; amount: number; description: string }) =>
      rechargeWallet(userId, amount, description),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Wallet recharged");
      setShowRechargeDialog(false);
      setWalletAmount("");
      setWalletDescription("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deductMutation = useMutation({
    mutationFn: ({ userId, amount, description }: { userId: string; amount: number; description: string }) =>
      deductWallet(userId, amount, description),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Amount deducted");
      setShowDeductDialog(false);
      setWalletAmount("");
      setWalletDescription("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMinFeeMutation = useMutation({
    mutationFn: ({ userId, minimumFee }: { userId: string; minimumFee: number }) =>
      updateMinimumFee(userId, minimumFee),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Minimum fee updated");
      setEditingMinFee("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateStartDateMutation = useMutation({
    mutationFn: ({ userId, walletStartDate }: { userId: string; walletStartDate: string | null }) =>
      updateWalletStartDate(userId, walletStartDate),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Wallet start date updated");
      setEditingStartDate(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const runBillingMutation = useMutation({
    mutationFn: runDailyBilling,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Billing run completed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const runAllBillingMutation = useMutation({
    mutationFn: runAllBilling,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success("Billing run completed for all users");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const syncAllClientsMutation = useMutation({
    mutationFn: syncAllMarketingClients,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-analytics"] });
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      toast.success(`Sync completed: ${data.successful}/${data.processed} clients synced`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const registerAllWebhooksMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/register-all-webhooks", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to register webhooks");
      return res.json();
    },
    onSuccess: (data) => {
      const successCount = data.results.filter((r: any) => r.success).length;
      toast.success(`Webhooks registered for ${successCount}/${data.results.length} stores`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const monthEndWithSyncMutation = useMutation({
    mutationFn: runMonthEndWithSync,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-analytics"] });
      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
      const adjustment = data.billingResults.totalAdjustment;
      const adjustmentStr = adjustment > 0 ? `+₹${adjustment.toFixed(0)}` : adjustment < 0 ? `-₹${Math.abs(adjustment).toFixed(0)}` : "₹0";
      toast.success(`Month-end complete! Synced: ${data.syncResults.successful}/${data.syncResults.processed}, Reconciled: ${data.billingResults.successful}/${data.billingResults.processed}, Adjustment: ${adjustmentStr}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const syncSingleStoreMutation = useMutation({
    mutationFn: async (storeId: number) => {
      const res = await fetch("/api/admin/marketing-sync-store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to start sync");
      return res.json();
    },
    onMutate: (storeId) => {
      setManualSyncingStoreIds(prev => new Set(Array.from(prev).concat(storeId)));
    },
    onSuccess: (_, storeId) => {
      toast.success("Sync started in background");
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["admin-marketing-analytics"] });
        setManualSyncingStoreIds(prev => {
          const next = new Set(prev);
          next.delete(storeId);
          return next;
        });
      }, 10000);
    },
    onError: (e: Error, storeId) => {
      toast.error(e.message);
      setManualSyncingStoreIds(prev => {
        const next = new Set(prev);
        next.delete(storeId);
        return next;
      });
    },
  });

  const updatePlanMutation = useMutation({
    mutationFn: ({ userId, plan }: { userId: string; plan: string }) => updateUserPlan(userId, plan),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("User plan updated");
      setSelectedUser(null);
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) => updateUserRole(userId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("User role updated");
      setSelectedUser(null);
    },
  });

  const updateTokenPermissionMutation = useMutation({
    mutationFn: ({ userId, canUseTokenConnection }: { userId: string; canUseTokenConnection: boolean }) => 
      updateTokenPermission(userId, canUseTokenConnection),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Token permission updated");
    },
  });

  const updateBonusDaysMutation = useMutation({
    mutationFn: ({ userId, bonusDays }: { userId: string; bonusDays: number }) => 
      updateBonusDays(userId, bonusDays),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Bonus days updated");
    },
  });

  const impersonateMutation = useMutation({
    mutationFn: impersonateUser,
    onSuccess: () => {
      toast.success("Now viewing as user");
      queryClient.invalidateQueries({ queryKey: ["impersonation-status"] });
      setLocation("/dashboard");
    },
  });

  const viewAsUserMutation = useMutation({
    mutationFn: impersonateUser,
    onSuccess: () => {
      toast.success("Opened user view in new tab");
      queryClient.invalidateQueries({ queryKey: ["impersonation-status"] });
      window.open("/dashboard", "_blank");
    },
  });

  const [userToDelete, setUserToDelete] = useState<AdminUser | null>(null);
  
  const deleteUserMutation = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      toast.success("User deleted successfully");
      setUserToDelete(null);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to delete user");
    },
  });

  const stopImpersonationMutation = useMutation({
    mutationFn: stopImpersonation,
    onSuccess: () => {
      toast.success("Returned to admin");
      // Immediately update the cache to remove the banner
      queryClient.setQueryData(["impersonation-status"], { impersonating: false });
      queryClient.invalidateQueries({ queryKey: ["admin-check"] });
      queryClient.refetchQueries({ queryKey: ["impersonation-status"] });
      // Reload after a short delay to ensure all data is refreshed
      setTimeout(() => window.location.reload(), 500);
    },
  });

  const createCouponMutation = useMutation({
    mutationFn: createCoupon,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
      toast.success("Coupon created");
      setShowCouponDialog(false);
      setNewCoupon({ code: "", discountPercent: 20, validForPlan: "pro" });
    },
  });

  const deleteCouponMutation = useMutation({
    mutationFn: deleteCoupon,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
      toast.success("Coupon deleted");
    },
  });

  const createDiscountMutation = useMutation({
    mutationFn: createUserDiscount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-user-discounts"] });
      toast.success("Discount applied");
      setShowDiscountDialog(false);
      setNewDiscount({ discountPercent: 20, reason: "" });
    },
  });

  const deleteDiscountMutation = useMutation({
    mutationFn: deleteUserDiscount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-user-discounts"] });
      toast.success("Discount removed");
    },
  });

  const updatePricingMutation = useMutation({
    mutationFn: updatePlatformPricing,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-pricing"] });
      toast.success("Pricing updated");
    },
  });

  const filteredUsers = useMemo(() => {
    if (!users) return [];
    return users.filter(user => {
      const matchesSearch = !searchQuery || 
        user.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        user.username?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesPlan = planFilter === "all" || user.plan === planFilter;
      return matchesSearch && matchesPlan;
    });
  }, [users, searchQuery, planFilter]);

  if (checkLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (!isAdmin) {
    // Show different message when impersonating
    if (isImpersonating) {
      return (
        <div className="flex flex-col items-center justify-center h-screen gap-4">
          <User className="h-16 w-16 text-blue-500" />
          <h1 className="text-2xl font-bold">Viewing as User</h1>
          <p className="text-muted-foreground text-center max-w-md">
            You are currently viewing the app as another user.
            <br />
            Return to admin to access the admin panel.
          </p>
          <Button 
            onClick={() => stopImpersonationMutation.mutate()}
            disabled={stopImpersonationMutation.isPending}
            className="mt-4 bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Return to Admin
          </Button>
        </div>
      );
    }
    
    return (
      <div className="flex flex-col items-center justify-center h-screen gap-4">
        <AlertTriangle className="h-16 w-16 text-amber-500" />
        <h1 className="text-2xl font-bold">Access Denied</h1>
        <p className="text-muted-foreground text-center max-w-md">
          This page is restricted to administrators only.
          <br />
          Only {ADMIN_EMAIL} can access the admin panel.
        </p>
        <Button onClick={() => setLocation("/dashboard")} className="mt-4">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Dashboard
        </Button>
      </div>
    );
  }

  return (
    <AdminLayout activeSection={activeSection} onSectionChange={setActiveSection}>
      {impersonationStatus?.impersonating && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-amber-500 text-white p-2 flex items-center justify-center gap-4">
          <Eye className="h-4 w-4" />
          <span className="text-sm font-medium">You are viewing as another user</span>
          <Button 
            size="sm" 
            variant="secondary" 
            onClick={() => stopImpersonationMutation.mutate()}
            disabled={stopImpersonationMutation.isPending}
          >
            Return to Admin
          </Button>
        </div>
      )}

      <div className={`p-6 ${impersonationStatus?.impersonating ? 'pt-16' : ''}`}>
        {/* Dashboard Section */}
        {activeSection === "dashboard" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Dashboard Overview</h2>
              <p className="text-sm text-muted-foreground">Platform metrics and recent activity</p>
            </div>
            
            {overview && (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
                <StatCard title="Total Users" value={overview.totalUsers} icon={Users} color="bg-blue-500" />
                <StatCard title="Free" value={overview.freeUsers} icon={Users} color="bg-gray-500" />
                <StatCard title="Starter" value={overview.starterUsers} subtitle="$19/mo" icon={Sparkles} color="bg-blue-500" />
                <StatCard title="Pro" value={overview.proUsers} subtitle="$35/mo" icon={Crown} color="bg-purple-500" />
                <StatCard title="Trials" value={overview.activeTrials} icon={Calendar} color="bg-amber-500" />
                <StatCard title="MRR" value={formatCurrency(overview.mrr)} icon={DollarSign} color="bg-emerald-500" />
                <StatCard title="Orders" value={overview.totalOrders.toLocaleString()} icon={ShoppingCart} color="bg-indigo-500" />
              </div>
            )}

            {/* Charts in Dashboard */}
            <div className="grid md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-emerald-500" />
                    Monthly Revenue
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={stats?.monthlyRevenue || []}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip 
                          formatter={(value: number) => [`$${value}`, "Revenue"]}
                          contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                        />
                        <Line type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-500" />
                    Daily Signups (30 days)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats?.dailySignups || []}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                        <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Users Section */}
        {activeSection === "users" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">User Management</h2>
              <p className="text-sm text-muted-foreground">View and manage platform users</p>
            </div>
            
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row gap-3 justify-between">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search users..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                      data-testid="input-search-users"
                    />
                  </div>
                  <Select value={planFilter} onValueChange={setPlanFilter}>
                    <SelectTrigger className="w-32" data-testid="filter-plan">
                      <SelectValue placeholder="Filter" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Plans</SelectItem>
                      <SelectItem value="free">Free</SelectItem>
                      <SelectItem value="starter">Starter</SelectItem>
                      <SelectItem value="pro">Pro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[500px]">
                  <div className="space-y-2">
                    {filteredUsers.map((user) => (
                      <div
                        key={user.id}
                        className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                        data-testid={`user-row-${user.id}`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-medium text-sm">
                            {(user.email || user.username || "?")[0].toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-sm truncate">
                              {user.email || user.username || "No email"}
                            </p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span>{user.totalOrders} orders</span>
                              <span>•</span>
                              <span>{format(new Date(user.createdAt), "MMM d, yyyy")}</span>
                              {user.hasShopifyConnected && (
                                <>
                                  <span>•</span>
                                  <Store className="h-3 w-3 text-emerald-500" />
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <PlanBadge plan={user.plan} isOnTrial={user.isOnTrial} />
                          {user.role === 'admin' && (
                            <Badge variant="outline" className="bg-red-500/10 text-red-500 border-red-500/20 text-[10px]">
                              <Shield className="h-2.5 w-2.5 mr-0.5" />
                              Admin
                            </Badge>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => viewAsUserMutation.mutate(user.id)}
                            disabled={viewAsUserMutation.isPending}
                            className="text-xs"
                            data-testid={`btn-view-as-user-${user.id}`}
                          >
                            <ExternalLink className="h-3.5 w-3.5 mr-1" />
                            View as User
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedUser(user);
                              setEditingPlan(user.plan);
                              setEditingRole(user.role);
                              setEditingBonusDays(user.bonusDays || 0);
                            }}
                            data-testid={`btn-edit-${user.id}`}
                          >
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setDiscountUserId(user.id);
                              setShowDiscountDialog(true);
                            }}
                            data-testid={`btn-discount-${user.id}`}
                          >
                            <Ticket className="h-3.5 w-3.5" />
                          </Button>
                          {user.role !== 'admin' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setUserToDelete(user)}
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              data-testid={`btn-delete-${user.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Analytics Section */}
        {activeSection === "analytics" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Analytics</h2>
              <p className="text-sm text-muted-foreground">Platform statistics and charts</p>
            </div>
            
            <div className="grid md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-emerald-500" />
                    Monthly Revenue
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={stats?.monthlyRevenue || []}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip 
                          formatter={(value: number) => [`$${value}`, "Revenue"]}
                          contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                        />
                        <Line type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-500" />
                    Daily Signups (30 days)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats?.dailySignups || []}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                        <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card className="md:col-span-2">
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4 text-indigo-500" />
                    Daily Orders (30 days)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-[250px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats?.dailyOrders || []}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }} />
                        <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Plans & Billing Section */}
        {activeSection === "plans" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Plans & Billing</h2>
              <p className="text-sm text-muted-foreground">Manage coupons, discounts, and pricing configuration</p>
            </div>
            
            <div className="grid lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-sm">Discount Coupons</CardTitle>
                  <Button size="sm" onClick={() => setShowCouponDialog(true)} data-testid="btn-create-coupon">
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Create
                  </Button>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[400px]">
                    <div className="space-y-2">
                      {coupons?.map((coupon) => (
                        <div key={coupon.id} className="flex items-center justify-between p-3 rounded-lg border">
                          <div>
                            <code className="font-mono font-bold text-sm">{coupon.code}</code>
                            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                              <span>{coupon.discountPercent}% off</span>
                              <span>•</span>
                              <span>{coupon.usedCount}/{coupon.maxUses || "∞"} used</span>
                              <Badge variant={coupon.isActive ? "default" : "secondary"} className="text-[10px]">
                                {coupon.isActive ? "Active" : "Inactive"}
                              </Badge>
                            </div>
                          </div>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => deleteCouponMutation.mutate(coupon.id)}
                            data-testid={`btn-delete-coupon-${coupon.id}`}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </div>
                      ))}
                      {(!coupons || coupons.length === 0) && (
                        <p className="text-center text-muted-foreground py-8">No coupons created yet</p>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">User-Specific Discounts</CardTitle>
                  <CardDescription className="text-xs">Special pricing for individual users</CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[400px]">
                    <div className="space-y-2">
                      {userDiscounts?.map((discount) => (
                        <div key={discount.id} className="flex items-center justify-between p-3 rounded-lg border">
                          <div>
                            <p className="font-medium text-sm">{discount.userId.slice(0, 8)}...</p>
                            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                              <span>{discount.discountPercent}% off</span>
                              {discount.reason && (
                                <>
                                  <span>•</span>
                                  <span>{discount.reason}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => deleteDiscountMutation.mutate(discount.id)}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </div>
                      ))}
                      {(!userDiscounts || userDiscounts.length === 0) && (
                        <p className="text-center text-muted-foreground py-8">No user discounts applied</p>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>

            {/* Pricing Configuration */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Settings className="h-4 w-4" />
                  Platform Pricing Configuration
                </CardTitle>
                <CardDescription className="text-xs">Configure how you charge for the platform</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <Label className="text-sm font-medium">Pricing Model</Label>
                    <Select 
                      value={pricing?.pricingModel || "fixed"} 
                      onValueChange={(v) => updatePricingMutation.mutate({ pricingModel: v })}
                    >
                      <SelectTrigger className="w-48" data-testid="select-pricing-model">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="fixed">Fixed Monthly</SelectItem>
                        <SelectItem value="usage">Usage Based</SelectItem>
                        <SelectItem value="tiered">Order Tiers</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {pricing?.pricingModel === "fixed" && (
                    <div className="grid md:grid-cols-2 gap-4 p-4 border rounded-lg">
                      <div className="space-y-2">
                        <Label className="text-xs">Starter Plan ($/month)</Label>
                        <Input 
                          type="number" 
                          value={pricing?.starterMonthlyPrice || "19"}
                          onChange={(e) => updatePricingMutation.mutate({ starterMonthlyPrice: e.target.value })}
                          data-testid="input-starter-price"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Pro Plan ($/month)</Label>
                        <Input 
                          type="number" 
                          value={pricing?.proMonthlyPrice || "35"}
                          onChange={(e) => updatePricingMutation.mutate({ proMonthlyPrice: e.target.value })}
                          data-testid="input-pro-price"
                        />
                      </div>
                    </div>
                  )}

                  {pricing?.pricingModel === "usage" && (
                    <div className="grid md:grid-cols-2 gap-4 p-4 border rounded-lg">
                      <div className="space-y-2">
                        <Label className="text-xs">Base Price ($/month)</Label>
                        <Input 
                          type="number" 
                          value={pricing?.basePrice || "0"}
                          onChange={(e) => updatePricingMutation.mutate({ basePrice: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-xs">Price Per Order ($)</Label>
                        <Input 
                          type="number" 
                          step="0.01"
                          value={pricing?.pricePerOrder || "0"}
                          onChange={(e) => updatePricingMutation.mutate({ pricePerOrder: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {pricing?.pricingModel === "tiered" && (
                    <div className="space-y-4 p-4 border rounded-lg">
                      <div className="grid grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 1 Limit (orders)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier1Limit || 500}
                            onChange={(e) => updatePricingMutation.mutate({ tier1Limit: parseInt(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 1 Price ($)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier1Price || "19"}
                            onChange={(e) => updatePricingMutation.mutate({ tier1Price: e.target.value })}
                          />
                        </div>
                        <div />
                      </div>
                      <div className="grid grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 2 Limit (orders)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier2Limit || 2000}
                            onChange={(e) => updatePricingMutation.mutate({ tier2Limit: parseInt(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 2 Price ($)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier2Price || "35"}
                            onChange={(e) => updatePricingMutation.mutate({ tier2Price: e.target.value })}
                          />
                        </div>
                        <div />
                      </div>
                      <div className="grid grid-cols-3 gap-4">
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 3 Limit (orders)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier3Limit || 5000}
                            onChange={(e) => updatePricingMutation.mutate({ tier3Limit: parseInt(e.target.value) })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-xs">Tier 3 Price ($)</Label>
                          <Input 
                            type="number" 
                            value={pricing?.tier3Price || "49"}
                            onChange={(e) => updatePricingMutation.mutate({ tier3Price: e.target.value })}
                          />
                        </div>
                        <div className="flex items-end gap-2 pb-2">
                          <Switch 
                            checked={pricing?.autoUpgrade || false}
                            onCheckedChange={(v) => updatePricingMutation.mutate({ autoUpgrade: v })}
                          />
                          <Label className="text-xs">Auto-upgrade</Label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Marketing Section */}
        {activeSection === "marketing" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Marketing Services</h2>
              <p className="text-sm text-muted-foreground">Manage user wallets, fee slabs, and billing</p>
            </div>

            {/* Analytics KPIs */}
            {analyticsLoading ? (
              <div className="flex justify-center py-4">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : marketingAnalytics && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card className="bg-gradient-to-br from-emerald-500/10 to-teal-500/10 border-emerald-500/20">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 mb-1">
                      <Users className="h-4 w-4" />
                      <span className="text-xs font-medium">Active Clients</span>
                    </div>
                    <p className="text-2xl font-bold"><AnimatedNumber value={marketingAnalytics.summary.activeClients} /></p>
                    <p className="text-xs text-muted-foreground">of <AnimatedNumber value={marketingAnalytics.summary.totalClients} /> total</p>
                  </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-blue-500/10 to-indigo-500/10 border-blue-500/20">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 mb-1">
                      <IndianRupee className="h-4 w-4" />
                      <span className="text-xs font-medium">MTD Revenue</span>
                    </div>
                    <p className="text-2xl font-bold">₹<AnimatedNumber value={marketingAnalytics.summary.totalRevenue / 100000} decimals={1} />L</p>
                    <p className="text-xs text-muted-foreground">Across all clients</p>
                  </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-purple-500/10 to-pink-500/10 border-purple-500/20">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 mb-1">
                      <TrendingUp className="h-4 w-4" />
                      <span className="text-xs font-medium">Expected Fees</span>
                    </div>
                    <p className="text-2xl font-bold">₹<AnimatedNumber value={marketingAnalytics.summary.totalFees / 1000} decimals={0} />K</p>
                    <p className="text-xs text-muted-foreground">ROAS: <AnimatedNumber value={marketingAnalytics.summary.avgRoas} decimals={1} />x</p>
                  </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-amber-500/10 to-orange-500/10 border-amber-500/20">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 mb-1">
                      <Wallet className="h-4 w-4" />
                      <span className="text-xs font-medium">Total Balance</span>
                    </div>
                    <p className="text-2xl font-bold">₹<AnimatedNumber value={marketingAnalytics.summary.totalWalletBalance / 1000} decimals={0} />K</p>
                    <p className="text-xs text-muted-foreground"><AnimatedNumber value={marketingAnalytics.summary.pausedClients} /> paused</p>
                  </CardContent>
                </Card>
              </div>
            )}
            
            {/* Global Actions */}
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-emerald-500" />
                  Marketing Services Billing
                </h3>
                <p className="text-sm text-muted-foreground">
                  Manage user wallets, fee slabs, and billing
                </p>
              </div>
                <div className="flex gap-2">
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => setShowAddUserDialog(true)}
                    data-testid="btn-add-marketing-user"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add User
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => setShowSlabsDialog(true)}
                    data-testid="btn-manage-slabs"
                  >
                    <Percent className="h-4 w-4 mr-1" />
                    Fee Slabs
                  </Button>
                  <Button 
                    size="sm"
                    onClick={() => runAllBillingMutation.mutate()}
                    disabled={runAllBillingMutation.isPending}
                    data-testid="btn-run-all-billing"
                  >
                    {runAllBillingMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4 mr-1" />
                    )}
                    Run All Billing
                  </Button>
                  <Button 
                    variant="outline"
                    size="sm"
                    onClick={() => syncAllClientsMutation.mutate()}
                    disabled={syncAllClientsMutation.isPending}
                    data-testid="btn-sync-all-clients"
                  >
                    {syncAllClientsMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4 mr-1" />
                    )}
                    Sync All
                  </Button>
                  <Button 
                    variant="outline"
                    size="sm"
                    onClick={() => registerAllWebhooksMutation.mutate()}
                    disabled={registerAllWebhooksMutation.isPending}
                    data-testid="btn-register-webhooks"
                  >
                    {registerAllWebhooksMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <Zap className="h-4 w-4 mr-1" />
                    )}
                    Register Webhooks
                  </Button>
                  <Button 
                    variant="default"
                    size="sm"
                    onClick={() => monthEndWithSyncMutation.mutate()}
                    disabled={monthEndWithSyncMutation.isPending}
                    className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700"
                    data-testid="btn-month-end-sync"
                  >
                    {monthEndWithSyncMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <Calendar className="h-4 w-4 mr-1" />
                    )}
                    Month-End
                  </Button>
                </div>
              </div>

              {/* Wallets List */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">User Wallets</CardTitle>
                  <CardDescription className="text-xs">
                    All marketing service wallets and their status
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {walletsLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <ScrollArea className="h-[500px]">
                      <div className="space-y-2">
                        {marketingWallets?.map((wallet) => (
                          <div
                            key={wallet.id}
                            className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                            data-testid={`wallet-row-${wallet.userId}`}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="h-9 w-9 rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center text-white font-medium text-sm">
                                {(wallet.email || wallet.username || "?")[0].toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate">
                                  {wallet.email || wallet.username || wallet.userId.slice(0, 8) + "..."}
                                </p>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <span>Balance: ₹{parseFloat(wallet.balance).toLocaleString()}</span>
                                  <span>•</span>
                                  <span>Min Fee: ₹{parseFloat(wallet.minimumFee).toLocaleString()}</span>
                                  <span>•</span>
                                  {editingStartDate?.userId === wallet.userId ? (
                                    <span className="flex items-center gap-1">
                                      <Input
                                        type="date"
                                        value={editingStartDate.date}
                                        onChange={(e) => setEditingStartDate({ userId: wallet.userId, date: e.target.value })}
                                        className="h-5 w-28 text-xs px-1"
                                        data-testid={`input-start-date-${wallet.userId}`}
                                      />
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-5 w-5 p-0"
                                        onClick={() => {
                                          updateStartDateMutation.mutate({
                                            userId: wallet.userId,
                                            walletStartDate: editingStartDate.date && editingStartDate.date.trim() !== '' ? editingStartDate.date : null
                                          });
                                        }}
                                        data-testid={`btn-save-start-date-${wallet.userId}`}
                                      >
                                        <CheckCircle className="h-3 w-3 text-emerald-500" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-5 w-5 p-0"
                                        onClick={() => setEditingStartDate(null)}
                                      >
                                        <X className="h-3 w-3 text-red-500" />
                                      </Button>
                                    </span>
                                  ) : (
                                    <span 
                                      className="flex items-center gap-1 cursor-pointer hover:text-foreground"
                                      onClick={() => setEditingStartDate({ 
                                        userId: wallet.userId, 
                                        date: wallet.walletStartDate ? format(new Date(wallet.walletStartDate), 'yyyy-MM-dd') : ''
                                      })}
                                      data-testid={`text-start-date-${wallet.userId}`}
                                    >
                                      <Calendar className="h-3 w-3" />
                                      Start: {wallet.walletStartDate ? format(new Date(wallet.walletStartDate), 'dd MMM yyyy') : 'Not set'}
                                      <Edit className="h-2.5 w-2.5" />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {wallet.status === "paused" ? (
                                <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20 text-[10px]">
                                  <Pause className="h-2.5 w-2.5 mr-0.5" />
                                  Paused
                                </Badge>
                              ) : wallet.isEnabled ? (
                                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20 text-[10px]">
                                  <CheckCircle className="h-2.5 w-2.5 mr-0.5" />
                                  Active
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="bg-gray-500/10 text-gray-500 border-gray-500/20 text-[10px]">
                                  <XCircle className="h-2.5 w-2.5 mr-0.5" />
                                  Disabled
                                </Badge>
                              )}
                              <Switch
                                checked={wallet.isEnabled}
                                onCheckedChange={(enabled) => {
                                  if (enabled) {
                                    enableServiceMutation.mutate(wallet.userId);
                                  } else {
                                    disableServiceMutation.mutate(wallet.userId);
                                  }
                                }}
                                data-testid={`switch-wallet-${wallet.userId}`}
                              />
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedWalletUser(wallet);
                                  setShowTransactionsDialog(true);
                                }}
                                data-testid={`btn-transactions-${wallet.userId}`}
                                title="Transactions"
                              >
                                <History className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedWalletUser(wallet);
                                  setShowBillingLogsDialog(true);
                                }}
                                data-testid={`btn-billing-logs-${wallet.userId}`}
                                title="Billing Logs"
                              >
                                <FileText className="h-3.5 w-3.5 text-blue-500" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedWalletUser(wallet);
                                  setShowRechargeDialog(true);
                                }}
                                data-testid={`btn-recharge-${wallet.userId}`}
                              >
                                <CreditCard className="h-3.5 w-3.5 text-emerald-500" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedWalletUser(wallet);
                                  setShowDeductDialog(true);
                                }}
                                data-testid={`btn-deduct-${wallet.userId}`}
                              >
                                <CreditCard className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedWalletUser(wallet);
                                  // Initialize editing state from existing override or empty
                                  setEditingUserSlabs([]);
                                  setEditingUserMinFee("");
                                  setShowUserSlabsDialog(true);
                                }}
                                data-testid={`btn-user-slabs-${wallet.userId}`}
                                title="Custom Fee Slabs"
                              >
                                <Percent className="h-3.5 w-3.5 text-purple-500" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => runBillingMutation.mutate(wallet.userId)}
                                disabled={runBillingMutation.isPending}
                                data-testid={`btn-run-billing-${wallet.userId}`}
                              >
                                <Play className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                        {(!marketingWallets || marketingWallets.length === 0) && (
                          <p className="text-center text-muted-foreground py-8">
                            No marketing wallets created yet
                          </p>
                        )}
                      </div>
                    </ScrollArea>
                  )}
                </CardContent>
              </Card>

              {/* Global Slabs Display */}
              {globalSlabs && globalSlabs.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Percent className="h-4 w-4 text-blue-500" />
                      Current Fee Slabs
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-3 gap-4">
                      {globalSlabs.map((slab, idx) => (
                        <div key={slab.id} className="p-3 border rounded-lg">
                          <p className="text-xs text-muted-foreground">Tier {idx + 1}</p>
                          <p className="font-semibold text-lg">{slab.feePercent}%</p>
                          <p className="text-xs text-muted-foreground">
                            ₹{(parseFloat(slab.minRevenue) / 100000).toFixed(1)}L - {slab.maxRevenue ? `₹${(parseFloat(slab.maxRevenue) / 100000).toFixed(1)}L` : "∞"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
          </div>
        )}

        {/* Marketing Analytics Section */}
        {activeSection === "marketingAnalytics" && (
          <div className="p-6">
            <div className="space-y-6">
              {/* Header with Add User button and Date Filter */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold flex items-center gap-2">
                    Marketing Analytics
                    {syncingStoreIds.length > 0 && (
                      <span className="text-sm font-normal text-muted-foreground flex items-center gap-1 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded-full">
                        <Loader2 className="h-3 w-3 animate-spin text-blue-500" />
                        <span className="text-blue-600 dark:text-blue-400">Refreshing {syncingStoreIds.length} stores in background</span>
                      </span>
                    )}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Combined metrics for all marketing-enabled clients
                    {syncingStoreIds.length > 0 && " • Data shown is current"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Select value={analyticsDatePreset} onValueChange={setAnalyticsDatePreset}>
                    <SelectTrigger className="w-[160px]" data-testid="select-analytics-date">
                      <Calendar className="h-4 w-4 mr-2" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="today">Today</SelectItem>
                      <SelectItem value="yesterday">Yesterday</SelectItem>
                      <SelectItem value="last7days">Last 7 Days</SelectItem>
                      <SelectItem value="last30days">Last 30 Days</SelectItem>
                      <SelectItem value="thisMonth">This Month</SelectItem>
                      <SelectItem value="lastMonth">Last Month</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => refetchAnalytics()}
                    data-testid="btn-refresh-analytics"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowRechargeRequestsDialog(true)}
                    className="relative"
                    data-testid="btn-recharge-requests"
                  >
                    <Wallet className="h-4 w-4 mr-2" />
                    Recharge Requests
                    {pendingRechargeRequests?.requests?.length > 0 && (
                      <span className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center bg-red-500 text-white text-xs rounded-full">
                        {pendingRechargeRequests.requests.length}
                      </span>
                    )}
                  </Button>
                  <Button 
                    onClick={() => setShowAddUserDialog(true)}
                    data-testid="btn-add-user-marketing"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add User
                  </Button>
                </div>
              </div>
              
              {analyticsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : marketingAnalytics && (
                <>
                  {/* Compact Metric Cards - Single Row */}
                  <div className="grid grid-cols-6 gap-3">
                    <Card className="shadow-sm">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground">Active Clients</p>
                        <p className="text-xl font-semibold text-green-600"><AnimatedNumber value={marketingAnalytics.summary.activeClients} /></p>
                        <p className="text-[10px] text-muted-foreground">of {marketingAnalytics.summary.totalClients} total</p>
                      </CardContent>
                    </Card>
                    <Card className="shadow-sm">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground">Net Revenue</p>
                        <p className="text-xl font-semibold text-blue-600">
                          ₹<AnimatedNumber 
                            value={marketingAnalytics.summary.totalRevenue >= 100000 
                              ? marketingAnalytics.summary.totalRevenue / 100000 
                              : marketingAnalytics.summary.totalRevenue / 1000} 
                            decimals={1} 
                          />{marketingAnalytics.summary.totalRevenue >= 100000 ? 'L' : 'K'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">Delivered - Refunds</p>
                      </CardContent>
                    </Card>
                    <Card className="shadow-sm">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground">Ad Spend</p>
                        <p className="text-xl font-semibold text-red-600">
                          ₹<AnimatedNumber 
                            value={marketingAnalytics.summary.totalAdSpend >= 100000 
                              ? marketingAnalytics.summary.totalAdSpend / 100000 
                              : marketingAnalytics.summary.totalAdSpend / 1000} 
                            decimals={1} 
                          />{marketingAnalytics.summary.totalAdSpend >= 100000 ? 'L' : 'K'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">Meta spend</p>
                      </CardContent>
                    </Card>
                    <Card className="shadow-sm">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground">Avg ROAS</p>
                        <p className="text-xl font-semibold text-indigo-600"><AnimatedNumber value={marketingAnalytics.summary.avgRoas} decimals={2} />x</p>
                        <p className="text-[10px] text-muted-foreground">Revenue ÷ Spend</p>
                      </CardContent>
                    </Card>
                    <Card className="shadow-sm">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground">Agency Fees</p>
                        <p className="text-xl font-semibold text-purple-600">
                          ₹<AnimatedNumber 
                            value={marketingAnalytics.summary.totalFees >= 100000 
                              ? marketingAnalytics.summary.totalFees / 100000 
                              : marketingAnalytics.summary.totalFees / 1000} 
                            decimals={1} 
                          />{marketingAnalytics.summary.totalFees >= 100000 ? 'L' : 'K'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">This period</p>
                      </CardContent>
                    </Card>
                    <Card className="shadow-sm border-dashed">
                      <CardContent className="p-3">
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <TrendingUp className="h-3 w-3" />
                          Predicted
                        </p>
                        <p className="text-xl font-semibold text-emerald-600">
                          ₹<AnimatedNumber 
                            value={marketingAnalytics.summary.predictedMonthlyFees >= 100000 
                              ? marketingAnalytics.summary.predictedMonthlyFees / 100000 
                              : marketingAnalytics.summary.predictedMonthlyFees / 1000} 
                            decimals={1} 
                          />{marketingAnalytics.summary.predictedMonthlyFees >= 100000 ? 'L' : 'K'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">Day {marketingAnalytics.summary.dayOfMonth}/{marketingAnalytics.summary.daysInMonth}</p>
                      </CardContent>
                    </Card>
                  </div>
                  
                  {/* Clients Table */}
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle>Client Stores</CardTitle>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">Sort by:</span>
                          <Select value={analyticsSortBy} onValueChange={setAnalyticsSortBy}>
                            <SelectTrigger className="w-[130px]" data-testid="select-sort-by">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="revenue">Revenue</SelectItem>
                              <SelectItem value="adSpend">Ad Spend</SelectItem>
                              <SelectItem value="roas">ROAS</SelectItem>
                              <SelectItem value="fees">Fees</SelectItem>
                              <SelectItem value="balance">Balance</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setAnalyticsSortDir(d => d === "desc" ? "asc" : "desc")}
                            data-testid="btn-toggle-sort"
                          >
                            {analyticsSortDir === "desc" ? "↓" : "↑"}
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b">
                              <th className="text-left py-3 px-3 font-medium">Store</th>
                              <th className="text-right py-3 px-3 font-medium">Revenue</th>
                              <th className="text-right py-3 px-3 font-medium">Ad Spend</th>
                              <th className="text-right py-3 px-3 font-medium">ROAS</th>
                              <th className="text-right py-3 px-3 font-medium">Fee %</th>
                              <th className="text-right py-3 px-3 font-medium">Min Fee</th>
                              <th className="text-right py-3 px-3 font-medium">Fees</th>
                              <th className="text-right py-3 px-3 font-medium">Balance</th>
                              <th className="text-center py-3 px-3 font-medium">Start Date</th>
                              <th className="text-center py-3 px-3 font-medium">Last Sync</th>
                              <th className="text-center py-3 px-3 font-medium">Status</th>
                              <th className="text-center py-3 px-3 font-medium">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {sortedClients.map((client) => (
                              <tr key={client.userId} className="border-b hover:bg-muted/50">
                                <td className="py-3 px-3">
                                  <div>
                                    <p className="font-medium">{client.storeName}</p>
                                    <p className="text-xs text-muted-foreground">{client.email}</p>
                                  </div>
                                </td>
                                <td className="text-right py-3 px-3 font-medium">
                                  ₹{client.revenue >= 100000 
                                    ? `${(client.revenue / 100000).toFixed(2)}L`
                                    : client.revenue.toLocaleString()}
                                </td>
                                <td className="text-right py-3 px-3 text-red-600">
                                  ₹{client.adSpend >= 100000 
                                    ? `${(client.adSpend / 100000).toFixed(2)}L`
                                    : client.adSpend.toLocaleString()}
                                </td>
                                <td className="text-right py-3 px-3">
                                  <span className={client.roas >= 2 ? "text-green-600 font-medium" : client.roas >= 1 ? "text-amber-600" : "text-red-600"}>
                                    {client.roas.toFixed(2)}x
                                  </span>
                                </td>
                                <td className="text-right py-3 px-3">{client.feePercent}%</td>
                                <td className="text-right py-3 px-3 text-muted-foreground">
                                  ₹{((client as any).minimumFee || 20000).toLocaleString()}
                                </td>
                                <td className="text-right py-3 px-3 text-purple-600 font-medium">
                                  ₹{client.fees.toLocaleString()}
                                </td>
                                <td className="text-right py-3 px-3">
                                  <span className={client.balance < 5000 ? "text-red-600" : "text-amber-600"}>
                                    ₹{client.balance.toLocaleString()}
                                  </span>
                                </td>
                                <td className="text-center py-3 px-3">
                                  {editingStartDate?.userId === client.userId ? (
                                    <div className="flex items-center gap-1 justify-center">
                                      <Input
                                        type="date"
                                        value={editingStartDate.date}
                                        onChange={(e) => setEditingStartDate({ userId: client.userId, date: e.target.value })}
                                        className="h-7 w-32 text-xs px-1"
                                        data-testid={`input-start-date-${client.userId}`}
                                      />
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 w-6 p-0"
                                        onClick={() => {
                                          updateStartDateMutation.mutate({
                                            userId: client.userId,
                                            walletStartDate: editingStartDate.date && editingStartDate.date.trim() !== '' ? editingStartDate.date : null
                                          });
                                        }}
                                        data-testid={`btn-save-start-date-${client.userId}`}
                                      >
                                        <CheckCircle className="h-3 w-3 text-emerald-500" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-6 w-6 p-0"
                                        onClick={() => setEditingStartDate(null)}
                                      >
                                        <X className="h-3 w-3 text-red-500" />
                                      </Button>
                                    </div>
                                  ) : (
                                    <span 
                                      className="flex items-center gap-1 cursor-pointer hover:text-foreground justify-center text-xs"
                                      onClick={() => setEditingStartDate({ 
                                        userId: client.userId, 
                                        date: (client as any).walletStartDate ? format(new Date((client as any).walletStartDate), 'yyyy-MM-dd') : ''
                                      })}
                                      data-testid={`text-start-date-${client.userId}`}
                                    >
                                      {(client as any).walletStartDate ? (
                                        <span className="text-green-600">{format(new Date((client as any).walletStartDate), 'dd MMM')}</span>
                                      ) : (
                                        <span className="text-amber-500">Not set</span>
                                      )}
                                      <Edit className="h-2.5 w-2.5 text-muted-foreground" />
                                    </span>
                                  )}
                                </td>
                                <td className="text-center py-3 px-3">
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-xs text-muted-foreground">
                                      {client.lastSyncedAt 
                                        ? format(new Date(client.lastSyncedAt), 'dd MMM, HH:mm')
                                        : 'Never'}
                                    </span>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-6 text-xs px-2"
                                      onClick={() => syncSingleStoreMutation.mutate(client.storeId)}
                                      disabled={manualSyncingStoreIds.has(client.storeId) || syncingStoreIds.includes(client.storeId)}
                                      data-testid={`btn-sync-${client.storeId}`}
                                    >
                                      <RefreshCw className={`h-3 w-3 mr-1 ${manualSyncingStoreIds.has(client.storeId) || syncingStoreIds.includes(client.storeId) ? 'animate-spin' : ''}`} />
                                      {manualSyncingStoreIds.has(client.storeId) || syncingStoreIds.includes(client.storeId) ? 'Syncing...' : 'Sync'}
                                    </Button>
                                  </div>
                                </td>
                                <td className="text-center py-3 px-3">
                                  <Badge variant={client.status === "active" ? "default" : "destructive"}>
                                    {client.status}
                                  </Badge>
                                </td>
                                <td className="text-center py-3 px-3">
                                  <div className="flex items-center justify-center gap-1">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        setSelectedWalletUser({
                                          id: 0,
                                          userId: client.userId,
                                          email: client.email,
                                          username: client.username,
                                          isEnabled: true,
                                          balance: String(client.balance),
                                          minimumFee: String((client as any).minimumFee || 20000),
                                          status: client.status,
                                          createdAt: new Date().toISOString(),
                                          walletStartDate: null,
                                        });
                                        setShowUserSlabsDialog(true);
                                      }}
                                      data-testid={`btn-configure-${client.userId}`}
                                      title="Configure fixed fees & slabs"
                                    >
                                      <Settings className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-red-500 hover:text-red-700 hover:bg-red-50"
                                      onClick={() => {
                                        if (confirm(`Remove "${client.storeName || 'this store'}" from marketing services? This will disable billing for this store.`)) {
                                          removeStoreMutation.mutate(client.storeId);
                                        }
                                      }}
                                      data-testid={`btn-remove-${client.storeId}`}
                                      title="Remove from marketing"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {sortedClients.length === 0 && (
                              <tr>
                                <td colSpan={12} className="py-8 text-center text-muted-foreground">
                                  No marketing clients found
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>
          </div>
        )}

        {/* Meta Ads Section */}
        {activeSection === "metaAds" && (
          <div className="p-6">
            <MetaAdsManager />
          </div>
        )}

        {/* Settings Section */}
        {activeSection === "settings" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold">Settings</h2>
              <p className="text-sm text-muted-foreground">Admin settings and configuration</p>
            </div>
            
            <Card>
              <CardContent className="py-8">
                <div className="text-center text-muted-foreground">
                  <Settings className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>Settings coming soon</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Edit User Dialog */}
      <Dialog open={!!selectedUser} onOpenChange={() => setSelectedUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>
              {selectedUser?.email || selectedUser?.username}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Subscription Plan</Label>
              <Select value={editingPlan} onValueChange={setEditingPlan}>
                <SelectTrigger data-testid="select-edit-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">Free (7 days)</SelectItem>
                  <SelectItem value="starter">Starter (₹999/mo - 30 days)</SelectItem>
                  <SelectItem value="pro">Pro (₹1,999/mo - Unlimited)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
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
            <div className="flex items-center justify-between py-2">
              <div>
                <Label>Manual Token Connection</Label>
                <p className="text-xs text-muted-foreground">Allow user to connect Shopify using access token instead of app</p>
              </div>
              <Switch
                checked={selectedUser?.canUseTokenConnection || false}
                onCheckedChange={(checked) => {
                  if (selectedUser) {
                    updateTokenPermissionMutation.mutate({ 
                      userId: selectedUser.id, 
                      canUseTokenConnection: checked 
                    });
                  }
                }}
                disabled={updateTokenPermissionMutation.isPending}
                data-testid="switch-token-permission"
              />
            </div>
            <div className="space-y-2">
              <Label>Bonus Days</Label>
              <p className="text-xs text-muted-foreground">Extra data access days (added to plan limit)</p>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min="0"
                  value={editingBonusDays}
                  onChange={(e) => setEditingBonusDays(parseInt(e.target.value) || 0)}
                  className="w-24"
                  data-testid="input-bonus-days"
                />
                <span className="text-sm text-muted-foreground self-center">
                  Total: {(editingPlan === 'pro' ? '∞' : (editingPlan === 'starter' ? 30 : 7) + editingBonusDays)} days access
                </span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedUser(null)}>Cancel</Button>
            <Button 
              onClick={() => {
                if (selectedUser) {
                  if (editingPlan !== selectedUser.plan) {
                    updatePlanMutation.mutate({ userId: selectedUser.id, plan: editingPlan });
                  }
                  if (editingRole !== selectedUser.role) {
                    updateRoleMutation.mutate({ userId: selectedUser.id, role: editingRole });
                  }
                  if (editingBonusDays !== (selectedUser.bonusDays || 0)) {
                    updateBonusDaysMutation.mutate({ userId: selectedUser.id, bonusDays: editingBonusDays });
                  }
                }
              }}
              disabled={updatePlanMutation.isPending || updateRoleMutation.isPending || updateBonusDaysMutation.isPending}
              data-testid="btn-save-user"
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Coupon Dialog */}
      <Dialog open={showCouponDialog} onOpenChange={setShowCouponDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Coupon</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Coupon Code</Label>
              <Input 
                placeholder="SUMMER20"
                value={newCoupon.code}
                onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                data-testid="input-coupon-code"
              />
            </div>
            <div className="space-y-2">
              <Label>Discount Percent</Label>
              <Input 
                type="number"
                value={newCoupon.discountPercent}
                onChange={(e) => setNewCoupon({ ...newCoupon, discountPercent: parseInt(e.target.value) })}
                data-testid="input-coupon-discount"
              />
            </div>
            <div className="space-y-2">
              <Label>Valid For Plan</Label>
              <Select 
                value={newCoupon.validForPlan} 
                onValueChange={(v) => setNewCoupon({ ...newCoupon, validForPlan: v })}
              >
                <SelectTrigger data-testid="select-coupon-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="starter">Starter</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="any">Any Plan</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCouponDialog(false)}>Cancel</Button>
            <Button 
              onClick={() => createCouponMutation.mutate(newCoupon)}
              disabled={!newCoupon.code || createCouponMutation.isPending}
              data-testid="btn-save-coupon"
            >
              Create Coupon
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Apply User Discount Dialog */}
      <Dialog open={showDiscountDialog} onOpenChange={setShowDiscountDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply Special Discount</DialogTitle>
            <DialogDescription>
              Give this user a special discount on their subscription
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Discount Percent</Label>
              <Input 
                type="number"
                value={newDiscount.discountPercent}
                onChange={(e) => setNewDiscount({ ...newDiscount, discountPercent: parseInt(e.target.value) })}
              />
            </div>
            <div className="space-y-2">
              <Label>Reason (optional)</Label>
              <Input 
                placeholder="Early adopter, loyalty, etc."
                value={newDiscount.reason}
                onChange={(e) => setNewDiscount({ ...newDiscount, reason: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDiscountDialog(false)}>Cancel</Button>
            <Button 
              onClick={() => createDiscountMutation.mutate({ 
                userId: discountUserId, 
                ...newDiscount 
              })}
              disabled={createDiscountMutation.isPending}
            >
              Apply Discount
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirmation Dialog */}
      <AlertDialog open={!!userToDelete} onOpenChange={(open) => !open && setUserToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Delete User
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <span className="font-medium">{userToDelete?.email || userToDelete?.username}</span>? 
              This will permanently delete all their data including orders, products, store settings, and wallet. 
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => userToDelete && deleteUserMutation.mutate(userToDelete.id)}
              disabled={deleteUserMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="btn-confirm-delete-user"
            >
              {deleteUserMutation.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Delete User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Recharge Wallet Dialog */}
      <Dialog open={showRechargeDialog} onOpenChange={setShowRechargeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-emerald-500" />
              Recharge Wallet
            </DialogTitle>
            <DialogDescription>
              Add funds to {selectedWalletUser?.email || selectedWalletUser?.username}'s marketing wallet
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Amount (₹)</Label>
              <Input 
                type="number"
                placeholder="50000"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                data-testid="input-recharge-amount"
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input 
                placeholder="Monthly recharge"
                value={walletDescription}
                onChange={(e) => setWalletDescription(e.target.value)}
                data-testid="input-recharge-description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRechargeDialog(false)}>Cancel</Button>
            <Button 
              onClick={() => {
                if (selectedWalletUser && walletAmount) {
                  rechargeMutation.mutate({
                    userId: selectedWalletUser.userId,
                    amount: parseFloat(walletAmount),
                    description: walletDescription || "Admin recharge",
                  });
                }
              }}
              disabled={!walletAmount || rechargeMutation.isPending}
              className="bg-emerald-500 hover:bg-emerald-600"
              data-testid="btn-confirm-recharge"
            >
              {rechargeMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : null}
              Recharge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deduct from Wallet Dialog */}
      <Dialog open={showDeductDialog} onOpenChange={setShowDeductDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-red-500" />
              Deduct from Wallet
            </DialogTitle>
            <DialogDescription>
              Deduct funds from {selectedWalletUser?.email || selectedWalletUser?.username}'s marketing wallet
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Amount (₹)</Label>
              <Input 
                type="number"
                placeholder="5000"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                data-testid="input-deduct-amount"
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input 
                placeholder="Service fee adjustment"
                value={walletDescription}
                onChange={(e) => setWalletDescription(e.target.value)}
                data-testid="input-deduct-description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeductDialog(false)}>Cancel</Button>
            <Button 
              onClick={() => {
                if (selectedWalletUser && walletAmount) {
                  deductMutation.mutate({
                    userId: selectedWalletUser.userId,
                    amount: parseFloat(walletAmount),
                    description: walletDescription || "Admin deduction",
                  });
                }
              }}
              disabled={!walletAmount || deductMutation.isPending}
              variant="destructive"
              data-testid="btn-confirm-deduct"
            >
              {deductMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : null}
              Deduct
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Wallet Transactions Dialog */}
      <Dialog open={showTransactionsDialog} onOpenChange={setShowTransactionsDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-blue-500" />
              Transaction History
            </DialogTitle>
            <DialogDescription>
              {selectedWalletUser?.email || selectedWalletUser?.username}'s wallet transactions
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {selectedWalletUser && feePreview && (
              <div className="mb-4 p-4 border rounded-lg bg-muted/50">
                <h4 className="text-sm font-semibold mb-2">Current Billing Preview</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div>
                    <p className="text-muted-foreground">MTD Revenue</p>
                    <p className="font-medium">₹{feePreview.mtdRevenue.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Expected Fee</p>
                    <p className="font-medium">₹{feePreview.finalFee.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Daily Deduction</p>
                    <p className="font-medium">₹{feePreview.dailyDeduction.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Status</p>
                    <p className={`font-medium ${feePreview.canDeduct ? 'text-emerald-500' : 'text-red-500'}`}>
                      {feePreview.canDeduct ? 'Sufficient Balance' : 'Low Balance'}
                    </p>
                  </div>
                </div>
              </div>
            )}
            <ScrollArea className="h-[400px]">
              <div className="space-y-2">
                {walletTransactions?.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                        tx.type === 'credit' ? 'bg-emerald-500/10' : 
                        tx.type === 'debit' || tx.type === 'fee_deduction' ? 'bg-red-500/10' : 'bg-blue-500/10'
                      }`}>
                        {tx.type === 'credit' ? (
                          <Plus className="h-4 w-4 text-emerald-500" />
                        ) : tx.type === 'debit' || tx.type === 'fee_deduction' ? (
                          <CreditCard className="h-4 w-4 text-red-500" />
                        ) : (
                          <RefreshCw className="h-4 w-4 text-blue-500" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{tx.description || tx.type}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(tx.createdAt), "MMM d, yyyy h:mm a")}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`font-semibold ${tx.type === 'credit' ? 'text-emerald-500' : 'text-red-500'}`}>
                        {tx.type === 'credit' ? '+' : '-'}₹{parseFloat(tx.amount).toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Bal: ₹{parseFloat(tx.balanceAfter).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
                {(!walletTransactions || walletTransactions.length === 0) && (
                  <p className="text-center text-muted-foreground py-8">
                    No transactions yet
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      {/* Billing Logs Dialog */}
      <Dialog open={showBillingLogsDialog} onOpenChange={setShowBillingLogsDialog}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-500" />
              Daily Billing Logs
            </DialogTitle>
            <DialogDescription>
              {selectedWalletUser?.email || selectedWalletUser?.username}'s billing history
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <ScrollArea className="h-[400px]">
              <div className="space-y-2">
                {billingLogs?.map((log) => (
                  <div key={log.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center ${
                        log.success ? 'bg-emerald-500/10' : 'bg-red-500/10'
                      }`}>
                        {log.success ? (
                          <CheckCircle className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-500" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">
                          {format(new Date(log.billingDate), "MMM d, yyyy")}
                          {(log as any).entryType === "BACKFILL" && (
                            <Badge variant="outline" className="ml-2 text-[10px] bg-amber-500/10 text-amber-500 border-amber-500/20">
                              Backfill
                            </Badge>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {log.applicableSlab} • MTD: ₹{parseFloat(log.mtdRevenue).toLocaleString()}
                        </p>
                        {!log.success && log.errorMessage && (
                          <p className="text-xs text-red-500 mt-1">{log.errorMessage}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className={`font-semibold ${log.success ? 'text-red-500' : 'text-muted-foreground'}`}>
                          {log.success ? `-₹${parseFloat(log.dailyDeduction).toLocaleString()}` : '₹0'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Fee: ₹{parseFloat(log.expectedMonthlyFee).toLocaleString()} • Paid: ₹{parseFloat(log.cumulativeDeductions).toLocaleString()}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingBillingLog(log);
                          setAdjustedRevenue(log.mtdRevenue);
                          setAdjustmentReason("");
                        }}
                        title="Adjust Revenue"
                        data-testid={`btn-adjust-revenue-${log.id}`}
                      >
                        <Pencil className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
                      </Button>
                    </div>
                  </div>
                ))}
                {(!billingLogs || billingLogs.length === 0) && (
                  <p className="text-center text-muted-foreground py-8">
                    No billing logs yet
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      {/* Fee Slabs Dialog */}
      <Dialog open={showSlabsDialog} onOpenChange={setShowSlabsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Percent className="h-5 w-5 text-blue-500" />
              Revenue Fee Slabs
            </DialogTitle>
            <DialogDescription>
              Configure the fee percentages based on monthly revenue
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="space-y-3">
              {globalSlabs?.map((slab, idx) => (
                <div key={slab.id} className="flex items-center gap-4 p-3 border rounded-lg">
                  <div className="flex-1">
                    <p className="text-sm font-medium">Tier {idx + 1}</p>
                    <p className="text-xs text-muted-foreground">
                      ₹{(parseFloat(slab.minRevenue) / 100000).toFixed(1)}L - {slab.maxRevenue ? `₹${(parseFloat(slab.maxRevenue) / 100000).toFixed(1)}L` : "Unlimited"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-bold">{slab.feePercent}%</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-4">
              To modify slabs, use the API directly or contact development.
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setShowSlabsDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add User to Marketing Dialog */}
      <Dialog open={showAddUserDialog} onOpenChange={(open) => {
        setShowAddUserDialog(open);
        if (!open) setAddUserSearch("");
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-emerald-500" />
              Add User to Marketing
            </DialogTitle>
            <DialogDescription>
              Search and select a user to enable marketing services
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by email..."
                value={addUserSearch}
                onChange={(e) => setAddUserSearch(e.target.value)}
                className="pl-9"
                data-testid="input-add-user-search"
              />
            </div>
            <ScrollArea className="h-[300px]">
              <div className="space-y-2">
                {users?.filter(u => {
                  const searchLower = addUserSearch.toLowerCase();
                  const matchesSearch = !addUserSearch || 
                    (u.email?.toLowerCase().includes(searchLower)) ||
                    (u.username?.toLowerCase().includes(searchLower));
                  const alreadyHasWallet = marketingWallets?.some(w => w.userId === u.id);
                  return matchesSearch && !alreadyHasWallet;
                }).map((user) => (
                  <div
                    key={user.id}
                    className="flex items-center justify-between p-3 border rounded-lg hover:bg-accent/50 cursor-pointer transition-colors"
                    data-testid={`add-user-row-${user.id}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white font-medium text-xs">
                        {(user.email || user.username || "?")[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{user.email || user.username}</p>
                        <p className="text-xs text-muted-foreground">{user.plan} plan</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setWizardUser({ id: user.id, email: user.email, username: user.username });
                        setWizardStep(1);
                        setWizardStartDate(format(new Date(), 'yyyy-MM-dd'));
                        setWizardMinFee("20000");
                        setWizardCustomSlabs([]);
                        setShowEnableWizard(true);
                      }}
                      data-testid={`btn-enable-user-${user.id}`}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Configure
                    </Button>
                  </div>
                ))}
                {users?.filter(u => {
                  const searchLower = addUserSearch.toLowerCase();
                  const matchesSearch = !addUserSearch || 
                    (u.email?.toLowerCase().includes(searchLower)) ||
                    (u.username?.toLowerCase().includes(searchLower));
                  const alreadyHasWallet = marketingWallets?.some(w => w.userId === u.id);
                  return matchesSearch && !alreadyHasWallet;
                }).length === 0 && (
                  <p className="text-center text-muted-foreground py-8 text-sm">
                    {addUserSearch ? "No matching users found" : "All users already have marketing enabled"}
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      {/* Recharge Requests Dialog */}
      <Dialog open={showRechargeRequestsDialog} onOpenChange={setShowRechargeRequestsDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-green-500" />
              Pending Recharge Requests
            </DialogTitle>
            <DialogDescription>
              Review and approve/reject wallet recharge requests from users
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <ScrollArea className="max-h-[400px]">
              <div className="space-y-3">
                {pendingRechargeRequests?.requests?.map((req: any) => (
                  <div key={req.id} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center text-white font-medium">
                        {(req.user?.email || "?")[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="font-medium">{req.user?.email || req.userId}</p>
                        <p className="text-lg font-bold text-green-600">₹{parseFloat(req.amount).toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground">
                          Requested {new Date(req.createdAt).toLocaleDateString()} at {new Date(req.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {req.screenshotUrl && (
                        <Button variant="outline" size="sm" asChild>
                          <a href={req.screenshotUrl} target="_blank" rel="noopener noreferrer">
                            View Screenshot
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-600 border-red-200 hover:bg-red-50"
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/admin/recharge-requests/${req.id}/reject`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({ adminNote: "Rejected" }),
                            });
                            if (res.ok) {
                              toast.success("Request rejected");
                              refetchRechargeRequests();
                            }
                          } catch (err) {
                            toast.error("Failed to reject");
                          }
                        }}
                        data-testid={`btn-reject-recharge-${req.id}`}
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        className="bg-green-600 hover:bg-green-700"
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/admin/recharge-requests/${req.id}/approve`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({}),
                            });
                            if (res.ok) {
                              toast.success(`Approved and credited ₹${parseFloat(req.amount).toLocaleString()}`);
                              refetchRechargeRequests();
                              queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
                            }
                          } catch (err) {
                            toast.error("Failed to approve");
                          }
                        }}
                        data-testid={`btn-approve-recharge-${req.id}`}
                      >
                        <Check className="h-4 w-4 mr-1" />
                        Approve
                      </Button>
                    </div>
                  </div>
                ))}
                {(!pendingRechargeRequests?.requests || pendingRechargeRequests.requests.length === 0) && (
                  <p className="text-center text-muted-foreground py-8">No pending recharge requests</p>
                )}
              </div>
            </ScrollArea>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRechargeRequestsDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Custom Slabs Dialog */}
      <Dialog open={showUserSlabsDialog} onOpenChange={(open) => {
        setShowUserSlabsDialog(open);
        if (!open) {
          setEditingUserSlabs([]);
          setEditingUserMinFee("");
        }
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Percent className="h-5 w-5 text-purple-500" />
              Custom Fee Settings
            </DialogTitle>
            <DialogDescription>
              Set custom fee slabs and minimum fee for {selectedWalletUser?.email || selectedWalletUser?.username}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-4">
            {/* Custom Minimum Fee */}
            <div className="space-y-2">
              <Label>Custom Minimum Fee (₹)</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  placeholder={userSlabOverride?.customMinimumFee || "Use default (₹20,000)"}
                  value={editingUserMinFee}
                  onChange={(e) => setEditingUserMinFee(e.target.value)}
                  data-testid="input-user-min-fee"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Leave empty to use the default minimum fee. Current: ₹{userSlabOverride?.customMinimumFee || "20,000 (default)"}
              </p>
            </div>

            {/* Custom Slabs */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Custom Fee Slabs</Label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingUserSlabs([...editingUserSlabs, { minRevenue: "", maxRevenue: "", feePercent: "" }]);
                  }}
                  data-testid="btn-add-slab"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add Slab
                </Button>
              </div>
              
              {userSlabOverride?.customSlabs && userSlabOverride.customSlabs.length > 0 && editingUserSlabs.length === 0 && (
                <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg">
                  <p className="text-xs font-medium text-purple-600 dark:text-purple-400 mb-2">Current Custom Slabs:</p>
                  {userSlabOverride.customSlabs.map((slab, idx) => (
                    <p key={idx} className="text-xs text-muted-foreground">
                      Tier {idx + 1}: ₹{(slab.minRevenue / 100000).toFixed(1)}L - {slab.maxRevenue ? `₹${(slab.maxRevenue / 100000).toFixed(1)}L` : "∞"} → {slab.feePercent}%
                    </p>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 h-6 text-xs"
                    onClick={() => {
                      setEditingUserSlabs(userSlabOverride.customSlabs!.map(s => ({
                        minRevenue: String(s.minRevenue),
                        maxRevenue: s.maxRevenue ? String(s.maxRevenue) : "",
                        feePercent: String(s.feePercent)
                      })));
                    }}
                  >
                    <Edit className="h-3 w-3 mr-1" />
                    Edit Slabs
                  </Button>
                </div>
              )}

              {editingUserSlabs.length > 0 && (
                <div className="space-y-2">
                  {editingUserSlabs.map((slab, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-2 border rounded-lg">
                      <div className="flex-1 grid grid-cols-3 gap-2">
                        <div>
                          <Label className="text-[10px]">Min (₹)</Label>
                          <Input
                            type="number"
                            placeholder="0"
                            value={slab.minRevenue}
                            onChange={(e) => {
                              const newSlabs = [...editingUserSlabs];
                              newSlabs[idx].minRevenue = e.target.value;
                              setEditingUserSlabs(newSlabs);
                            }}
                            className="h-8 text-xs"
                            data-testid={`input-slab-min-${idx}`}
                          />
                        </div>
                        <div>
                          <Label className="text-[10px]">Max (₹)</Label>
                          <Input
                            type="number"
                            placeholder="∞"
                            value={slab.maxRevenue}
                            onChange={(e) => {
                              const newSlabs = [...editingUserSlabs];
                              newSlabs[idx].maxRevenue = e.target.value;
                              setEditingUserSlabs(newSlabs);
                            }}
                            className="h-8 text-xs"
                            data-testid={`input-slab-max-${idx}`}
                          />
                        </div>
                        <div>
                          <Label className="text-[10px]">Fee %</Label>
                          <Input
                            type="number"
                            step="0.1"
                            placeholder="3.0"
                            value={slab.feePercent}
                            onChange={(e) => {
                              const newSlabs = [...editingUserSlabs];
                              newSlabs[idx].feePercent = e.target.value;
                              setEditingUserSlabs(newSlabs);
                            }}
                            className="h-8 text-xs"
                            data-testid={`input-slab-percent-${idx}`}
                          />
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0"
                        onClick={() => {
                          setEditingUserSlabs(editingUserSlabs.filter((_, i) => i !== idx));
                        }}
                      >
                        <Trash2 className="h-3 w-3 text-red-500" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {(!userSlabOverride?.customSlabs || userSlabOverride.customSlabs.length === 0) && editingUserSlabs.length === 0 && (
                <p className="text-xs text-muted-foreground p-3 bg-muted rounded-lg">
                  No custom slabs set. This user will use the global fee slabs. Click "Add Slab" to create custom rates.
                </p>
              )}
            </div>

            {/* Clear Custom Settings */}
            {(userSlabOverride?.customSlabs || userSlabOverride?.customMinimumFee) && (
              <Button
                variant="outline"
                size="sm"
                className="w-full text-red-500 border-red-500/20 hover:bg-red-500/10"
                onClick={() => {
                  if (selectedWalletUser) {
                    updateUserSlabsMutation.mutate({
                      userId: selectedWalletUser.userId,
                      customSlabs: null,
                      customMinimumFee: null,
                    });
                  }
                }}
                data-testid="btn-clear-custom-settings"
              >
                <Trash2 className="h-3 w-3 mr-1" />
                Clear All Custom Settings (Use Global)
              </Button>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUserSlabsDialog(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (selectedWalletUser) {
                  const slabs = editingUserSlabs.length > 0 
                    ? editingUserSlabs.map(s => ({
                        minRevenue: parseFloat(s.minRevenue) || 0,
                        maxRevenue: s.maxRevenue ? parseFloat(s.maxRevenue) : null,
                        feePercent: parseFloat(s.feePercent) || 0,
                      }))
                    : null;
                  const minFee = editingUserMinFee ? editingUserMinFee : null;
                  updateUserSlabsMutation.mutate({
                    userId: selectedWalletUser.userId,
                    customSlabs: slabs,
                    customMinimumFee: minFee,
                  });
                }
              }}
              disabled={updateUserSlabsMutation.isPending}
              className="bg-purple-500 hover:bg-purple-600"
              data-testid="btn-save-user-slabs"
            >
              {updateUserSlabsMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : null}
              Save Custom Settings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enable Marketing Wizard Dialog (per-store billing) */}
      <Dialog open={showEnableWizard} onOpenChange={(open) => {
        setShowEnableWizard(open);
        if (!open) {
          setWizardUser(null);
          setWizardStore(null);
          setWizardStep(1);
        }
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-500" />
              Enable Marketing Services
            </DialogTitle>
            <DialogDescription>
              Configure billing for {wizardUser?.email || wizardUser?.username}
            </DialogDescription>
          </DialogHeader>
          
          {/* Progress Steps (4 steps with store selection) */}
          <div className="flex items-center justify-center gap-2 py-2">
            {[1, 2, 3, 4].map((step) => (
              <div key={step} className="flex items-center">
                <div className={cn(
                  "h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors",
                  wizardStep === step ? "bg-purple-500 text-white" :
                  wizardStep > step ? "bg-green-500 text-white" : "bg-muted text-muted-foreground"
                )}>
                  {wizardStep > step ? <CheckCircle className="h-4 w-4" /> : step}
                </div>
                {step < 4 && <div className={cn("w-6 h-0.5 mx-1", wizardStep > step ? "bg-green-500" : "bg-muted")} />}
              </div>
            ))}
          </div>
          <div className="flex justify-center gap-6 text-xs text-muted-foreground mb-2">
            <span className={wizardStep === 1 ? "text-purple-500 font-medium" : ""}>Store</span>
            <span className={wizardStep === 2 ? "text-purple-500 font-medium" : ""}>Start Date</span>
            <span className={wizardStep === 3 ? "text-purple-500 font-medium" : ""}>Fees</span>
            <span className={wizardStep === 4 ? "text-purple-500 font-medium" : ""}>Review</span>
          </div>

          <div className="py-4">
            {/* Step 1: Store Selection */}
            {wizardStep === 1 && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                  <p className="text-sm text-blue-600 dark:text-blue-400">
                    <strong>Which store should marketing services be enabled for?</strong><br />
                    Each store has its own wallet and billing. Select the store to configure.
                  </p>
                </div>
                {wizardStoresLoading ? (
                  <div className="flex items-center justify-center p-4">
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                    <span className="text-sm text-muted-foreground">Loading stores...</span>
                  </div>
                ) : wizardUserStores?.stores?.length > 0 ? (
                  <div className="space-y-2">
                    <Label>Select Store *</Label>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {wizardUserStores.stores.map((store: any) => (
                        <div
                          key={store.id}
                          onClick={() => !store.hasWallet && setWizardStore({ id: store.id, name: store.name, shopifyUrl: store.shopifyUrl })}
                          className={cn(
                            "p-3 rounded-lg border cursor-pointer transition-colors",
                            store.hasWallet 
                              ? "bg-muted/50 border-muted cursor-not-allowed opacity-60"
                              : wizardStore?.id === store.id 
                                ? "bg-purple-500/10 border-purple-500" 
                                : "hover:border-purple-300"
                          )}
                          data-testid={`wizard-store-${store.id}`}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="font-medium text-sm">{store.name || store.shopifyUrl}</p>
                              {store.shopifyUrl && (
                                <p className="text-xs text-muted-foreground">{store.shopifyUrl}</p>
                              )}
                            </div>
                            {store.hasWallet ? (
                              <span className="text-xs text-green-600 bg-green-100 dark:bg-green-900/30 px-2 py-1 rounded">
                                Already enabled
                              </span>
                            ) : wizardStore?.id === store.id ? (
                              <CheckCircle className="h-5 w-5 text-purple-500" />
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                    {wizardUserStores.stores.every((s: any) => s.hasWallet) && (
                      <p className="text-xs text-amber-600 p-2 bg-amber-100 dark:bg-amber-900/30 rounded">
                        All stores already have marketing services enabled.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="text-center p-4 border border-dashed rounded-lg">
                    <Store className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">No stores found for this user.</p>
                    <p className="text-xs text-muted-foreground mt-1">The user needs to connect a Shopify store first.</p>
                  </div>
                )}
              </div>
            )}

            {/* Step 2: Start Date */}
            {wizardStep === 2 && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                  <p className="text-sm text-blue-600 dark:text-blue-400">
                    <strong>When should billing start?</strong><br />
                    Daily fees will begin from this date. Set to today for immediate billing.
                  </p>
                </div>
                {wizardStore && (
                  <div className="flex items-center gap-2 p-2 bg-muted/50 rounded text-sm">
                    <Store className="h-4 w-4 text-purple-500" />
                    <span className="font-medium">{wizardStore.name || wizardStore.shopifyUrl}</span>
                  </div>
                )}
                <div className="space-y-2">
                  <Label>Billing Start Date *</Label>
                  <Input
                    type="date"
                    value={wizardStartDate}
                    onChange={(e) => setWizardStartDate(e.target.value)}
                    className="w-full"
                    data-testid="wizard-start-date"
                  />
                </div>
              </div>
            )}

            {/* Step 3: Fees & Slabs */}
            {wizardStep === 3 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Minimum Monthly Fee (₹)</Label>
                  <Input
                    type="number"
                    value={wizardMinFee}
                    onChange={(e) => setWizardMinFee(e.target.value)}
                    placeholder="20000"
                    data-testid="wizard-min-fee"
                  />
                  <p className="text-xs text-muted-foreground">Default: ₹20,000. This is charged if calculated fees are lower.</p>
                </div>

                <Separator />

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Custom Fee Slabs (Optional)</Label>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setWizardCustomSlabs([...wizardCustomSlabs, { minRevenue: "", maxRevenue: "", feePercent: "" }])}
                      data-testid="wizard-add-slab"
                    >
                      <Plus className="h-3 w-3 mr-1" /> Add Slab
                    </Button>
                  </div>
                  {wizardCustomSlabs.length === 0 ? (
                    <p className="text-xs text-muted-foreground p-3 rounded bg-muted text-center">
                      No custom slabs. Global slabs will be used.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {wizardCustomSlabs.map((slab, idx) => (
                        <div key={idx} className="flex items-center gap-2 p-2 rounded bg-muted/50">
                          <Input
                            type="number"
                            placeholder="Min ₹"
                            value={slab.minRevenue}
                            onChange={(e) => {
                              const updated = [...wizardCustomSlabs];
                              updated[idx].minRevenue = e.target.value;
                              setWizardCustomSlabs(updated);
                            }}
                            className="h-8 w-24 text-xs"
                          />
                          <span className="text-xs">to</span>
                          <Input
                            type="number"
                            placeholder="Max ₹"
                            value={slab.maxRevenue}
                            onChange={(e) => {
                              const updated = [...wizardCustomSlabs];
                              updated[idx].maxRevenue = e.target.value;
                              setWizardCustomSlabs(updated);
                            }}
                            className="h-8 w-24 text-xs"
                          />
                          <span className="text-xs">@</span>
                          <Input
                            type="number"
                            placeholder="%"
                            value={slab.feePercent}
                            onChange={(e) => {
                              const updated = [...wizardCustomSlabs];
                              updated[idx].feePercent = e.target.value;
                              setWizardCustomSlabs(updated);
                            }}
                            className="h-8 w-16 text-xs"
                          />
                          <span className="text-xs">%</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={() => setWizardCustomSlabs(wizardCustomSlabs.filter((_, i) => i !== idx))}
                          >
                            <X className="h-3 w-3 text-red-500" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Step 4: Review */}
            {wizardStep === 4 && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/20">
                  <p className="text-sm text-green-600 dark:text-green-400 font-medium mb-2">
                    Review Configuration
                  </p>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">User:</span>
                      <span className="font-medium">{wizardUser?.email || wizardUser?.username}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Store:</span>
                      <span className="font-medium">{wizardStore?.name || wizardStore?.shopifyUrl || 'Not selected'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Start Date:</span>
                      <span className="font-medium">{wizardStartDate ? format(new Date(wizardStartDate), 'dd MMM yyyy') : 'Not set'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Minimum Fee:</span>
                      <span className="font-medium">₹{parseFloat(wizardMinFee || "20000").toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Custom Slabs:</span>
                      <span className="font-medium">{wizardCustomSlabs.length > 0 ? `${wizardCustomSlabs.length} custom` : 'Global defaults'}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex justify-between">
            <div>
              {wizardStep > 1 && (
                <Button variant="outline" onClick={() => setWizardStep(wizardStep - 1)}>
                  Back
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowEnableWizard(false)}>
                Cancel
              </Button>
              {wizardStep < 4 ? (
                <Button 
                  onClick={() => setWizardStep(wizardStep + 1)}
                  disabled={
                    (wizardStep === 1 && !wizardStore) ||
                    (wizardStep === 2 && !wizardStartDate)
                  }
                  className="bg-purple-500 hover:bg-purple-600"
                >
                  Next
                </Button>
              ) : (
                <Button
                  onClick={async () => {
                    if (!wizardUser || !wizardStore) return;
                    try {
                      const res = await fetch("/api/admin/marketing/enable-with-config", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({
                          userId: wizardUser.id,
                          storeId: wizardStore.id,
                          walletStartDate: wizardStartDate,
                          minimumFee: wizardMinFee || "20000",
                          customSlabs: wizardCustomSlabs.length > 0 
                            ? wizardCustomSlabs.map(s => ({
                                minRevenue: parseFloat(s.minRevenue) || 0,
                                maxRevenue: s.maxRevenue ? parseFloat(s.maxRevenue) : null,
                                feePercent: parseFloat(s.feePercent) || 0,
                              }))
                            : null,
                        }),
                      });
                      if (!res.ok) {
                        const errData = await res.json().catch(() => ({}));
                        throw new Error(errData.error || "Failed to enable marketing");
                      }
                      toast.success(`Marketing services enabled for ${wizardStore.name || wizardStore.shopifyUrl}!`);
                      queryClient.invalidateQueries({ queryKey: ["admin-marketing-wallets"] });
                      queryClient.invalidateQueries({ queryKey: ["admin-marketing-analytics"] });
                      queryClient.invalidateQueries({ queryKey: ["admin-user-stores", wizardUser.id] });
                      setShowEnableWizard(false);
                      setShowAddUserDialog(false);
                      setAddUserSearch("");
                      setWizardStore(null);
                    } catch (error: any) {
                      toast.error(error.message || "Failed to enable marketing");
                    }
                  }}
                  className="bg-green-500 hover:bg-green-600"
                  data-testid="wizard-confirm"
                >
                  Enable Marketing
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
