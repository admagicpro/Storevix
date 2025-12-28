import { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShoppingBag, PartyPopper, DollarSign, X, Bell, CheckCircle, RefreshCw } from "lucide-react";
import { formatIndianNumber } from "@/lib/formatters";
import { useQueryClient } from "@tanstack/react-query";

interface OrderNotification {
  id: string;
  type: "new_order" | "order_delivered" | "order_updated" | "order_cancelled" | "orders_synced";
  orderNumber: string;
  amount?: number;
  profit?: string;
  customerName?: string;
  storeName?: string;
  items?: number;
  timestamp: number;
  // For orders_synced type
  newOrders?: number;
  updatedOrders?: number;
  storeId?: number;
}

export function useWebSocketNotifications() {
  const [notifications, setNotifications] = useState<OrderNotification[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const queryClient = useQueryClient();

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);

      ws.onopen = async () => {
        console.log("[ws] Connected to notification server");
        setIsConnected(true);
        
        // Fetch user info and register for store-specific notifications
        try {
          const res = await fetch("/api/auth/me");
          if (res.ok) {
            const user = await res.json();
            if (user?.id) {
              ws.send(JSON.stringify({ type: "register", userId: user.id }));
              console.log("[ws] Registering for user:", user.id);
            }
          }
        } catch (error) {
          console.error("[ws] Failed to fetch user for registration:", error);
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          
          if (data.type === "connected") {
            console.log("[ws] Server confirmed connection");
            return;
          }
          
          if (data.type === "registered") {
            console.log(`[ws] Registered for ${data.storeCount} stores`);
            setIsRegistered(true);
            return;
          }

          if (["new_order", "order_delivered", "order_updated", "order_cancelled"].includes(data.type)) {
            const notification: OrderNotification = {
              id: `${data.type}-${data.data.orderId}-${Date.now()}`,
              type: data.type,
              orderNumber: data.data.orderNumber,
              amount: data.data.amount,
              profit: data.data.profit,
              customerName: data.data.customerName,
              storeName: data.data.storeName,
              items: data.data.items,
              timestamp: data.timestamp,
            };

            setNotifications((prev) => [notification, ...prev].slice(0, 10));

            // Invalidate queries to refresh dashboard and orders data
            queryClient.invalidateQueries({ queryKey: ["/api/dashboard/kpis"] });
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.invalidateQueries({ queryKey: ["kpis"] });
          }
          
          // Handle new_order_row - real-time add individual order to the list
          if (data.type === "new_order_row") {
            const { storeId, order } = data.data;
            console.log(`[ws] New order row: ${order.orderNumber} for store ${storeId}`);
            
            // Add the new order to the cached orders list (at the top)
            queryClient.setQueryData(["orders", storeId], (oldData: any[] | undefined) => {
              if (!oldData) return [order];
              // Check if order already exists to avoid duplicates
              const exists = oldData.some((o: any) => o.id === order.id || o.shopifyOrderId === order.shopifyOrderId);
              if (exists) return oldData;
              return [order, ...oldData];
            });
            
            // Also update general orders query
            queryClient.setQueryData(["orders"], (oldData: any[] | undefined) => {
              if (!oldData) return [order];
              const exists = oldData.some((o: any) => o.id === order.id || o.shopifyOrderId === order.shopifyOrderId);
              if (exists) return oldData;
              return [order, ...oldData];
            });
          }
          
          // Handle orders_synced notification - final summary after sync completes
          if (data.type === "orders_synced") {
            const { storeId, storeName, newOrders, updatedOrders } = data.data;
            
            console.log(`[ws] Orders synced for ${storeName}: ${newOrders} new, ${updatedOrders} updated`);
            
            // Only show notification if there are new orders (not just updates)
            if (newOrders > 0) {
              const notification: OrderNotification = {
                id: `orders_synced-${storeId}-${Date.now()}`,
                type: "orders_synced",
                orderNumber: `${newOrders} new`,
                storeName: storeName,
                newOrders: newOrders,
                updatedOrders: updatedOrders,
                storeId: storeId,
                timestamp: Date.now(),
              };
              setNotifications((prev) => [notification, ...prev].slice(0, 10));
            }
            
            // Final refresh to ensure everything is in sync (handles updates)
            queryClient.invalidateQueries({ queryKey: ["orders", storeId] });
            queryClient.invalidateQueries({ queryKey: ["orders"] });
            queryClient.invalidateQueries({ queryKey: ["/api/dashboard/kpis"] });
            queryClient.invalidateQueries({ queryKey: ["kpis"] });
          }
        } catch (error) {
          console.error("[ws] Error parsing message:", error);
        }
      };

      ws.onclose = () => {
        console.log("[ws] Disconnected from notification server");
        setIsConnected(false);
        wsRef.current = null;

        // Attempt to reconnect after 5 seconds
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 5000);
      };

      ws.onerror = (error) => {
        console.error("[ws] WebSocket error:", error);
      };

      wsRef.current = ws;
    } catch (error) {
      console.error("[ws] Failed to connect:", error);
    }
  }, [queryClient]);

  useEffect(() => {
    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [connect]);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  return {
    notifications,
    isConnected,
    isRegistered,
    dismissNotification,
    clearAllNotifications,
  };
}

function NotificationCard({ notification, onDismiss }: { notification: OrderNotification; onDismiss: () => void }) {
  const getIcon = () => {
    switch (notification.type) {
      case "new_order":
        return <ShoppingBag className="h-6 w-6 text-green-500" />;
      case "order_delivered":
        return <CheckCircle className="h-6 w-6 text-blue-500" />;
      case "order_cancelled":
        return <X className="h-6 w-6 text-red-500" />;
      case "orders_synced":
        return <RefreshCw className="h-6 w-6 text-emerald-500" />;
      default:
        return <Bell className="h-6 w-6 text-yellow-500" />;
    }
  };

  const getMessage = () => {
    switch (notification.type) {
      case "new_order":
        return (
          <div>
            <p className="font-bold text-green-600 dark:text-green-400">New Order!</p>
            <p className="text-sm text-muted-foreground">
              Order {notification.orderNumber} from {notification.customerName || "Customer"}
            </p>
            {notification.amount && (
              <p className="text-lg font-bold text-foreground mt-1">
                {formatIndianNumber(notification.amount)}
              </p>
            )}
          </div>
        );
      case "order_delivered":
        return (
          <div>
            <p className="font-bold text-blue-600 dark:text-blue-400">Order Delivered!</p>
            <p className="text-sm text-muted-foreground">Order {notification.orderNumber}</p>
            {notification.profit && parseFloat(notification.profit) > 0 && (
              <p className="text-lg font-bold text-green-600 dark:text-green-400 mt-1">
                +{formatIndianNumber(parseFloat(notification.profit))} profit
              </p>
            )}
          </div>
        );
      case "order_cancelled":
        return (
          <div>
            <p className="font-bold text-red-600 dark:text-red-400">Order Cancelled</p>
            <p className="text-sm text-muted-foreground">Order {notification.orderNumber}</p>
          </div>
        );
      case "orders_synced":
        return (
          <div>
            <p className="font-bold text-emerald-600 dark:text-emerald-400">Orders Synced!</p>
            <p className="text-sm text-muted-foreground">
              {notification.newOrders} new order{notification.newOrders !== 1 ? 's' : ''} from {notification.storeName || 'store'}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              List refreshed automatically
            </p>
          </div>
        );
      default:
        return (
          <div>
            <p className="font-semibold">Order Updated</p>
            <p className="text-sm text-muted-foreground">Order {notification.orderNumber}</p>
          </div>
        );
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 100, scale: 0.8 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 100, scale: 0.8 }}
      transition={{ type: "spring", damping: 15, stiffness: 300 }}
      className="relative bg-card border border-border shadow-2xl rounded-xl p-4 min-w-[300px] max-w-[400px] overflow-hidden"
    >
      {notification.type === "new_order" && (
        <motion.div
          className="absolute inset-0 bg-gradient-to-r from-green-500/20 via-emerald-500/10 to-transparent"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 0.5] }}
          transition={{ duration: 1.5, repeat: 2 }}
        />
      )}
      
      <div className="relative flex items-start gap-3">
        <motion.div
          initial={{ scale: 0, rotate: -180 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", delay: 0.1 }}
          className="flex-shrink-0 p-2 bg-muted rounded-full"
        >
          {getIcon()}
        </motion.div>
        
        <div className="flex-1 min-w-0">
          {getMessage()}
        </div>
        
        <button
          onClick={onDismiss}
          className="flex-shrink-0 p-1 rounded-full hover:bg-muted transition-colors"
        >
          <X className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>
      
      {notification.type === "new_order" && (
        <motion.div
          className="absolute -top-2 -right-2"
          initial={{ scale: 0, rotate: -45 }}
          animate={{ scale: [0, 1.2, 1], rotate: [0, 15, 0] }}
          transition={{ delay: 0.2, duration: 0.5 }}
        >
          <PartyPopper className="h-8 w-8 text-yellow-500" />
        </motion.div>
      )}
    </motion.div>
  );
}

export function OrderNotificationToast() {
  const { notifications, dismissNotification } = useWebSocketNotifications();
  const [visibleNotifications, setVisibleNotifications] = useState<OrderNotification[]>([]);

  useEffect(() => {
    // Show only the 3 most recent notifications
    setVisibleNotifications(notifications.slice(0, 3));
  }, [notifications]);

  // Auto-dismiss notifications after 8 seconds
  useEffect(() => {
    if (visibleNotifications.length === 0) return;

    const timeouts = visibleNotifications.map((notification) => {
      return setTimeout(() => {
        dismissNotification(notification.id);
      }, 8000);
    });

    return () => {
      timeouts.forEach(clearTimeout);
    };
  }, [visibleNotifications, dismissNotification]);

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-3" data-testid="notification-container">
      <AnimatePresence mode="popLayout">
        {visibleNotifications.map((notification) => (
          <NotificationCard
            key={notification.id}
            notification={notification}
            onDismiss={() => dismissNotification(notification.id)}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}

export function NewOrderCelebration({ orderNumber, amount }: { orderNumber: string; amount: number }) {
  return (
    <motion.div
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0, opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none"
    >
      <motion.div
        className="bg-gradient-to-br from-green-500 to-emerald-600 text-white rounded-3xl p-8 shadow-2xl"
        initial={{ y: 50 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", damping: 10 }}
      >
        <motion.div
          className="flex flex-col items-center gap-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          <motion.div
            animate={{ rotate: [0, -10, 10, -10, 10, 0] }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            <PartyPopper className="h-16 w-16" />
          </motion.div>
          
          <h2 className="text-2xl font-bold">New Order!</h2>
          <p className="text-lg opacity-90">Order {orderNumber}</p>
          <motion.p
            className="text-4xl font-bold"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", delay: 0.4 }}
          >
            {formatIndianNumber(amount)}
          </motion.p>
        </motion.div>
      </motion.div>
      
      {/* Confetti effect */}
      {[...Array(20)].map((_, i) => (
        <motion.div
          key={i}
          className="absolute w-3 h-3 rounded-full"
          style={{
            backgroundColor: ["#10B981", "#3B82F6", "#F59E0B", "#EF4444", "#8B5CF6"][i % 5],
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
          }}
          initial={{ scale: 0, opacity: 1 }}
          animate={{
            scale: [0, 1, 1],
            opacity: [1, 1, 0],
            y: [0, Math.random() * 200 - 100],
            x: [0, Math.random() * 200 - 100],
          }}
          transition={{
            duration: 1.5,
            delay: Math.random() * 0.5,
            ease: "easeOut",
          }}
        />
      ))}
    </motion.div>
  );
}

export function ConnectionIndicator() {
  const { isConnected } = useWebSocketNotifications();

  return (
    <div className="flex items-center gap-2 text-sm">
      <motion.div
        className={`w-2 h-2 rounded-full ${isConnected ? "bg-green-500" : "bg-red-500"}`}
        animate={{ scale: isConnected ? [1, 1.2, 1] : 1 }}
        transition={{ repeat: isConnected ? Infinity : 0, duration: 2 }}
      />
      <span className="text-muted-foreground">
        {isConnected ? "Live updates enabled" : "Connecting..."}
      </span>
    </div>
  );
}
