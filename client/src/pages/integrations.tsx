import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { ShoppingCart, AlertCircle, AlertTriangle, CheckCircle, Loader, Loader2, RefreshCw, Megaphone, ExternalLink, LogOut, Package, Zap, ChevronDown, ChevronUp, Edit, X, Plus, Webhook, Copy, Eye, EyeOff, RotateCw, Truck, History, Play, TestTube, Link2, Save, Settings, Key } from "lucide-react";
import { fetchCostSettings, updateCostSettings } from "@/lib/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useStoreId } from "@/lib/store";
import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatDistanceToNow } from "date-fns";

interface SyncStatus {
  storeId: number;
  status: 'idle' | 'fetching' | 'syncing' | 'completed' | 'error';
  totalOrders: number;
  processedOrders: number;
  newOrders: number;
  updatedOrders: number;
  message: string;
  startedAt: string | null;
  completedAt: string | null;
  error?: string;
}

export default function Integrations() {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [location, setLocation] = useLocation();
  const [shopifyUrl, setShopifyUrl] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  
  // Sync status state
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  
  // Meta OAuth state
  const [showAdAccountDialog, setShowAdAccountDialog] = useState(false);
  const [selectedAdAccount, setSelectedAdAccount] = useState<string>("");
  const [isStartingOAuth, setIsStartingOAuth] = useState(false);
  
  // Optimistic UI state for Meta connection - shows connected immediately
  const [metaOptimisticConnected, setMetaOptimisticConnected] = useState(false);
  const [metaSyncingMessage, setMetaSyncingMessage] = useState<string | null>(null);
  const metaPollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  
  // Edit/Collapse state for integration cards
  const [isShopifyEditing, setIsShopifyEditing] = useState(false);
  const [isMetaEditing, setIsMetaEditing] = useState(false);
  
  // State for adding another Meta account
  const [isAddingMetaAccount, setIsAddingMetaAccount] = useState(false);
  
  // Manual Meta connection state
  const [metaAccessToken, setMetaAccessToken] = useState("");
  const [metaAdAccountId, setMetaAdAccountId] = useState("");
  const [fetchedAdAccounts, setFetchedAdAccounts] = useState<{ id: string; name: string; currency: string }[]>([]);
  const [isFetchingAccounts, setIsFetchingAccounts] = useState(false);
  const [fetchAccountsError, setFetchAccountsError] = useState<string | null>(null);
  const tokenFetchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Automatic Meta auth state
  const [metaAppSecret, setMetaAppSecret] = useState("");
  const [metaAppId, setMetaAppId] = useState("");
  
  // Store OAuth data from popup (moved here so it's available before OAuth callback useEffect)
  const [pendingOAuthData, setPendingOAuthData] = useState<{
    accessToken: string;
    tokenExpiry: number;
    userId: string;
    userName: string;
    storeId: number;
    accounts: Array<{ id: string; name: string }>;
  } | null>(null);
  
  // Multi-select ad accounts
  const [selectedAdAccounts, setSelectedAdAccounts] = useState<Set<string>>(new Set());
  
  // Syncing state with warning
  const [isSyncingMeta, setIsSyncingMeta] = useState(false);

  // Auto-fetch ad accounts when access token is entered (debounced)
  useEffect(() => {
    // Clear previous timeout
    if (tokenFetchTimeoutRef.current) {
      clearTimeout(tokenFetchTimeoutRef.current);
    }
    
    // Reset fetched accounts when token changes (but preserve manual input)
    setFetchedAdAccounts([]);
    setFetchAccountsError(null);
    
    // Only fetch if token looks valid (starts with EAA and has sufficient length)
    if (!metaAccessToken || metaAccessToken.length < 50 || !metaAccessToken.startsWith("EAA")) {
      setIsFetchingAccounts(false);
      return;
    }
    
    // Debounce the API call
    tokenFetchTimeoutRef.current = setTimeout(async () => {
      setIsFetchingAccounts(true);
      setFetchAccountsError(null);
      
      try {
        const res = await fetch(`/api/meta/ad-accounts?accessToken=${encodeURIComponent(metaAccessToken)}`);
        if (!res.ok) {
          const error = await res.json();
          throw new Error(error.error || "Failed to fetch ad accounts");
        }
        const accounts = await res.json();
        setFetchedAdAccounts(accounts);
        
        // Only clear selection when successfully fetching new accounts
        // Auto-select if only one account, otherwise reset selection
        if (accounts.length === 1) {
          setMetaAdAccountId(accounts[0].id);
        } else if (accounts.length > 1) {
          setMetaAdAccountId("");
        }
      } catch (error) {
        console.error("Error fetching ad accounts:", error);
        setFetchAccountsError(error instanceof Error ? error.message : "Failed to fetch ad accounts");
        setFetchedAdAccounts([]);
        // Preserve metaAdAccountId for manual entry fallback
      } finally {
        setIsFetchingAccounts(false);
      }
    }, 500);
    
    return () => {
      if (tokenFetchTimeoutRef.current) {
        clearTimeout(tokenFetchTimeoutRef.current);
      }
    };
  }, [metaAccessToken]);
  
  // Subscribe to SSE for live sync updates
  const subscribeSyncUpdates = useCallback(() => {
    // Don't connect if no store ID
    if (!storeId) return;
    
    // Close any existing connection before opening new one
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    
    console.log('[sync] Subscribing to SSE updates for store:', storeId);
    const eventSource = new EventSource(`/api/shopify/sync-stream?storeId=${storeId}`);
    eventSourceRef.current = eventSource;
    
    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as SyncStatus;
        console.log('[sync] SSE update:', data.status, data.message);
        setSyncStatus(data);
        
        if (data.status === 'completed') {
          queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
          queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
          toast.success(`Synced ${data.newOrders} new orders, updated ${data.updatedOrders} existing orders`);
          setTimeout(() => {
            eventSource.close();
            eventSourceRef.current = null;
            // Clear sync status after a delay
            setTimeout(() => setSyncStatus(null), 3000);
          }, 2000);
        } else if (data.status === 'error') {
          toast.error(data.error || 'Sync failed');
          eventSource.close();
          eventSourceRef.current = null;
          setSyncStatus(null);
        }
      } catch (e) {
        console.error('Failed to parse sync status:', e);
      }
    };
    
    eventSource.onerror = (err) => {
      console.error('[sync] SSE error:', err);
      eventSource.close();
      eventSourceRef.current = null;
    };
  }, [storeId, queryClient]);
  
  // Cleanup SSE on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, []);

  // Handle OAuth callback - including sessionStorage fallback for non-popup flow
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const metaOAuthSuccess = params.get("meta_oauth_success");
    const shopifySuccess = params.get("success");
    const error = params.get("error");
    
    if (metaOAuthSuccess === "true") {
      // Try to get OAuth data from sessionStorage (fallback for non-popup flow)
      const storedData = sessionStorage.getItem('metaOAuthData');
      if (storedData) {
        try {
          const oauthData = JSON.parse(storedData);
          setPendingOAuthData(oauthData);
          // Auto-select if only one account
          if (oauthData.accounts?.length === 1) {
            setSelectedAdAccounts(new Set([oauthData.accounts[0].id]));
          }
          sessionStorage.removeItem('metaOAuthData');
          toast.success("Facebook connected! Select an ad account to continue.");
        } catch (e) {
          console.error("Failed to parse OAuth data from sessionStorage:", e);
          toast.error("Failed to complete Facebook connection. Please try again.");
        }
      }
      setShowAdAccountDialog(true);
      // Clean up URL
      window.history.replaceState({}, "", "/integrations");
    }
    
    if (shopifySuccess) {
      toast.success(decodeURIComponent(shopifySuccess.replace(/\+/g, ' ')));
      queryClient.invalidateQueries({ queryKey: ["shopifyAuth"] });
      window.history.replaceState({}, "", "/integrations");
    }
    
    if (error) {
      toast.error(decodeURIComponent(error.replace(/\+/g, ' ')));
      window.history.replaceState({}, "", "/integrations");
    }
  }, [location, queryClient]);

  const { data: currentUser } = useQuery({
    queryKey: ["currentUser"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return null;
      return res.json();
    },
  });

  const { data: shopifyAuth, isLoading } = useQuery({
    queryKey: ["shopifyAuth", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shopify/auth?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch Shopify auth status");
      return res.json();
    },
    enabled: !!storeId,
  });

  // Meta OAuth connection status
  const { data: metaConnection, isLoading: metaLoading, refetch: refetchMetaConnection } = useQuery({
    queryKey: ["metaConnection", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/meta/connection?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch Meta connection status");
      return res.json();
    },
    enabled: !!storeId,
    // Disable refetching while in optimistic mode to prevent flicker
    refetchInterval: metaOptimisticConnected ? false : undefined,
  });

  // Fetch last sync times for all sources
  const { data: syncTimes } = useQuery({
    queryKey: ["syncTimes", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/sync-times?storeId=${storeId}`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!storeId,
    staleTime: 30000,
  });
  
  // Cleanup polling interval on unmount
  useEffect(() => {
    return () => {
      if (metaPollIntervalRef.current) {
        clearInterval(metaPollIntervalRef.current);
        metaPollIntervalRef.current = null;
      }
    };
  }, []);

  // Note: We now receive OAuth data directly from the popup via postMessage
  // instead of fetching from API (avoids session cookie issues in production)

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          shopifyUrl,
          accessToken,
          apiKey,
          apiSecret,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect Shopify");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["shopifyAuth", storeId] });
      toast.success(data.message || "Shopify connected! Starting auto-sync...");
      setShopifyUrl("");
      setAccessToken("");
      setApiKey("");
      setApiSecret("");
      
      // Auto-start sync after successful connection
      setTimeout(() => {
        syncMutation.mutate();
      }, 500);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Shopify integration");
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      // Subscribe to SSE updates before starting sync
      subscribeSyncUpdates();
      
      const res = await fetch("/api/shopify/sync-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync orders");
      }
      return res.json();
    },
    onSuccess: (data) => {
      // SSE will handle the success notification and cache invalidation
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync orders");
    },
  });

  const disconnectShopifyMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shopify/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to disconnect Shopify");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shopifyAuth", storeId] });
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      toast.success("Shopify disconnected successfully");
      setIsShopifyEditing(false);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to disconnect Shopify");
    },
  });

  // Start Meta OAuth flow in popup window
  const startMetaOAuth = async () => {
    setIsStartingOAuth(true);
    try {
      const res = await fetch(`/api/meta/oauth/start?storeId=${storeId}`);
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to start OAuth");
      }
      const data = await res.json();
      
      // Open OAuth in popup window (Facebook blocks iframe OAuth)
      const width = 600;
      const height = 700;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;
      
      const popup = window.open(
        data.authUrl,
        'meta_oauth_popup',
        `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
      );
      
      if (!popup) {
        toast.error("Popup blocked! Please allow popups for this site and try again.");
        setIsStartingOAuth(false);
        return;
      }
      
      // Poll to check if popup was closed without completing OAuth
      const pollTimer = setInterval(() => {
        if (popup.closed) {
          clearInterval(pollTimer);
          setIsStartingOAuth(false);
        }
      }, 500);
      
    } catch (error: any) {
      toast.error(error.message || "Failed to start Meta OAuth");
      setIsStartingOAuth(false);
    }
  };
  
  // Auto-clear syncing state when real connection is confirmed
  useEffect(() => {
    if (isSyncingMeta && metaConnection?.connected) {
      // Real connection confirmed, clear syncing state and polling
      if (metaPollIntervalRef.current) {
        clearInterval(metaPollIntervalRef.current);
        metaPollIntervalRef.current = null;
      }
      setIsSyncingMeta(false);
      setMetaOptimisticConnected(false);
      setMetaSyncingMessage(null);
    }
  }, [isSyncingMeta, metaConnection?.connected]);
  
  // Listen for OAuth popup messages
  useEffect(() => {
    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.data?.type === 'META_OAUTH_SUCCESS' && event.data?.oauthData) {
        // OAuth complete - store data and open ad account selection dialog
        setIsStartingOAuth(false);
        const oauthData = event.data.oauthData;
        setPendingOAuthData(oauthData);
        // Auto-select if only one account
        if (oauthData.accounts?.length === 1) {
          setSelectedAdAccounts(new Set([oauthData.accounts[0].id]));
          toast.success("Facebook connected! Click 'Connect Account' to finish.");
        } else {
          toast.success("Facebook connected! Select ad account(s) to continue.");
        }
        setShowAdAccountDialog(true);
      } else if (event.data?.type === 'META_OAUTH_ERROR') {
        setIsStartingOAuth(false);
        const errorMsg = event.data.error || "Facebook connection failed";
        // Provide more helpful error messages
        if (errorMsg.includes("access_denied") || errorMsg.includes("user denied")) {
          toast.error("You cancelled the Facebook login. Please try again.");
        } else if (errorMsg.includes("No ad accounts")) {
          toast.error("No ad accounts found. Make sure you have access to a Meta Business Manager with ad accounts.");
        } else {
          toast.error(errorMsg);
        }
      }
    };
    
    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, []);

  // Complete OAuth by selecting ad accounts - accepts parameters directly to avoid closure issues
  type CompleteOAuthParams = {
    selectedIds: string[];
    oauthData: typeof pendingOAuthData;
  };
  
  const completeOAuthMutation = useMutation({
    mutationFn: async ({ selectedIds, oauthData }: CompleteOAuthParams) => {
      if (!oauthData) {
        throw new Error("OAuth data not available. Please try connecting again.");
      }
      if (!selectedIds.length) {
        throw new Error("Please select at least one ad account.");
      }
      
      // Get account details for selected IDs
      const selectedAccountDetails = oauthData.accounts?.filter((a) => selectedIds.includes(a.id)) || [];
      const primaryAccount = selectedAccountDetails[0];
      
      const res = await fetch("/api/meta/oauth/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          adAccountId: primaryAccount?.id,
          adAccountName: primaryAccount?.name || primaryAccount?.id,
          // Support multiple accounts
          adAccountIds: selectedIds,
          adAccounts: selectedAccountDetails,
          // Pass OAuth data directly (avoids session cookie issues in production)
          accessToken: oauthData.accessToken,
          tokenExpiry: oauthData.tokenExpiry,
          userId: oauthData.userId,
          userName: oauthData.userName,
          storeId: oauthData.storeId,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to complete OAuth");
      }
      return { ...await res.json(), accounts: selectedAccountDetails };
    },
    onMutate: async () => {
      // Show syncing state with warning - immediately show as connected
      setIsSyncingMeta(true);
      setMetaOptimisticConnected(true);
      setShowAdAccountDialog(false);
    },
    onSuccess: (data) => {
      toast.success("Meta Ads connected! Syncing ad spend data...");
      setMetaOptimisticConnected(true);
      // Clear selections
      setSelectedAdAccounts(new Set());
      setPendingOAuthData(null);
      
      // Clear any existing polling interval
      if (metaPollIntervalRef.current) {
        clearInterval(metaPollIntervalRef.current);
      }
      // Start polling for real connection data
      const pollForConnection = () => {
        queryClient.refetchQueries({ queryKey: ["metaConnection", storeId] });
      };
      // Poll every 2 seconds until the connection is confirmed
      metaPollIntervalRef.current = setInterval(pollForConnection, 2000);
      pollForConnection();
      
      // Stop polling after 60 seconds max
      setTimeout(() => {
        if (metaPollIntervalRef.current) {
          clearInterval(metaPollIntervalRef.current);
          metaPollIntervalRef.current = null;
        }
        setIsSyncingMeta(false);
      }, 60000);
    },
    onError: (error: any) => {
      setIsSyncingMeta(false);
      toast.error(error.message || "Failed to connect Meta Ads");
    },
  });

  // Disconnect Meta account
  const disconnectMetaMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/meta/connection?storeId=${storeId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to disconnect");
      }
      return res.json();
    },
    onSuccess: () => {
      // Reset optimistic state
      setMetaOptimisticConnected(false);
      setMetaSyncingMessage(null);
      queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
      toast.success("Meta Ads disconnected");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to disconnect Meta Ads");
    },
  });

  // Add another Meta account (without deleting existing)
  const addMetaAccountMutation = useMutation({
    mutationFn: async (data: { accessToken: string; adAccountId: string; adAccountName?: string }) => {
      const res = await fetch("/api/meta/add-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, ...data }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to add account");
      }
      return res.json();
    },
    onSuccess: (data) => {
      setMetaAccessToken("");
      setMetaAdAccountId("");
      setSelectedAdAccounts(new Set());
      setFetchedAdAccounts([]);
      setIsAddingMetaAccount(false);
      queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
      toast.success(data.message || "Account added!");
      // Refresh KPIs after sync
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      }, 5000);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to add account");
    },
  });

  // Disconnect a single Meta account
  const disconnectSingleAccountMutation = useMutation({
    mutationFn: async (adAccountId: string) => {
      const res = await fetch(`/api/meta/account/${encodeURIComponent(adAccountId)}?storeId=${storeId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to disconnect account");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success("Account removed");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to remove account");
    },
  });

  // Manual Meta connection
  const connectMetaManualMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await fetch("/api/meta/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect Meta Ads");
      }
      return res.json();
    },
    onSuccess: (data) => {
      setMetaAccessToken("");
      setMetaAdAccountId("");
      setSelectedAdAccounts(new Set());
      queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
      toast.success(data.message || "Meta Ads connected!");
      // Show syncing message while background sync runs
      setMetaSyncingMessage("Syncing ad spend history in background...");
      // Clear syncing message after 30 seconds (background sync continues)
      setTimeout(() => {
        setMetaSyncingMessage(null);
        queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
        queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      }, 30000);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Meta Ads");
    },
  });

  // Automatic Meta authentication with app secret
  const connectMetaAutoMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/auto-connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId,
          appSecret: metaAppSecret,
          appId: metaAppId,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to authenticate with Facebook");
      }
      return res.json();
    },
    onSuccess: (data) => {
      setMetaAppSecret("");
      setMetaAppId("");
      queryClient.invalidateQueries({ queryKey: ["metaConnection", storeId] });
      toast.success("Facebook auto-authenticated! Connected to Meta Ads");
      // Auto-sync after connection
      setTimeout(() => {
        fullHistorySyncMutation.mutate();
      }, 500);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to authenticate with Facebook");
    },
  });

  // Sync Meta ad spend (incremental - last 90 days)
  const metaSyncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/sync-spend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync ad spend");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["adSpend", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
      toast.success(data.message);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync ad spend");
    },
  });

  // Full historical sync - imports ALL ad spend (up to 37 months)
  const fullHistorySyncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/meta/sync-full-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync historical data");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["adSpend", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
      toast.success(`Synced ${data.totalDays} days of ad spend (₹${Number(data.totalSpend).toLocaleString('en-IN')})`);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync historical data");
    },
  });

  const isConnected = shopifyAuth?.isConnected;
  // Show connected if we have actual connection OR optimistic connected state (show syncing indicator)
  const isMetaConnected = (metaConnection?.connected || metaOptimisticConnected) && metaConnection?.connected !== false;
  
  // Toggle ad account selection
  const toggleAdAccountSelection = (accountId: string) => {
    setSelectedAdAccounts(prev => {
      const next = new Set(prev);
      if (next.has(accountId)) {
        next.delete(accountId);
      } else {
        next.add(accountId);
      }
      return next;
    });
  };

  // Sync All mutation
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const syncAllMutation = useMutation({
    mutationFn: async () => {
      setIsSyncingAll(true);
      const res = await fetch("/api/sync-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to sync");
      }
      return res.json();
    },
    onSuccess: (data) => {
      const results = data.results || {};
      const parts: string[] = [];
      if (results.shopifyOrders?.synced) parts.push(`${results.shopifyOrders.synced} orders`);
      if (results.shopifyProducts?.synced) parts.push(`${results.shopifyProducts.synced} products`);
      if (results.shiprocket?.synced) parts.push(`${results.shiprocket.synced} from Shiprocket`);
      if (results.delhivery?.synced) parts.push(`${results.delhivery.synced} from Delhivery`);
      if (results.expressfly?.synced) parts.push(`${results.expressfly.synced} from ExpressFly`);
      if (results.ithinklogistics?.synced) parts.push(`${results.ithinklogistics.synced} from iThink`);
      
      const message = parts.length > 0 ? `Synced: ${parts.join(", ")}` : "Sync complete";
      toast.success(message);
      
      if (results.errors?.length > 0) {
        results.errors.forEach((err: string) => toast.error(err));
      }
      
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      queryClient.invalidateQueries({ queryKey: ["products", storeId] });
      queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
      setIsSyncingAll(false);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync all");
      setIsSyncingAll(false);
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight font-display">Integrations</h2>
          <p className="text-[10px] text-muted-foreground">Connect external services.</p>
        </div>
        <div className="flex items-center gap-2">
          {syncTimes?.shopify && (
            <span className="text-[10px] text-muted-foreground hidden sm:inline">
              Last sync: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncAllMutation.mutate()}
            disabled={isSyncingAll}
            className="h-8 gap-1.5"
            data-testid="button-sync-all"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isSyncingAll && "animate-spin")} />
            <span>{isSyncingAll ? "Syncing..." : "Sync All"}</span>
          </Button>
        </div>
      </div>

      {/* Orders Section */}
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Orders</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {storeId && (
            <Card className={cn("shadow-sm", isConnected && !isShopifyEditing ? "bg-muted/30" : "")}>
        <CardHeader className="py-2 px-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-lg p-1 bg-[#95bf47] w-7 h-7 flex items-center justify-center">
                <svg className="w-5 h-5" viewBox="0 0 109 124" fill="none">
                  <path d="M95.6 23.9c-.1-.7-.7-1-1.1-1.1-.5-.1-9.3-.2-9.3-.2s-6.2-6-6.9-6.7c-.7-.7-2-.5-2.5-.3-.1 0-1.3.4-3.5 1.1-2.1-6-5.7-11.5-12.2-11.5h-.6C57.3 2.2 54.4.6 52 .6c-15.4 0-22.8 19.3-25.1 29.1-6 1.9-10.3 3.2-10.8 3.3-3.4 1-3.5 1.1-3.9 4.4C11.8 40.3 0 123.5 0 123.5l76.8 13.2 41.5-10.5S95.7 24.5 95.6 23.9zM67.3 19l-5.7 1.8c0-3-.4-7.4-1.8-11.1 4.5.9 6.7 5.9 7.5 9.3zm-9.5 2.9L46 25.5c1.8-6.9 5.2-10.3 8.2-11.6 1.2 2.9 1.6 7 1.6 8zm-8.4-10.3c.9 0 1.6.3 2.4.9-3.9 1.8-8.1 6.4-9.9 15.6l-9 2.8c2.5-8.4 8.4-19.3 16.5-19.3z" fill="#95BF47"/>
                  <path d="M94.5 22.8c-.5-.1-9.3-.2-9.3-.2s-6.2-6-6.9-6.7c-.3-.3-.6-.4-.9-.4l-5.8 118.9 41.5-10.5S95.7 24.5 95.6 23.9c-.1-.7-.7-1-1.1-1.1z" fill="#5E8E3E"/>
                  <path d="M59.6 41.9l-4.4 13.1s-3.9-2.1-8.6-2.1c-7 0-7.3 4.4-7.3 5.5 0 6 15.7 8.3 15.7 22.4 0 11.1-7 18.2-16.5 18.2-11.4 0-17.2-7.1-17.2-7.1l3-10s6 5.1 11.1 5.1c3.3 0 4.7-2.6 4.7-4.5 0-7.8-12.9-8.2-12.9-21.1 0-10.9 7.8-21.4 23.5-21.4 6.1-.1 9-.1 9-.1z" fill="#fff"/>
                </svg>
              </div>
              <div>
                <CardTitle className="text-sm">Shopify</CardTitle>
                <CardDescription className="text-[10px]">
                  {isConnected && !isShopifyEditing ? shopifyAuth?.shopifyUrl : "Import orders and products"}
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isLoading ? (
                <Loader className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : (
                <Badge variant={isConnected ? "secondary" : "outline"} className={`text-[10px] px-1.5 py-0.5 ${isConnected ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400" : ""}`}>
                  {isConnected ? <><CheckCircle className="w-2.5 h-2.5 mr-0.5" /> Connected</> : "Not Connected"}
                </Badge>
              )}
              {isConnected && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsShopifyEditing(!isShopifyEditing)}
                  className="h-6 px-2 text-[10px] gap-1"
                  data-testid="button-toggle-shopify-edit"
                >
                  {isShopifyEditing ? (
                    <>
                      <X className="w-3 h-3" />
                      Close
                    </>
                  ) : (
                    <>
                      <Edit className="w-3 h-3" />
                      Edit
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        
        <AnimatePresence>
          {(!isConnected || isShopifyEditing) && (
            <motion.div
              initial={isConnected ? { height: 0, opacity: 0 } : false}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <Separator />
              <CardContent className="pt-3 space-y-2 px-3">
                {!isConnected && (
                  <>
                    {/* One-Click OAuth Connect */}
                    <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950/30 dark:to-emerald-950/30 border border-green-200 dark:border-green-800 rounded-lg p-3">
                      <div className="flex items-start gap-3">
                        <div className="rounded-lg p-2 bg-green-100 dark:bg-green-900/50">
                          <Zap className="w-4 h-4 text-green-600 dark:text-green-400" />
                        </div>
                        <div className="flex-1">
                          <p className="text-xs font-semibold text-green-800 dark:text-green-200 mb-1">Quick Connect (Recommended)</p>
                          <p className="text-[10px] text-green-700 dark:text-green-300 mb-2">
                            Connect your store instantly with one click. No need to create custom apps or copy tokens.
                          </p>
                          <div className="flex items-center gap-2">
                            <Input
                              placeholder="yourstore.myshopify.com"
                              value={shopifyUrl}
                              onChange={(e) => setShopifyUrl(e.target.value)}
                              className="h-7 text-xs flex-1 max-w-[200px]"
                              data-testid="input-shopify-oauth-url"
                            />
                            <Button
                              size="sm"
                              className="h-7 text-xs gap-1 bg-green-600 hover:bg-green-700"
                              onClick={() => {
                                if (!shopifyUrl) {
                                  toast.error("Please enter your store URL");
                                  return;
                                }
                                const normalizedUrl = shopifyUrl.toLowerCase().trim().replace('https://', '').replace('http://', '').replace(/\/$/, '');
                                window.location.href = `/api/auth/shopify?shop=${encodeURIComponent(normalizedUrl)}&storeId=${storeId || ''}`;
                              }}
                              data-testid="button-oauth-connect"
                            >
                              <ShoppingCart className="w-3 h-3" />
                              Connect with Shopify
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Manual Token Connection - Only for users with permission */}
                    {currentUser?.canUseTokenConnection && (
                      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                        <div className="flex items-start gap-3">
                          <div className="rounded-lg p-2 bg-blue-100 dark:bg-blue-900/50">
                            <Key className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          </div>
                          <div className="flex-1">
                            <p className="text-xs font-semibold text-blue-800 dark:text-blue-200 mb-1">Manual Token Connection</p>
                            <p className="text-[10px] text-blue-700 dark:text-blue-300 mb-2">
                              Connect using your custom Shopify app access token.
                            </p>
                            <div className="grid gap-2">
                              <div className="grid gap-1">
                                <Label className="text-[10px]">Store URL</Label>
                                <Input
                                  placeholder="yourstore.myshopify.com"
                                  value={shopifyUrl}
                                  onChange={(e) => setShopifyUrl(e.target.value)}
                                  className="h-7 text-xs"
                                  data-testid="input-manual-shopify-url"
                                />
                              </div>
                              <div className="grid gap-1">
                                <Label className="text-[10px]">Access Token</Label>
                                <Input
                                  type="password"
                                  placeholder="shpua_..."
                                  value={accessToken}
                                  onChange={(e) => setAccessToken(e.target.value)}
                                  className="h-7 text-xs"
                                  data-testid="input-manual-access-token"
                                />
                              </div>
                              <Button
                                size="sm"
                                className="h-7 text-xs gap-1"
                                onClick={() => {
                                  if (!shopifyUrl?.trim() || !accessToken?.trim()) {
                                    toast.error("Please enter both store URL and access token");
                                    return;
                                  }
                                  connectMutation.mutate();
                                }}
                                disabled={connectMutation.isPending || !shopifyUrl?.trim() || !accessToken?.trim()}
                                data-testid="button-manual-connect"
                              >
                                {connectMutation.isPending ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <ShoppingCart className="w-3 h-3" />
                                )}
                                Connect with Token
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
                
                {isConnected && isShopifyEditing && (
                  <div className="space-y-2">
                    <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-2.5 flex gap-2">
                      <CheckCircle className="w-3.5 h-3.5 text-green-600 flex-shrink-0 mt-0.5" />
                      <div className="text-[10px] text-green-800 dark:text-green-200">
                        <p className="font-medium">Auto-sync enabled</p>
                        <p className="mt-0.5">Connected: <span className="font-mono">{shopifyAuth?.shopifyUrl}</span></p>
                      </div>
                    </div>
                    
                    {/* Reconnect Option - for refreshing permissions */}
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5">
                      <div className="flex items-start gap-2">
                        <RotateCw className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <p className="text-[10px] font-medium text-amber-800 dark:text-amber-200">Permission Issues?</p>
                          <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 mb-2">
                            If you're seeing "protected customer data" errors, reconnect to refresh permissions after updating your Shopify app settings.
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 text-[10px] gap-1 border-amber-300 text-amber-700 hover:bg-amber-100"
                            onClick={() => {
                              const storeUrl = shopifyAuth?.shopifyUrl;
                              if (!storeUrl) {
                                toast.error("Store URL not found. Please try disconnecting and reconnecting.");
                                return;
                              }
                              // Normalize URL same as primary connect flow
                              const normalizedUrl = storeUrl.toLowerCase().trim().replace('https://', '').replace('http://', '').replace(/\/$/, '');
                              if (!normalizedUrl.includes('.myshopify.com')) {
                                toast.error("Invalid store URL format. Please disconnect and reconnect your store.");
                                return;
                              }
                              window.location.href = `/api/auth/shopify?shop=${encodeURIComponent(normalizedUrl)}&storeId=${storeId || ''}&force=true`;
                            }}
                            data-testid="button-reconnect-shopify"
                          >
                            <RotateCw className="w-3 h-3" />
                            Reconnect to Refresh Permissions
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Live Sync Progress */}
                <AnimatePresence>
                  {syncStatus && (syncStatus.status === 'fetching' || syncStatus.status === 'syncing' || syncStatus.status === 'completed') && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {syncStatus.status === 'completed' ? (
                            <CheckCircle className="w-4 h-4 text-green-600" />
                          ) : (
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                            >
                              <RefreshCw className="w-4 h-4 text-blue-600" />
                            </motion.div>
                          )}
                          <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
                            {syncStatus.message}
                          </span>
                        </div>
                        {syncStatus.status !== 'completed' && (
                          <span className="text-[10px] text-blue-600 dark:text-blue-400">
                            {syncStatus.totalOrders > 0 
                              ? `${syncStatus.processedOrders} / ${syncStatus.totalOrders}`
                              : `${syncStatus.processedOrders} orders`
                            }
                          </span>
                        )}
                      </div>
                      
                      {syncStatus.totalOrders > 0 ? (
                        <Progress 
                          value={(syncStatus.processedOrders / syncStatus.totalOrders) * 100} 
                          className="h-1.5"
                        />
                      ) : syncStatus.status === 'syncing' && (
                        <div className="flex items-center gap-2 text-[10px] text-blue-600 dark:text-blue-400">
                          <span>{syncStatus.newOrders} new, {syncStatus.updatedOrders} updated</span>
                          <span className="animate-pulse">• Live</span>
                        </div>
                      )}
                      
                      {syncStatus.status === 'completed' && (
                        <div className="flex items-center gap-3 text-[10px] text-green-700 dark:text-green-300">
                          <div className="flex items-center gap-1">
                            <Package className="w-3 h-3" />
                            <span>{syncStatus.newOrders} new</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <RefreshCw className="w-3 h-3" />
                            <span>{syncStatus.updatedOrders} updated</span>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Edit form - only when connected, editing, and has token permission */}
                {isConnected && isShopifyEditing && currentUser?.canUseTokenConnection && (
                  <div className="grid gap-2">
                    <div className="grid gap-1">
                      <Label htmlFor="shopify-url" className="text-xs">Store URL</Label>
                      <Input
                        id="shopify-url"
                        placeholder="mystore.myshopify.com"
                        value={shopifyUrl}
                        onChange={(e) => setShopifyUrl(e.target.value)}
                        data-testid="input-shopify-url"
                        className="h-7 text-xs"
                      />
                    </div>

                    <div className="grid gap-1">
                      <Label htmlFor="access-token" className="text-xs">Access Token</Label>
                      <Input
                        id="access-token"
                        type="password"
                        placeholder="••••••••••••"
                        value={accessToken}
                        onChange={(e) => setAccessToken(e.target.value)}
                        data-testid="input-access-token"
                        className="h-7 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="grid gap-1">
                        <Label htmlFor="api-key" className="text-xs">API Key</Label>
                        <Input
                          id="api-key"
                          type="password"
                          placeholder="••••••••"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          data-testid="input-api-key"
                          className="h-7 text-xs"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="api-secret" className="text-xs">API Secret</Label>
                        <Input
                          id="api-secret"
                          type="password"
                          placeholder="••••••••"
                          value={apiSecret}
                          onChange={(e) => setApiSecret(e.target.value)}
                          data-testid="input-api-secret"
                          className="h-7 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
              <CardFooter className="bg-muted/50 px-4 py-2 flex justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  {isConnected && (
                    <>
                      {syncTimes?.shopify && (
                        <span className="text-[9px] text-muted-foreground">
                          Last: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
                        </span>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => syncMutation.mutate()}
                        disabled={syncMutation.isPending || !!(syncStatus && syncStatus.status !== 'idle' && syncStatus.status !== 'completed' && syncStatus.status !== 'error')}
                        className="gap-1 h-6 text-[10px] px-2"
                        data-testid="button-sync"
                      >
                        <RefreshCw className={`w-3 h-3 ${(syncMutation.isPending || syncStatus?.status === 'fetching' || syncStatus?.status === 'syncing') ? "animate-spin" : ""}`} />
                        {(syncMutation.isPending || syncStatus?.status === 'fetching' || syncStatus?.status === 'syncing') ? "Syncing..." : "Sync"}
                      </Button>
                    </>
                  )}
                </div>
                <div className="flex gap-2">
                  {isConnected && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        if (confirm("Are you sure you want to disconnect Shopify? This will not delete your orders.")) {
                          disconnectShopifyMutation.mutate();
                        }
                      }}
                      disabled={disconnectShopifyMutation.isPending}
                      data-testid="button-disconnect-shopify"
                      className="h-6 text-[10px] px-2"
                    >
                      {disconnectShopifyMutation.isPending ? "..." : "Disconnect"}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setShopifyUrl("");
                      setAccessToken("");
                      setApiKey("");
                      setApiSecret("");
                      if (isShopifyEditing) setIsShopifyEditing(false);
                    }}
                    disabled={connectMutation.isPending}
                    data-testid="button-cancel"
                    className="h-6 text-[10px] px-2"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      connectMutation.mutate();
                      if (isShopifyEditing) setIsShopifyEditing(false);
                    }}
                    disabled={!shopifyUrl || !accessToken || !apiKey || !apiSecret || connectMutation.isPending}
                    data-testid="button-connect"
                    className="h-6 text-[10px] px-2"
                  >
                    {connectMutation.isPending ? "..." : isConnected ? "Update" : "Connect"}
                  </Button>
                </div>
              </CardFooter>
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Collapsed state sync button */}
        {isConnected && !isShopifyEditing && (
          <CardFooter className="bg-muted/30 px-3 py-1.5 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                Auto-sync: 5 min
              </Badge>
              {syncTimes?.shopify && (
                <span className="text-[9px] text-muted-foreground">
                  Last: {formatDistanceToNow(new Date(syncTimes.shopify), { addSuffix: true })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {syncStatus?.status === 'completed' && (
                <span className="text-[9px] text-muted-foreground">
                  {syncStatus.newOrders} new, {syncStatus.updatedOrders} updated
                </span>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending || !!(syncStatus && syncStatus.status !== 'idle' && syncStatus.status !== 'completed' && syncStatus.status !== 'error')}
                className="gap-1 h-5 text-[9px] px-1.5"
                data-testid="button-sync-collapsed"
              >
                <RefreshCw className={`w-2.5 h-2.5 ${(syncMutation.isPending || syncStatus?.status === 'fetching' || syncStatus?.status === 'syncing') ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </CardFooter>
        )}
      </Card>
          )}
        </div>
      </div>

      {/* Marketing Section */}
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Marketing</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Meta Ads Integration */}
          <Card className="shadow-sm" data-testid="card-meta-integration">
        <CardHeader className="py-2 px-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-[#0a66c2] p-1 w-7 h-7 flex items-center justify-center">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="white">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
              </div>
              <div>
                <CardTitle className="text-sm">Meta Ads</CardTitle>
                <CardDescription className="text-[10px]">Track advertising costs</CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {metaLoading ? (
                <Loader className="w-4 h-4 animate-spin text-muted-foreground" />
              ) : isSyncingMeta ? (
                <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                  <Loader className="w-2.5 h-2.5 animate-spin" />
                  Syncing...
                </Badge>
              ) : isMetaConnected ? (
                <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                  <CheckCircle className="w-2.5 h-2.5" />
                  Connected
                </Badge>
              ) : (
                <Badge variant="secondary" className="gap-0.5 text-[10px] px-1.5 py-0.5">
                  <AlertCircle className="w-2.5 h-2.5" />
                  Not Connected
                </Badge>
              )}
              {isMetaConnected && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsMetaEditing(!isMetaEditing)}
                  className="h-6 px-2 text-[10px] gap-1"
                  data-testid="button-toggle-meta-edit"
                >
                  {isMetaEditing ? (
                    <>
                      <X className="w-3 h-3" />
                      Close
                    </>
                  ) : (
                    <>
                      <Edit className="w-3 h-3" />
                      Edit
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <AnimatePresence>
          {(!isMetaConnected || isMetaEditing) && (
            <motion.div
              initial={isMetaConnected ? { height: 0, opacity: 0 } : false}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
        <CardContent className="space-y-2 px-3 pb-3">
          <Separator />

          {isMetaConnected ? (
            <div className="space-y-3">
              {/* Syncing Banner - Show during sync */}
              {isSyncingMeta && (
                <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Loader className="w-4 h-4 animate-spin text-blue-600" />
                    <span className="text-sm font-medium text-blue-800 dark:text-blue-200">
                      Syncing Meta Ads Data...
                    </span>
                  </div>
                  <p className="text-[10px] text-blue-700 dark:text-blue-300">
                    Your account is connected. Fetching ad spend history in the background.
                  </p>
                </div>
              )}

              <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-600" />
                    <span className="text-sm font-medium text-green-800 dark:text-green-200">
                      Connected to Meta Ads
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => disconnectMetaMutation.mutate()}
                    disabled={disconnectMetaMutation.isPending || isSyncingMeta}
                    className="h-6 px-2 text-[9px] text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20"
                    data-testid="button-disconnect-meta"
                  >
                    <LogOut className="w-3 h-3 mr-1" />
                    Disconnect
                  </Button>
                </div>
                
                {/* Show account details or loading state */}
                {isSyncingMeta || metaSyncingMessage ? (
                  <div className="mt-2 p-2 bg-white dark:bg-gray-900 rounded border border-gray-200 dark:border-gray-800 text-center">
                    <div className="flex items-center justify-center gap-2 text-[10px] text-gray-600 dark:text-gray-300">
                      <Loader className="w-3 h-3 animate-spin" />
                      <span>Loading account details...</span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    <div className="p-2 bg-white dark:bg-gray-900 rounded border border-green-100 dark:border-green-900/50">
                      <div className="text-[10px] text-green-700 dark:text-green-300 space-y-0.5">
                        {metaConnection?.allAccounts && metaConnection.allAccounts.length > 0 ? (
                          <>
                            <p className="font-medium mb-2">{metaConnection.allAccounts.length} account{metaConnection.allAccounts.length !== 1 ? 's' : ''} connected</p>
                            <div className="space-y-1.5">
                              {metaConnection.allAccounts.map((account: any) => (
                                <div key={account.id} className="flex items-center justify-between gap-2 p-1.5 rounded bg-green-50/50 dark:bg-green-900/20">
                                  <span className="font-mono text-[9px] text-green-600 dark:text-green-400 truncate">
                                    {account.name || account.id}
                                  </span>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => disconnectSingleAccountMutation.mutate(account.id)}
                                    disabled={disconnectSingleAccountMutation.isPending}
                                    className="h-5 w-5 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                    data-testid={`button-disconnect-account-${account.id}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </>
                        ) : (
                          <>
                            {metaConnection?.metaUserName && (
                              <p className="font-medium">{metaConnection.metaUserName}</p>
                            )}
                            <p className="font-mono text-[9px]">{metaConnection?.adAccountName || metaConnection?.adAccountId}</p>
                          </>
                        )}
                        {metaConnection?.tokenExpiresAt && (
                          <p className={metaConnection.isExpired ? "text-red-600 text-[9px]" : "text-[9px]"}>
                            Expires: {new Date(metaConnection.tokenExpiresAt).toLocaleDateString()}
                            {metaConnection.isExpired && " (Expired)"}
                          </p>
                        )}
                      </div>
                    </div>
                    
                    {/* Add Another Account Button */}
                    {!isAddingMetaAccount && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsAddingMetaAccount(true)}
                        className="w-full h-7 text-[10px] gap-1 border-dashed"
                        data-testid="button-add-another-meta-account"
                      >
                        <Plus className="w-3 h-3" />
                        Add Another Account
                      </Button>
                    )}
                    
                    {/* Add Account Form */}
                    {isAddingMetaAccount && (
                      <div className="p-3 border rounded-lg bg-muted/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-medium">Add Another Ad Account</h4>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setIsAddingMetaAccount(false);
                              setMetaAccessToken("");
                              setMetaAdAccountId("");
                              setFetchedAdAccounts([]);
                              setSelectedAdAccounts(new Set());
                            }}
                            className="h-5 w-5 p-0"
                          >
                            <X className="w-3 h-3" />
                          </Button>
                        </div>
                        
                        <div className="space-y-2">
                          <Label htmlFor="add-meta-token" className="text-[10px]">Access Token</Label>
                          <Input
                            id="add-meta-token"
                            type="password"
                            placeholder="Paste your access token (EAA...)"
                            value={metaAccessToken}
                            onChange={(e) => setMetaAccessToken(e.target.value)}
                            className="h-8 text-xs font-mono"
                            data-testid="input-add-meta-token"
                          />
                        </div>
                        
                        {isFetchingAccounts && (
                          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                            <Loader className="w-3 h-3 animate-spin" />
                            <span>Finding ad accounts...</span>
                          </div>
                        )}
                        
                        {fetchedAdAccounts.length > 0 && (
                          <div className="space-y-2">
                            <Label className="text-[10px]">Select Account</Label>
                            <Select value={metaAdAccountId} onValueChange={setMetaAdAccountId}>
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Choose an account" />
                              </SelectTrigger>
                              <SelectContent>
                                {fetchedAdAccounts.map((account) => (
                                  <SelectItem key={account.id} value={account.id} className="text-xs">
                                    {account.name} ({account.currency})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        
                        <Button
                          onClick={() => {
                            const account = fetchedAdAccounts.find(a => a.id === metaAdAccountId);
                            addMetaAccountMutation.mutate({
                              accessToken: metaAccessToken,
                              adAccountId: metaAdAccountId,
                              adAccountName: account?.name,
                            });
                          }}
                          disabled={!metaAccessToken || !metaAdAccountId || addMetaAccountMutation.isPending}
                          className="w-full h-8 text-xs gap-1"
                          data-testid="button-submit-add-account"
                        >
                          {addMetaAccountMutation.isPending ? (
                            <>
                              <Loader className="w-3 h-3 animate-spin" />
                              Adding...
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              Add Account
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              <p className="text-[10px] text-muted-foreground">Ad spend is automatically synced and distributed across orders by date.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Detailed Instructions */}
              <div className="space-y-2">
                {/* Step 1: Developer Signup */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">1</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Create a Meta Developer Account</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-muted/50 border rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="text-muted-foreground mb-2">If you don't have a Meta developer account:</p>
                      <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                        <li>Go to <a href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">developers.facebook.com <ExternalLink className="w-2.5 h-2.5" /></a></li>
                        <li>Click "Get Started" or log in with your Facebook account</li>
                        <li>Complete the registration process</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {/* Step 2: Create App */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">2</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Create a Meta App</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-muted/50 border rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="text-muted-foreground mb-2">Create an app to get your App ID and Secret:</p>
                      <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                        <li>Go to <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">My Apps <ExternalLink className="w-2.5 h-2.5" /></a></li>
                        <li>Click "Create App"</li>
                        <li>Choose app type: <span className="font-medium">Business</span></li>
                        <li>Fill in app name (e.g., "Storevix" or your store name) and contact email</li>
                        <li>Click "Create App"</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {/* Step 3: Add Ads Management */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">3</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Add Ads Management to Your App</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-muted/50 border rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="text-muted-foreground mb-2">Enable Ads Management capabilities:</p>
                      <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                        <li>In your app dashboard, click "+ Add Product"</li>
                        <li>Find "Ads Manager" and click "Set Up"</li>
                        <li>Complete the setup wizard</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {/* Step 4: Generate Token */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">4</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Generate Your Access Token</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-muted/50 border rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="text-muted-foreground mb-2">Get your access token from Graph API Explorer:</p>
                      <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                        <li>Go to <a href="https://developers.facebook.com/tools/explorer" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">Graph API Explorer <ExternalLink className="w-2.5 h-2.5" /></a></li>
                        <li>Select your app from the top dropdown</li>
                        <li>Click "Add Permission" → Search for "ads_read"</li>
                        <li>Check the "ads_read" checkbox</li>
                        <li>Click "Generate Access Token"</li>
                        <li>Authorize the permissions when prompted</li>
                        <li>Copy the generated token (starts with "EAA")</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {/* Step 5: Extend Token */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">5</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Extend Token to 60 Days</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="font-medium text-blue-900 dark:text-blue-200 mb-2">Recommended: Extend your token to 60 days (tokens expire after a few hours by default):</p>
                      <ol className="list-decimal list-inside space-y-1 text-blue-800 dark:text-blue-300">
                        <li>Go to <a href="https://developers.facebook.com/tools/debug/accesstoken" target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1">Access Token Debugger <ExternalLink className="w-2.5 h-2.5" /></a></li>
                        <li>Paste your access token in the input field</li>
                        <li>Click "Extend Access Token"</li>
                        <li>Copy the new extended token</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                {/* Step 6: Connect in Storevix */}
                <Collapsible>
                  <CollapsibleTrigger className="flex items-center gap-2 text-left w-full">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-bold">6</span>
                    <h4 className="text-xs font-semibold text-foreground flex-1">Paste Token & Select Ad Accounts</h4>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2">
                    <div className="bg-muted/50 border rounded-lg p-3 space-y-2 text-[10px] ml-6">
                      <p className="text-muted-foreground mb-2">Connect your ad accounts to Storevix:</p>
                      <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                        <li>Paste your token below in the "Access Token" field</li>
                        <li>Your ad accounts will load automatically</li>
                        <li><span className="font-medium">Select multiple accounts</span> if you manage multiple ad accounts</li>
                        <li>Click "Connect" button</li>
                        <li>Storevix will sync ad spend from all selected accounts</li>
                      </ol>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>

              {/* Manual Entry Form */}
              <div className="space-y-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="meta-access-token" className="text-xs">Access Token</Label>
                  <Input
                    id="meta-access-token"
                    type="password"
                    placeholder="EAAxxxxxxx..."
                    value={metaAccessToken}
                    onChange={(e) => setMetaAccessToken(e.target.value)}
                    className="h-8 text-xs font-mono"
                    data-testid="input-meta-access-token"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs">Ad Account(s)</Label>
                  {isFetchingAccounts ? (
                    <div className="flex items-center gap-2 h-8 px-3 border rounded-md bg-muted/50">
                      <Loader className="w-3 h-3 animate-spin text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">Loading ad accounts...</span>
                    </div>
                  ) : fetchAccountsError ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 h-8 px-3 border border-destructive/50 rounded-md bg-destructive/10">
                        <AlertTriangle className="w-3 h-3 text-destructive" />
                        <span className="text-xs text-destructive">{fetchAccountsError}</span>
                      </div>
                      <Input
                        id="meta-ad-account-id"
                        placeholder="act_123456789 (enter manually)"
                        value={metaAdAccountId}
                        onChange={(e) => setMetaAdAccountId(e.target.value)}
                        className="h-8 text-xs font-mono"
                        data-testid="input-meta-ad-account-id-fallback"
                      />
                    </div>
                  ) : fetchedAdAccounts.length > 0 ? (
                    <ScrollArea className="h-[150px] border rounded-md p-2 bg-muted/30">
                      <div className="space-y-1.5">
                        {fetchedAdAccounts.map((account) => (
                          <div
                            key={account.id}
                            className={cn(
                              "flex items-center gap-2 p-2 rounded cursor-pointer transition-colors",
                              selectedAdAccounts.has(account.id) 
                                ? "bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800" 
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                            )}
                            onClick={() => toggleAdAccountSelection(account.id)}
                            data-testid={`checkbox-meta-account-${account.id}`}
                          >
                            <Checkbox
                              checked={selectedAdAccounts.has(account.id)}
                              onCheckedChange={() => toggleAdAccountSelection(account.id)}
                              className="data-[state=checked]:bg-blue-500 data-[state=checked]:border-blue-500"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium truncate">{account.name}</p>
                              <p className="text-[9px] text-muted-foreground font-mono">{account.id} ({account.currency})</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  ) : metaAccessToken ? (
                    <div className="flex items-center gap-2 h-8 px-3 border rounded-md bg-muted/50">
                      <span className="text-xs text-muted-foreground">Enter a valid access token to see available ad accounts</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 h-8 px-3 border rounded-md bg-muted/50">
                      <span className="text-xs text-muted-foreground">Enter access token first</span>
                    </div>
                  )}
                  {fetchedAdAccounts.length > 0 && (
                    <p className="text-[9px] text-muted-foreground flex items-center gap-1">
                      <CheckCircle className="w-2.5 h-2.5 text-green-500" />
                      Found {fetchedAdAccounts.length} ad account{fetchedAdAccounts.length !== 1 ? 's' : ''} • {selectedAdAccounts.size} selected
                    </p>
                  )}
                </div>
                
                <Button
                  onClick={() => {
                    if (selectedAdAccounts.size > 0) {
                      // Multi-select mode: pass all selected accounts
                      const selectedAccountIds = Array.from(selectedAdAccounts);
                      const selectedAccountDetails = fetchedAdAccounts.filter(a => selectedAccountIds.includes(a.id));
                      const primaryAccount = selectedAccountDetails[0];
                      
                      connectMetaManualMutation.mutate({
                        storeId,
                        accessToken: metaAccessToken,
                        adAccountId: primaryAccount?.id || metaAdAccountId,
                        adAccountIds: selectedAccountIds,
                        adAccounts: selectedAccountDetails,
                      });
                    } else if (metaAdAccountId) {
                      // Fallback mode: single account entry
                      connectMetaManualMutation.mutate({
                        storeId,
                        accessToken: metaAccessToken,
                        adAccountId: metaAdAccountId,
                      });
                    }
                  }}
                  disabled={!metaAccessToken || (selectedAdAccounts.size === 0 && !metaAdAccountId) || connectMetaManualMutation.isPending}
                  className="w-full h-9 gap-2"
                  data-testid="button-connect-meta-manual"
                >
                  {connectMetaManualMutation.isPending ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin" />
                      Validating & Connecting...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      {selectedAdAccounts.size > 0 ? `Connect ${selectedAdAccounts.size} Account${selectedAdAccounts.size > 1 ? 's' : ''}` : 'Connect Meta Ads'}
                    </>
                  )}
                </Button>
              </div>

              <p className="text-[9px] text-muted-foreground text-center">
                Your access token is securely stored and only used to read ad spend data.
              </p>
            </div>
          )}
        </CardContent>

        <CardFooter className="bg-muted/50 px-4 py-2 flex justify-between flex-wrap gap-2">
          <div className="flex gap-2 items-center">
            {isMetaConnected && (
              <>
                {syncTimes?.meta && (
                  <span className="text-[9px] text-muted-foreground">
                    Last: {formatDistanceToNow(new Date(syncTimes.meta), { addSuffix: true })}
                  </span>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => metaSyncMutation.mutate()}
                  disabled={metaSyncMutation.isPending || fullHistorySyncMutation.isPending}
                  className="gap-1 h-6 text-[10px] px-2"
                  data-testid="button-sync-meta"
                >
                  <RefreshCw className={`w-3 h-3 ${metaSyncMutation.isPending ? "animate-spin" : ""}`} />
                  {metaSyncMutation.isPending ? "Syncing..." : "Sync Recent"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fullHistorySyncMutation.mutate()}
                  disabled={fullHistorySyncMutation.isPending || metaSyncMutation.isPending}
                  className="gap-1 h-6 text-[10px] px-2 bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-950/60"
                  data-testid="button-sync-full-history"
                >
                  <Zap className={`w-3 h-3 ${fullHistorySyncMutation.isPending ? "animate-pulse" : ""}`} />
                  {fullHistorySyncMutation.isPending ? "Importing..." : "Sync All History"}
                </Button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            {isMetaConnected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => disconnectMetaMutation.mutate()}
                disabled={disconnectMetaMutation.isPending}
                className="gap-1 h-6 text-[10px] px-2 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20"
                data-testid="button-disconnect-meta"
              >
                <LogOut className="w-3 h-3" />
                Disconnect
              </Button>
            )}
            {metaConnection?.isExpired && (
              <Button
                size="sm"
                onClick={() => {
                  disconnectMetaMutation.mutate();
                  toast.info("Please reconnect with a new access token");
                }}
                disabled={disconnectMetaMutation.isPending}
                className="gap-1 h-6 text-[10px] px-2"
                data-testid="button-reconnect-meta"
              >
                <RefreshCw className="w-3 h-3" />
                Update Token
              </Button>
            )}
          </div>
        </CardFooter>
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Collapsed state - show when connected and not editing */}
        {isMetaConnected && !isMetaEditing && (
          <CardFooter className="bg-muted/30 px-3 py-1.5 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                Auto-sync: 5 min
              </Badge>
              {syncTimes?.meta && (
                <span className="text-[9px] text-muted-foreground">
                  Last: {formatDistanceToNow(new Date(syncTimes.meta), { addSuffix: true })}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[9px] text-muted-foreground">
                {metaConnection?.allAccounts?.length || 1} account{(metaConnection?.allAccounts?.length || 1) !== 1 ? 's' : ''}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => metaSyncMutation.mutate()}
                disabled={metaSyncMutation.isPending || fullHistorySyncMutation.isPending}
                className="gap-1 h-5 text-[9px] px-1.5"
                data-testid="button-sync-meta-collapsed"
              >
                <RefreshCw className={`w-2.5 h-2.5 ${metaSyncMutation.isPending ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </CardFooter>
        )}
          </Card>
        </div>
      </div>

      {/* Shipping Section */}
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Shipping</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {storeId && <ShiprocketCard storeId={storeId} lastSynced={syncTimes?.shiprocket} />}
          {storeId && <ExpressflyCard storeId={storeId} lastSynced={syncTimes?.expressfly} />}
          {storeId && <DelhiveryCard storeId={storeId} lastSynced={syncTimes?.delhivery} />}
          {storeId && <IThinkLogisticsCard storeId={storeId} lastSynced={syncTimes?.ithink} />}
          {storeId && <ShippingWebhookCard storeId={storeId} />}
        </div>
      </div>

      {/* Settings Section */}
      <div>
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Settings</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {storeId && <CostSettingsCard storeId={storeId} />}
        </div>
      </div>

      {/* Ad Account Selection Dialog */}
      <Dialog open={showAdAccountDialog} onOpenChange={(open) => {
        setShowAdAccountDialog(open);
        if (!open) {
          setPendingOAuthData(null);
          setSelectedAdAccounts(new Set());
        }
      }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-500" />
              Facebook Connected
            </DialogTitle>
            <DialogDescription>
              {pendingOAuthData?.userName && (
                <span>Welcome, <strong>{pendingOAuthData.userName}</strong>! </span>
              )}
              Select the ad account(s) you want to sync. You can select multiple accounts.
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-4">
            {!pendingOAuthData ? (
              <div className="text-center py-8 space-y-3">
                <AlertCircle className="w-10 h-10 mx-auto text-yellow-500" />
                <p className="text-sm text-muted-foreground">
                  OAuth session expired or not found.
                </p>
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setShowAdAccountDialog(false);
                    setTimeout(() => startMetaOAuth(), 100);
                  }}
                  className="mt-2"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Try Again
                </Button>
              </div>
            ) : pendingOAuthData.accounts?.length ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm">Ad Accounts ({pendingOAuthData.accounts.length})</Label>
                  <span className="text-xs text-muted-foreground">
                    {selectedAdAccounts.size} selected
                  </span>
                </div>
                <ScrollArea className="h-[300px] border rounded-lg p-2">
                  <div className="space-y-1">
                    {pendingOAuthData.accounts.map((account) => (
                      <div
                        key={account.id}
                        className={cn(
                          "flex items-center gap-3 p-2 rounded-md cursor-pointer transition-colors",
                          selectedAdAccounts.has(account.id) 
                            ? "bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800" 
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                        )}
                        onClick={() => toggleAdAccountSelection(account.id)}
                        data-testid={`checkbox-account-${account.id}`}
                      >
                        <Checkbox
                          checked={selectedAdAccounts.has(account.id)}
                          onCheckedChange={() => toggleAdAccountSelection(account.id)}
                          className="data-[state=checked]:bg-blue-500 data-[state=checked]:border-blue-500"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{account.name}</p>
                          <p className="text-[10px] text-muted-foreground font-mono">{account.id}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            ) : (
              <div className="text-center py-8 space-y-3">
                <AlertCircle className="w-10 h-10 mx-auto text-red-500" />
                <p className="text-sm text-muted-foreground">
                  No ad accounts found. Make sure you have access to at least one Meta ad account in Business Manager.
                </p>
                <p className="text-xs text-muted-foreground">
                  Need help? <a href="https://business.facebook.com/settings/ad-accounts" target="_blank" rel="noopener" className="text-blue-500 hover:underline">Check your ad accounts here</a>
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowAdAccountDialog(false);
                setPendingOAuthData(null);
                setSelectedAdAccounts(new Set());
              }}
            >
              {pendingOAuthData?.accounts?.length ? 'Cancel' : 'Close'}
            </Button>
            {pendingOAuthData?.accounts?.length ? (
              <Button
                onClick={() => completeOAuthMutation.mutate({
                  selectedIds: Array.from(selectedAdAccounts),
                  oauthData: pendingOAuthData,
                })}
                disabled={selectedAdAccounts.size === 0 || completeOAuthMutation.isPending}
                data-testid="button-complete-oauth"
              >
                {completeOAuthMutation.isPending ? (
                  <Loader className="w-4 h-4 animate-spin mr-2" />
                ) : null}
                Connect {selectedAdAccounts.size > 1 ? `${selectedAdAccounts.size} Accounts` : 'Account'}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Shiprocket Integration Card
function ShiprocketCard({ storeId, lastSynced }: { storeId: number; lastSynced?: string }) {
  const queryClient = useQueryClient();
  const [showToken, setShowToken] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [activeTab, setActiveTab] = useState<"api" | "webhook">("api");

  const { data: shiprocketStatus, isLoading: statusLoading } = useQuery({
    queryKey: ["/api/shiprocket/status", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shiprocket/status?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const { data: webhookConfig, isLoading } = useQuery({
    queryKey: ["/api/shipping-webhook/config", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shipping-webhook/config?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch webhook config");
      return res.json();
    },
    enabled: !!storeId,
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shiprocket/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, email, password }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Shiprocket connected successfully!");
      setEmail("");
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/shiprocket/status", storeId] });
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Shiprocket");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shiprocket/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to disconnect");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Shiprocket disconnected");
      queryClient.invalidateQueries({ queryKey: ["/api/shiprocket/status", storeId] });
    },
  });

  const [isSyncing, setIsSyncing] = useState(false);
  
  const startBackgroundSync = () => {
    setIsSyncing(true);
    toast.info("Syncing in background...", { duration: 2000 });
    
    fetch("/api/shiprocket/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId }),
    })
      .then(res => res.json())
      .then(data => {
        setIsSyncing(false);
        if (data.synced > 0) {
          toast.success(`Synced ${data.synced} orders from Shiprocket`);
          queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
          queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
        } else {
          toast.info("No new status updates found");
        }
      })
      .catch(() => {
        setIsSyncing(false);
        toast.error("Sync failed");
      });
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  if (isLoading || statusLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const isConnected = shiprocketStatus?.connected;

  return (
    <Card className="shadow-sm">
      <Collapsible>
        <CardHeader className="py-2 px-3">
          <CollapsibleTrigger className="w-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg p-0.5 bg-white border overflow-hidden w-7 h-7 flex items-center justify-center">
                  <img src="/shiprocket-logo.png" alt="Shiprocket" className="w-6 h-6" />
                </div>
                <div className="text-left">
                  <CardTitle className="text-sm">Shiprocket</CardTitle>
                  <CardDescription className="text-[10px]">
                    Auto-sync delivery status
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConnected ? (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                    <CheckCircle className="w-2.5 h-2.5 mr-0.5" /> Connected
                  </Badge>
                ) : webhookConfig?.isEnabled ? (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 bg-yellow-100 text-yellow-700 hover:bg-yellow-100 dark:bg-yellow-900/30 dark:text-yellow-400">
                    Webhook Only
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
                    Not Setup
                  </Badge>
                )}
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="space-y-4 pt-2">
            {/* Tab selector */}
            <div className="flex gap-2 p-1 bg-muted/50 rounded-lg">
              <button
                onClick={() => setActiveTab("api")}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                  activeTab === "api" 
                    ? "bg-white dark:bg-slate-800 shadow-sm text-purple-600" 
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                API Connection (Recommended)
              </button>
              <button
                onClick={() => setActiveTab("webhook")}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md transition-colors ${
                  activeTab === "webhook" 
                    ? "bg-white dark:bg-slate-800 shadow-sm text-purple-600" 
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Webhook Setup
              </button>
            </div>

            {activeTab === "api" && (
              <div className="space-y-4">
                {isConnected ? (
                  <div className="space-y-3">
                    <div className="p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle className="w-4 h-4 text-green-600" />
                        <span className="text-sm font-medium text-green-700 dark:text-green-300">Connected to Shiprocket</span>
                      </div>
                      <p className="text-xs text-green-600 dark:text-green-400">
                        Email: {shiprocketStatus?.email}
                      </p>
                      {shiprocketStatus?.expiresAt && (
                        <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                          Token expires: {new Date(shiprocketStatus.expiresAt).toLocaleDateString()}
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Button
                        onClick={startBackgroundSync}
                        disabled={isSyncing}
                        className="flex-1 gap-2"
                        data-testid="button-sync-shiprocket"
                      >
                        {isSyncing ? (
                          <Loader className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        {isSyncing ? "Syncing..." : "Sync Tracking Status"}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => disconnectMutation.mutate()}
                        disabled={disconnectMutation.isPending}
                        data-testid="button-disconnect-shiprocket"
                      >
                        Disconnect
                      </Button>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                        Auto-sync: 5 min
                      </Badge>
                      {lastSynced && (
                        <span className="text-[10px] text-muted-foreground">
                          Last: {formatDistanceToNow(new Date(lastSynced), { addSuffix: true })}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="p-3 bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 rounded-lg">
                      <p className="text-xs text-purple-800 dark:text-purple-200">
                        <span className="font-medium">API Connection is recommended.</span> We'll pull tracking updates directly from Shiprocket - no webhook setup needed!
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs">Shiprocket API Email</Label>
                        <Input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="your-api-user@email.com"
                          className="mt-1"
                          data-testid="input-shiprocket-email"
                        />
                        <p className="text-[10px] text-muted-foreground mt-1">
                          Create an API user in Shiprocket: Settings → API → Create API User
                        </p>
                      </div>

                      <div>
                        <Label className="text-xs">Shiprocket API Password</Label>
                        <div className="relative mt-1">
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Your API password"
                            className="pr-10"
                            data-testid="input-shiprocket-password"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </Button>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          Password is only used once to get a token. We don't store it.
                        </p>
                      </div>

                      <Button
                        onClick={() => connectMutation.mutate()}
                        disabled={!email || !password || connectMutation.isPending}
                        className="w-full gap-2"
                        data-testid="button-connect-shiprocket"
                      >
                        {connectMutation.isPending ? (
                          <Loader className="w-4 h-4 animate-spin" />
                        ) : (
                          <Link2 className="w-4 h-4" />
                        )}
                        Connect Shiprocket
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "webhook" && (
              <div className="space-y-4">
                <div className="p-4 bg-gradient-to-r from-purple-50 to-pink-50 dark:from-purple-900/20 dark:to-pink-900/20 rounded-lg space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center text-sm font-bold text-purple-600 shrink-0">
                      1
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-medium mb-2">Copy this URL and paste in Shiprocket's "URL" field</p>
                      <div className="flex gap-2">
                        <Input
                          value={webhookConfig?.shiprocketUrl || ""}
                          readOnly
                          className="text-[11px] font-mono bg-white dark:bg-slate-900 h-9 flex-1"
                          data-testid="input-shiprocket-url"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 px-3 gap-1.5 bg-white dark:bg-slate-900"
                          onClick={() => copyToClipboard(webhookConfig?.shiprocketUrl || "", "URL")}
                          data-testid="button-copy-shiprocket-url"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center text-sm font-bold text-purple-600 shrink-0">
                      2
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-medium mb-2">Copy this Token for authentication</p>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Input
                            value={showToken ? (webhookConfig?.token || "") : "••••••••••••••••••••••••"}
                            readOnly
                            className="text-[11px] font-mono bg-white dark:bg-slate-900 h-9 pr-10"
                            data-testid="input-shiprocket-token"
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
                            onClick={() => setShowToken(!showToken)}
                          >
                            {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </Button>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 px-3 gap-1.5 bg-white dark:bg-slate-900"
                          onClick={() => copyToClipboard(webhookConfig?.token || "", "Token")}
                          data-testid="button-copy-shiprocket-token"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-yellow-600 dark:text-yellow-400 mt-0.5 shrink-0" />
                    <div className="text-[10px] text-yellow-800 dark:text-yellow-200">
                      <p className="font-medium">Webhook can be tricky</p>
                      <p className="mt-1">If webhook setup doesn't work, use the API Connection tab instead - it's more reliable!</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
              <div>
                <Label className="text-xs font-medium">Status Mapping</Label>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Shiprocket statuses auto-convert to: Delivered, RTO, In Transit
                </p>
              </div>
              <Badge variant="outline" className="text-[10px]">
                Auto-mapped
              </Badge>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// ExpressFly Integration Card
function ExpressflyCard({ storeId, lastSynced }: { storeId: number; lastSynced?: string }) {
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);

  const { data: expressflyStatus, isLoading: statusLoading } = useQuery({
    queryKey: ["/api/expressfly/status", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/expressfly/status?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/expressfly/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, email, password }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("ExpressFly connected successfully!");
      setEmail("");
      setPassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/expressfly/status", storeId] });
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect ExpressFly");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/expressfly/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to disconnect");
      return res.json();
    },
    onSuccess: () => {
      toast.success("ExpressFly disconnected");
      queryClient.invalidateQueries({ queryKey: ["/api/expressfly/status", storeId] });
    },
  });

  const startBackgroundSync = () => {
    setIsSyncing(true);
    toast.info("Syncing in background...", { duration: 2000 });
    
    fetch("/api/expressfly/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId }),
    })
      .then(res => res.json())
      .then(data => {
        setIsSyncing(false);
        if (data.synced > 0) {
          toast.success(`Synced ${data.synced} orders from ExpressFly`);
          queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
          queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
        } else {
          toast.info("No new status updates found");
        }
      })
      .catch(() => {
        setIsSyncing(false);
        toast.error("Sync failed");
      });
  };

  if (statusLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const isConnected = expressflyStatus?.connected;

  return (
    <Card className="shadow-sm">
      <Collapsible>
        <CardHeader className="py-2 px-3">
          <CollapsibleTrigger className="w-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-orange-500 p-1 w-7 h-7 flex items-center justify-center">
                  <Truck className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <CardTitle className="text-sm">ExpressFly</CardTitle>
                  <CardDescription className="text-[10px]">Auto-sync delivery status</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConnected ? (
                  <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                    <CheckCircle className="w-2.5 h-2.5" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-0.5 text-[10px] px-1.5 py-0.5">
                    <AlertCircle className="w-2.5 h-2.5" />
                    Not Connected
                  </Badge>
                )}
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="px-3 pb-3 space-y-3">
            <Separator />

            {isConnected ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      <span className="text-sm font-medium text-green-800 dark:text-green-200">Connected</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectMutation.mutate()}
                      disabled={disconnectMutation.isPending}
                      className="h-6 px-2 text-[10px] text-red-600 hover:text-red-700 hover:bg-red-50"
                      data-testid="button-disconnect-expressfly"
                    >
                      <LogOut className="w-3 h-3 mr-1" />
                      Disconnect
                    </Button>
                  </div>
                  <p className="text-[10px] text-green-700 dark:text-green-300 mt-1">
                    Account: {expressflyStatus?.email}
                  </p>
                  {expressflyStatus?.expiresAt && (
                    <p className="text-[10px] text-green-600 dark:text-green-400 mt-0.5">
                      Token expires: {new Date(expressflyStatus.expiresAt).toLocaleDateString()}
                    </p>
                  )}
                </div>

                <Button
                  onClick={startBackgroundSync}
                  disabled={isSyncing}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-sync-expressfly"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? "Syncing..." : "Sync Tracking Status"}
                </Button>
                <div className="flex items-center justify-center gap-2">
                  <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                    Auto-sync: 5 min
                  </Badge>
                  {lastSynced && (
                    <span className="text-[10px] text-muted-foreground">
                      Last: {formatDistanceToNow(new Date(lastSynced), { addSuffix: true })}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="expressfly-email" className="text-xs">Email</Label>
                  <Input
                    id="expressfly-email"
                    type="email"
                    placeholder="your@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-8 text-xs"
                    data-testid="input-expressfly-email"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="expressfly-password" className="text-xs">Password</Label>
                  <div className="relative">
                    <Input
                      id="expressfly-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Your ExpressFly password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-8 text-xs pr-8"
                      data-testid="input-expressfly-password"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-8 w-8 p-0"
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </Button>
                  </div>
                </div>

                <Button
                  onClick={() => connectMutation.mutate()}
                  disabled={!email || !password || connectMutation.isPending}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-connect-expressfly"
                >
                  {connectMutation.isPending ? (
                    <Loader className="w-3 h-3 animate-spin" />
                  ) : (
                    <Link2 className="w-3 h-3" />
                  )}
                  {connectMutation.isPending ? "Connecting..." : "Connect ExpressFly"}
                </Button>

                <p className="text-[9px] text-muted-foreground text-center">
                  Use your ExpressFly login credentials
                </p>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// Delhivery Integration Card
function DelhiveryCard({ storeId, lastSynced }: { storeId: number; lastSynced?: string }) {
  const queryClient = useQueryClient();
  const [apiToken, setApiToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const { data: delhiveryStatus, isLoading: statusLoading } = useQuery({
    queryKey: ["/api/delhivery/status", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/delhivery/status?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/delhivery/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, apiToken }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Delhivery connected successfully!");
      setApiToken("");
      queryClient.invalidateQueries({ queryKey: ["/api/delhivery/status", storeId] });
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect Delhivery");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/delhivery/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to disconnect");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Delhivery disconnected");
      queryClient.invalidateQueries({ queryKey: ["/api/delhivery/status", storeId] });
    },
  });

  const startBackgroundSync = () => {
    setIsSyncing(true);
    toast.info("Syncing in background...", { duration: 2000 });
    
    fetch("/api/delhivery/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId }),
    })
      .then(res => res.json())
      .then(data => {
        setIsSyncing(false);
        if (data.synced > 0) {
          toast.success(`Synced ${data.synced} orders from Delhivery`);
          queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
          queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
        } else {
          toast.info("No new status updates found");
        }
      })
      .catch(() => {
        setIsSyncing(false);
        toast.error("Sync failed");
      });
  };

  if (statusLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const isConnected = delhiveryStatus?.connected;

  return (
    <Card className="shadow-sm">
      <Collapsible>
        <CardHeader className="py-2 px-3">
          <CollapsibleTrigger className="w-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-red-500 p-1 w-7 h-7 flex items-center justify-center">
                  <Truck className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <CardTitle className="text-sm">Delhivery</CardTitle>
                  <CardDescription className="text-[10px]">Auto-sync delivery status</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConnected ? (
                  <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                    <CheckCircle className="w-2.5 h-2.5" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-0.5 text-[10px] px-1.5 py-0.5">
                    <AlertCircle className="w-2.5 h-2.5" />
                    Not Connected
                  </Badge>
                )}
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="px-3 pb-3 space-y-3">
            <Separator />

            {isConnected ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      <span className="text-sm font-medium text-green-800 dark:text-green-200">Connected</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectMutation.mutate()}
                      disabled={disconnectMutation.isPending}
                      className="h-6 px-2 text-[10px] text-red-600 hover:text-red-700 hover:bg-red-50"
                      data-testid="button-disconnect-delhivery"
                    >
                      <LogOut className="w-3 h-3 mr-1" />
                      Disconnect
                    </Button>
                  </div>
                  <p className="text-[10px] text-green-700 dark:text-green-300 mt-1">
                    API Token configured
                  </p>
                </div>

                <Button
                  onClick={startBackgroundSync}
                  disabled={isSyncing}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-sync-delhivery"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? "Syncing..." : "Sync Tracking Status"}
                </Button>
                <div className="flex items-center justify-center gap-2">
                  <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                    Auto-sync: 5 min
                  </Badge>
                  {lastSynced && (
                    <span className="text-[10px] text-muted-foreground">
                      Last: {formatDistanceToNow(new Date(lastSynced), { addSuffix: true })}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="delhivery-token" className="text-xs">API Token</Label>
                  <div className="relative">
                    <Input
                      id="delhivery-token"
                      type={showToken ? "text" : "password"}
                      placeholder="Your Delhivery API Token"
                      value={apiToken}
                      onChange={(e) => setApiToken(e.target.value)}
                      className="h-8 text-xs pr-8"
                      data-testid="input-delhivery-token"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-8 w-8 p-0"
                      onClick={() => setShowToken(!showToken)}
                    >
                      {showToken ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </Button>
                  </div>
                </div>

                <Button
                  onClick={() => connectMutation.mutate()}
                  disabled={!apiToken || connectMutation.isPending}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-connect-delhivery"
                >
                  {connectMutation.isPending ? (
                    <Loader className="w-3 h-3 animate-spin" />
                  ) : (
                    <Link2 className="w-3 h-3" />
                  )}
                  {connectMutation.isPending ? "Connecting..." : "Connect Delhivery"}
                </Button>

                <p className="text-[9px] text-muted-foreground text-center">
                  Get your API token from Delhivery One portal
                </p>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// iThinkLogistics Integration Card
function IThinkLogisticsCard({ storeId, lastSynced }: { storeId: number; lastSynced?: string }) {
  const queryClient = useQueryClient();
  const [accessToken, setAccessToken] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const { data: ithinkStatus, isLoading: statusLoading } = useQuery({
    queryKey: ["/api/ithinklogistics/status", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/ithinklogistics/status?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!storeId,
  });

  const connectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/ithinklogistics/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, accessToken, secretKey }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Failed to connect");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("iThinkLogistics connected successfully!");
      setAccessToken("");
      setSecretKey("");
      queryClient.invalidateQueries({ queryKey: ["/api/ithinklogistics/status", storeId] });
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to connect iThinkLogistics");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/ithinklogistics/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to disconnect");
      return res.json();
    },
    onSuccess: () => {
      toast.success("iThinkLogistics disconnected");
      queryClient.invalidateQueries({ queryKey: ["/api/ithinklogistics/status", storeId] });
    },
  });

  const startBackgroundSync = () => {
    setIsSyncing(true);
    toast.info("Syncing in background...", { duration: 2000 });
    
    fetch("/api/ithinklogistics/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId }),
    })
      .then(res => res.json())
      .then(data => {
        setIsSyncing(false);
        if (data.synced > 0) {
          toast.success(`Synced ${data.synced} orders from iThinkLogistics`);
          queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
          queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
          queryClient.invalidateQueries({ queryKey: ["syncTimes", storeId] });
        } else {
          toast.info("No new status updates found");
        }
      })
      .catch(() => {
        setIsSyncing(false);
        toast.error("Sync failed");
      });
  };

  if (statusLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  const isConnected = ithinkStatus?.connected;

  return (
    <Card className="shadow-sm">
      <Collapsible>
        <CardHeader className="py-2 px-3">
          <CollapsibleTrigger className="w-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-blue-600 p-1 w-7 h-7 flex items-center justify-center">
                  <Truck className="w-4 h-4 text-white" />
                </div>
                <div className="text-left">
                  <CardTitle className="text-sm">iThinkLogistics</CardTitle>
                  <CardDescription className="text-[10px]">Multi-carrier tracking aggregator</CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConnected ? (
                  <Badge className="bg-green-500/10 text-green-500 border-green-500/20 gap-0.5 text-[10px] px-1.5 py-0.5">
                    <CheckCircle className="w-2.5 h-2.5" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-0.5 text-[10px] px-1.5 py-0.5">
                    <AlertCircle className="w-2.5 h-2.5" />
                    Not Connected
                  </Badge>
                )}
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="px-3 pb-3 space-y-3">
            <Separator />

            {isConnected ? (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      <span className="text-sm font-medium text-green-800 dark:text-green-200">Connected</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => disconnectMutation.mutate()}
                      disabled={disconnectMutation.isPending}
                      className="h-6 px-2 text-[10px] text-red-600 hover:text-red-700 hover:bg-red-50"
                      data-testid="button-disconnect-ithinklogistics"
                    >
                      <LogOut className="w-3 h-3 mr-1" />
                      Disconnect
                    </Button>
                  </div>
                  <p className="text-[10px] text-green-700 dark:text-green-300 mt-1">
                    Credentials configured
                  </p>
                </div>

                <Button
                  onClick={startBackgroundSync}
                  disabled={isSyncing}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-sync-ithinklogistics"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  {isSyncing ? "Syncing..." : "Sync Tracking Status"}
                </Button>
                <div className="flex items-center justify-center gap-2">
                  <Badge variant="outline" className="text-[8px] px-1.5 py-0 bg-green-50 text-green-600 border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-700">
                    Auto-sync: 5 min
                  </Badge>
                  {lastSynced && (
                    <span className="text-[10px] text-muted-foreground">
                      Last: {formatDistanceToNow(new Date(lastSynced), { addSuffix: true })}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="ithink-token" className="text-xs">Access Token</Label>
                  <div className="relative">
                    <Input
                      id="ithink-token"
                      type={showToken ? "text" : "password"}
                      placeholder="Your Access Token"
                      value={accessToken}
                      onChange={(e) => setAccessToken(e.target.value)}
                      className="h-8 text-xs pr-8"
                      data-testid="input-ithink-token"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-8 w-8 p-0"
                      onClick={() => setShowToken(!showToken)}
                    >
                      {showToken ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ithink-secret" className="text-xs">Secret Key</Label>
                  <div className="relative">
                    <Input
                      id="ithink-secret"
                      type={showSecret ? "text" : "password"}
                      placeholder="Your Secret Key"
                      value={secretKey}
                      onChange={(e) => setSecretKey(e.target.value)}
                      className="h-8 text-xs pr-8"
                      data-testid="input-ithink-secret"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-8 w-8 p-0"
                      onClick={() => setShowSecret(!showSecret)}
                    >
                      {showSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </Button>
                  </div>
                </div>

                <Button
                  onClick={() => connectMutation.mutate()}
                  disabled={!accessToken || !secretKey || connectMutation.isPending}
                  className="w-full h-8 text-xs gap-2"
                  data-testid="button-connect-ithinklogistics"
                >
                  {connectMutation.isPending ? (
                    <Loader className="w-3 h-3 animate-spin" />
                  ) : (
                    <Link2 className="w-3 h-3" />
                  )}
                  {connectMutation.isPending ? "Connecting..." : "Connect iThinkLogistics"}
                </Button>

                <p className="text-[9px] text-muted-foreground text-center">
                  Get credentials from iThinkLogistics team
                </p>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// Shipping Webhook Card Component (for other partners)
function ShippingWebhookCard({ storeId }: { storeId: number }) {
  const queryClient = useQueryClient();
  const [showSecret, setShowSecret] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [testPayload, setTestPayload] = useState('{\n  "order_number": "1001",\n  "status": "Delivered",\n  "awb": "AWB123456"\n}');
  const [showTestDialog, setShowTestDialog] = useState(false);

  const { data: webhookConfig, isLoading } = useQuery({
    queryKey: ["/api/shipping-webhook/config", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shipping-webhook/config?storeId=${storeId}`);
      if (!res.ok) throw new Error("Failed to fetch webhook config");
      return res.json();
    },
    enabled: !!storeId,
  });

  const { data: webhookLogs } = useQuery({
    queryKey: ["/api/shipping-webhook/logs", storeId],
    queryFn: async () => {
      const res = await fetch(`/api/shipping-webhook/logs?storeId=${storeId}&limit=20`);
      if (!res.ok) throw new Error("Failed to fetch logs");
      return res.json();
    },
    enabled: !!storeId && showLogs,
  });

  const toggleMutation = useMutation({
    mutationFn: async (isEnabled: boolean) => {
      const res = await fetch("/api/shipping-webhook/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, isEnabled }),
      });
      if (!res.ok) throw new Error("Failed to update config");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shipping-webhook/config", storeId] });
      toast.success("Webhook settings updated");
    },
    onError: (error) => {
      toast.error(error.message || "Failed to update settings");
    },
  });

  const regenerateKeyMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/shipping-webhook/regenerate-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId }),
      });
      if (!res.ok) throw new Error("Failed to regenerate key");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/shipping-webhook/config", storeId] });
      toast.success("Webhook URL regenerated - update your shipping partner settings");
    },
    onError: (error) => {
      toast.error(error.message || "Failed to regenerate key");
    },
  });

  const testWebhookMutation = useMutation({
    mutationFn: async (payload: object) => {
      const res = await fetch("/api/shipping-webhook/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, payload }),
      });
      if (!res.ok) throw new Error("Test failed");
      return res.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        toast.success(data.message || "Test successful!");
        queryClient.invalidateQueries({ queryKey: ["/api/shipping-webhook/logs", storeId] });
      } else {
        toast.error(data.message || "Test failed");
      }
    },
    onError: (error) => {
      toast.error(error.message || "Test failed");
    },
  });

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className="shadow-sm">
        <Collapsible>
          <CardHeader className="py-2 px-3">
            <CollapsibleTrigger className="w-full">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg p-1.5 bg-gradient-to-br from-orange-500 to-red-500 w-7 h-7 flex items-center justify-center">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="white">
                      <path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9l1.96 2.5H17V9.5h2.5zm-1.5 9c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/>
                    </svg>
                  </div>
                  <div className="text-left">
                    <CardTitle className="text-sm">Other Shipping Partners</CardTitle>
                    <CardDescription className="text-[10px]">
                      BlueDart, DTDC, Ecom Express, etc.
                    </CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {webhookConfig?.isEnabled ? (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                      <CheckCircle className="w-2.5 h-2.5 mr-0.5" /> Ready
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
                      Not Setup
                    </Badge>
                  )}
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>
            </CollapsibleTrigger>
          </CardHeader>

          <CollapsibleContent>
            <CardContent className="space-y-4 pt-2">
              {/* Universal Webhook URL */}
              <div className="p-3 bg-muted/50 rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Webhook URL (includes secret key)</Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1.5 text-[10px] gap-1"
                    onClick={() => copyToClipboard(webhookConfig?.webhookUrl || "", "Webhook URL")}
                    data-testid="button-copy-webhook-url"
                  >
                    <Copy className="w-2.5 h-2.5" />
                    Copy
                  </Button>
                </div>
                <Input
                  value={webhookConfig?.webhookUrl || ""}
                  readOnly
                  className="text-[11px] font-mono bg-background h-8"
                  data-testid="input-webhook-url"
                />
                <p className="text-[10px] text-muted-foreground">
                  Use this URL for shipping partners that don't have a separate token field (BlueDart, DTDC, Ecom Express, etc.)
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-muted/30 rounded-lg">
                  <Label className="text-xs">Supported Fields</Label>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    order_number, awb/tracking_number, status
                  </p>
                </div>
                <div className="p-3 bg-muted/30 rounded-lg">
                  <Label className="text-xs">Auto-Mapped Statuses</Label>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Delivered, RTO, In Transit, NDR, Cancelled
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
                <div>
                  <Label className="text-xs">Webhook Status</Label>
                  <p className="text-[10px] text-muted-foreground">
                    {webhookConfig?.isEnabled ? "Receiving updates from shipping partners" : "Not receiving updates"}
                  </p>
                </div>
                <Button
                  variant={webhookConfig?.isEnabled ? "destructive" : "default"}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => toggleMutation.mutate(!webhookConfig?.isEnabled)}
                  disabled={toggleMutation.isPending}
                  data-testid="button-toggle-webhook"
                >
                  {toggleMutation.isPending ? (
                    <Loader className="w-3 h-3 animate-spin" />
                  ) : webhookConfig?.isEnabled ? "Disable" : "Enable"}
                </Button>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs gap-1"
                  onClick={() => setShowTestDialog(true)}
                  data-testid="button-test-webhook"
                >
                  <TestTube className="w-3 h-3" />
                  Test Webhook
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs gap-1"
                  onClick={() => setShowLogs(!showLogs)}
                  data-testid="button-view-logs"
                >
                  <History className="w-3 h-3" />
                  {showLogs ? "Hide Logs" : "View Logs"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1 text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                  onClick={() => {
                    if (confirm("Regenerating the URL will invalidate the current one. You'll need to update your shipping partner settings. Continue?")) {
                      regenerateKeyMutation.mutate();
                    }
                  }}
                  disabled={regenerateKeyMutation.isPending}
                  data-testid="button-regenerate-key"
                >
                  {regenerateKeyMutation.isPending ? (
                    <Loader className="w-3 h-3 animate-spin" />
                  ) : (
                    <RotateCw className="w-3 h-3" />
                  )}
                  Regenerate URL
                </Button>
              </div>

              {showLogs && webhookLogs?.logs && (
                <div className="border rounded-lg">
                  <div className="p-2 bg-muted/50 border-b">
                    <Label className="text-xs">Recent Webhook Activity</Label>
                  </div>
                  <ScrollArea className="h-48">
                    {webhookLogs.logs.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No webhook activity yet
                      </div>
                    ) : (
                      <div className="divide-y">
                        {webhookLogs.logs.map((log: any) => (
                          <div key={log.id} className="p-2 text-xs">
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-medium">{log.orderNumber || log.awb || "Unknown"}</span>
                              {log.success ? (
                                <Badge className="bg-green-100 text-green-700 text-[10px] h-5">
                                  <CheckCircle className="w-2.5 h-2.5 mr-0.5" />
                                  {log.statusMapped}
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="text-[10px] h-5">
                                  <AlertCircle className="w-2.5 h-2.5 mr-0.5" />
                                  Failed
                                </Badge>
                              )}
                            </div>
                            <div className="text-muted-foreground text-[10px] flex justify-between">
                              <span>{log.source || "Unknown source"}</span>
                              <span>{new Date(log.createdAt).toLocaleString()}</span>
                            </div>
                            {!log.success && log.errorMessage && (
                              <div className="mt-1 text-[10px] text-red-600 dark:text-red-400">
                                {log.errorMessage}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <Dialog open={showTestDialog} onOpenChange={setShowTestDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TestTube className="w-5 h-5" />
              Test Webhook
            </DialogTitle>
            <DialogDescription>
              Send a test payload to verify your webhook is working correctly.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-xs">Test Payload (JSON)</Label>
              <textarea
                value={testPayload}
                onChange={(e) => setTestPayload(e.target.value)}
                className="w-full h-32 mt-2 p-3 text-xs font-mono border rounded-lg bg-muted/30 resize-none"
                placeholder='{ "order_number": "1001", "status": "Delivered" }'
                data-testid="textarea-test-payload"
              />
            </div>
            <div className="text-[10px] text-muted-foreground">
              <p className="font-medium mb-1">Example payloads:</p>
              <ul className="space-y-1 list-disc list-inside">
                <li>Shiprocket: {`{ "awb": "...", "current_status": "Delivered" }`}</li>
                <li>Delhivery: {`{ "waybill": "...", "status": "DLVD" }`}</li>
                <li>Generic: {`{ "order_number": "...", "status": "RTO" }`}</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTestDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                try {
                  const payload = JSON.parse(testPayload);
                  testWebhookMutation.mutate(payload);
                  setShowTestDialog(false);
                } catch {
                  toast.error("Invalid JSON payload");
                }
              }}
              disabled={testWebhookMutation.isPending}
              data-testid="button-send-test"
            >
              {testWebhookMutation.isPending ? (
                <Loader className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <Play className="w-4 h-4 mr-2" />
              )}
              Send Test
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Cost Settings Card Component
function CostSettingsCard({ storeId }: { storeId: number }) {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [shippingCost, setShippingCost] = useState("100");
  const [fallbackCogs, setFallbackCogs] = useState("30");
  const [fallbackCogsType, setFallbackCogsType] = useState("percentage");
  const [manualAdSpend, setManualAdSpend] = useState("500");

  const { data: settings, isLoading } = useQuery({
    queryKey: ["costSettings", storeId],
    queryFn: () => fetchCostSettings(storeId),
    enabled: !!storeId,
  });

  useEffect(() => {
    if (settings) {
      setShippingCost(settings.fixedShippingCost || "100");
      setFallbackCogs(settings.fallbackCogs || "30");
      setFallbackCogsType(settings.fallbackCogsType || "percentage");
      setManualAdSpend(settings.manualAdSpend || "500");
    }
  }, [settings]);

  const handleCancel = () => {
    // Reset to saved values
    if (settings) {
      setShippingCost(settings.fixedShippingCost || "100");
      setFallbackCogs(settings.fallbackCogs || "30");
      setFallbackCogsType(settings.fallbackCogsType || "percentage");
      setManualAdSpend(settings.manualAdSpend || "500");
    }
    setIsEditing(false);
  };

  const updateMutation = useMutation({
    mutationFn: (data: any) => updateCostSettings(storeId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["costSettings", storeId] });
      toast.success("Settings saved! Recalculating orders...");
      setIsEditing(false);
      // Auto-trigger recalculation after saving
      syncMutation.mutate();
    },
    onError: (error: any) => {
      toast.error(`Failed to save settings: ${error.message || 'Unknown error'}`);
    }
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/cost-settings/sync?storeId=${storeId}`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to sync orders");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
      queryClient.invalidateQueries({ queryKey: ["kpis", storeId] });
      toast.success(`Synced ${data.count} orders with current settings!`);
    },
    onError: (error) => {
      toast.error(`Failed to sync: ${error.message}`);
    }
  });

  const handleSave = () => {
    updateMutation.mutate({
      fixedShippingCost: shippingCost,
      fallbackCogs,
      fallbackCogsType,
      manualAdSpend,
    });
  };

  const isConfigured = settings && (
    settings.fixedShippingCost !== "100" || 
    settings.fallbackCogs !== "30" || 
    settings.manualAdSpend !== "500"
  );

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6 flex items-center justify-center">
          <Loader className="w-5 h-5 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm">
      <Collapsible defaultOpen={!isConfigured}>
        <CardHeader className="py-2 px-3">
          <CollapsibleTrigger className="w-full">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="rounded-lg p-1.5 bg-gradient-to-br from-blue-500 to-blue-600 w-7 h-7 flex items-center justify-center">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 3h12M6 8h12"/>
                    <path d="M6 3v3c0 4.5 3.5 8 8 8"/>
                    <path d="M14 14l-8 7"/>
                  </svg>
                </div>
                <div className="text-left">
                  <CardTitle className="text-sm">Cost Settings</CardTitle>
                  <CardDescription className="text-[10px]">
                    Shipping, COGS & ad spend defaults
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isConfigured ? (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                    <CheckCircle className="w-2.5 h-2.5 mr-0.5" /> Configured
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
                    Using Defaults
                  </Badge>
                )}
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="space-y-4 pt-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="p-3 bg-muted/30 rounded-lg space-y-2">
                <Label className="text-xs font-medium">Fixed Shipping Cost (₹)</Label>
                <Input 
                  type="number" 
                  value={shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                  className="h-8 text-sm"
                  disabled={!isEditing}
                  data-testid="input-shipping-cost"
                />
                <p className="text-[10px] text-muted-foreground">Deducted from Delivered/RTO orders</p>
              </div>

              <div className="p-3 bg-muted/30 rounded-lg space-y-2">
                <Label className="text-xs font-medium">Ad Spend Per Order (₹)</Label>
                <Input 
                  type="number" 
                  value={manualAdSpend}
                  onChange={(e) => setManualAdSpend(e.target.value)}
                  className="h-8 text-sm"
                  disabled={!isEditing}
                  data-testid="input-manual-ad-spend"
                />
                <p className="text-[10px] text-muted-foreground">Used when Meta Ads not connected</p>
              </div>
            </div>

            <div className="p-3 bg-muted/30 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">Fallback COGS</Label>
                <Select value={fallbackCogsType} onValueChange={setFallbackCogsType} disabled={!isEditing}>
                  <SelectTrigger className="h-7 text-xs w-[180px]" data-testid="select-cogs-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage of Price</SelectItem>
                    <SelectItem value="fixed">Average Product Cost (₹)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Input 
                type="number" 
                value={fallbackCogs}
                onChange={(e) => setFallbackCogs(e.target.value)}
                className="h-8 text-sm"
                disabled={!isEditing}
                data-testid="input-fallback-cogs"
              />
              <p className="text-[10px] text-muted-foreground">
                {fallbackCogsType === "percentage" 
                  ? `COGS = ${fallbackCogs}% of selling price when product COGS is 0` 
                  : `Average ₹${fallbackCogs} cost applied when product COGS is 0`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {isEditing ? (
                <>
                  <Button onClick={handleCancel} variant="outline" size="sm" className="h-7 text-xs gap-1" data-testid="button-cancel-cost-settings">
                    Cancel
                  </Button>
                  <Button onClick={handleSave} disabled={updateMutation.isPending || syncMutation.isPending} size="sm" className="h-7 text-xs gap-1" data-testid="button-save-cost-settings">
                    {(updateMutation.isPending || syncMutation.isPending) ? (
                      <>
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        {updateMutation.isPending ? "Saving..." : "Recalculating..."}
                      </>
                    ) : (
                      <>
                        <Save className="h-3 w-3" />
                        Save & Recalculate
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <Button onClick={() => setIsEditing(true)} variant="outline" size="sm" className="h-7 text-xs gap-1" data-testid="button-edit-cost-settings">
                  <Edit className="h-3 w-3" />
                  Edit Settings
                </Button>
              )}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
