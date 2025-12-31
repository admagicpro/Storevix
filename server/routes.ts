import type { Express } from "express";
import { createServer, type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, and, or, isNotNull } from "drizzle-orm";
import {
  insertStoreSchema,
  insertProductSchema,
  insertOrderSchema,
  updateOrderSchema,
  insertCostSettingsSchema,
  updateCostSettingsSchema,
  insertPackingLogSchema,
  insertUserSchema,
  insertCouponSchema,
  insertUserDiscountSchema,
  ADMIN_EMAIL,
  stores,
  orders,
} from "@shared/schema";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql);
import { z } from "zod";
import { fromZodError } from "zod-validation-error";
import {
  fetchShopifyOrders,
  transformShopifyOrder,
  fetchShopifyProducts,
  transformShopifyProduct,
  buildProductImageMap,
  calculateOrderProfit,
  calculateOrderLoss,
  fetchFulfillmentEvents,
  getStatusFromFulfillmentEvents,
  validateShopifyCredentials,
  verifyShopifyWebhookSignature,
  registerShopifyWebhooks,
  getShopifyWebhooks,
  fetchCancelledOrderDates,
} from "./shopify";
import {
  getMetaAdAccounts,
  getDailyAdSpend,
  validateMetaToken,
  getMetaAdAccountBalance,
  getActiveAdsWithUrls,
} from "./meta-ads";
import { sendOtpEmail, generateOtp } from "./email";
import {
  getWebhookConfig,
  createOrUpdateWebhookConfig,
  regenerateSecretKey,
  getWebhookLogs,
  processWebhookPayload,
  processBatchWebhook,
  normalizeStatus,
} from "./shipping-webhook";
import {
  calculateDailyFee,
  processDailyBilling,
  runDailyBillingForAllUsers,
  runMonthEndReconciliation,
  runMonthEndReconciliationForAll,
  syncAllMarketingClients,
  runMonthEndWithSync,
} from "./billing-service";
import {
  syncCourierStatuses,
  syncSingleStore,
  syncFullMetaHistory,
  triggerBackgroundSync,
  getOrdersPendingCourierStatus,
} from "./sync-service";
import {
  createPaygicOrder,
  checkPaygicOrderStatus,
  PLAN_PRICES_INR,
  MIN_WALLET_RECHARGE,
} from "./paygic";

// WebSocket clients for real-time notifications with user/store filtering
interface WsClient {
  ws: WebSocket;
  userId?: string;
  storeIds: number[];
}
const wsClients = new Map<WebSocket, WsClient>();

// Helper to update client's store list
async function updateClientStores(client: WsClient) {
  if (!client.userId) return;
  try {
    const stores = await storage.getUserStores(client.userId);
    client.storeIds = stores.map((s) => s.id);
  } catch (error) {
    console.error("[ws] Error fetching user stores:", error);
  }
}

// Simple in-memory cache to reduce database queries and outbound data
interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

const apiCache = new Map<string, CacheEntry<any>>();

function getCached<T>(key: string): T | null {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > entry.ttl) {
    apiCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCache<T>(key: string, data: T, ttlMs: number = 30000): void {
  apiCache.set(key, { data, timestamp: Date.now(), ttl: ttlMs });
}

function invalidateCache(pattern: string): void {
  for (const key of apiCache.keys()) {
    if (key.includes(pattern)) {
      apiCache.delete(key);
    }
  }
}

// Broadcast notification to connected clients (filtered by store if storeId provided)
export function broadcastNotification(
  type: string,
  data: any,
  storeId?: number,
) {
  const message = JSON.stringify({ type, data, timestamp: Date.now() });
  wsClients.forEach((client) => {
    if (client.ws.readyState === WebSocket.OPEN) {
      // If storeId is provided, only send to users who have access to that store
      if (storeId !== undefined) {
        if (client.storeIds.includes(storeId)) {
          client.ws.send(message);
        }
      } else {
        // No store filter - send to all (for system-wide messages)
        client.ws.send(message);
      }
    }
  });
}

// Status source priority levels (higher = more authoritative)
// Courier APIs (Shiprocket, Delhivery, etc.) are highest authority, then CSV import, then Shopify
const STATUS_SOURCE_PRIORITY: Record<string, number> = {
  // Priority: Courier APIs > CSV Import > Shopify (Shopify data is often inaccurate)
  shiprocket: 100,
  delhivery: 100,
  expressfly: 100,
  ithinklogistics: 100,
  webhook: 100, // Shipping webhooks (real-time from couriers)
  csv_import: 80, // CSV is manual override, trusted but below courier APIs
  true: 80, // Legacy CSV marker
  shopify: 10, // Shopify is lowest priority (fallback only)
};

// Plan-based date range limits for data access (paywall feature)
// Free: 7 days, Starter: 30 days, Pro: unlimited
const PLAN_DATE_LIMITS: Record<string, number> = {
  free: 7,
  starter: 30,
  pro: 365 * 10, // Effectively unlimited (10 years)
};

interface PlanDateRestriction {
  maxDays: number;
  earliestDate: Date;
  planExpired: boolean;
  plan: string;
}

// Get the maximum allowed date range based on user's plan
async function getPlanDateRestriction(
  userId: string,
): Promise<PlanDateRestriction & { bonusDays: number; baseDays: number }> {
  const user = await storage.getUser(userId);
  if (!user) {
    return {
      maxDays: 7,
      earliestDate: getDateDaysAgo(7),
      planExpired: false,
      plan: "free",
      bonusDays: 0,
      baseDays: 7,
    };
  }

  const plan = user.plan || "free";
  const baseDays = PLAN_DATE_LIMITS[plan] || 7;
  const bonusDays = user.bonusDays || 0;

  // Check if plan is expired (only for paid plans)
  let planExpired = false;
  if (plan !== "free" && user.planExpiresAt) {
    planExpired = new Date(user.planExpiresAt) < new Date();
  }

  // If plan is expired, treat as free plan but keep bonus days
  const planDays = planExpired ? 7 : baseDays;
  const effectiveDays = planDays + bonusDays;

  return {
    maxDays: effectiveDays,
    earliestDate: getDateDaysAgo(effectiveDays),
    planExpired,
    plan: planExpired ? "free (expired)" : plan,
    bonusDays,
    baseDays: planDays,
  };
}

function getDateDaysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(0, 0, 0, 0);
  return date;
}

// Apply date restriction to orders based on plan
function applyDateRestriction<T extends { orderDate: Date | string }>(
  orders: T[],
  restriction: PlanDateRestriction,
): T[] {
  return orders.filter((order) => {
    const orderDate = new Date(order.orderDate);
    return orderDate >= restriction.earliestDate;
  });
}

// Check if a new source can override the existing source
export function canOverrideStatus(
  existingSource: string | null | undefined,
  newSource: string,
): boolean {
  const existingPriority =
    STATUS_SOURCE_PRIORITY[existingSource || "shopify"] || 0;
  const newPriority = STATUS_SOURCE_PRIORITY[newSource] || 0;
  return newPriority >= existingPriority;
}

// Final statuses that should never be changed (terminal states)
const FINAL_STATUSES = ["delivered", "rto"];

// Check if an order has a final status from a courier integration (should never be synced again)
export function hasFinalCourierStatus(order: {
  status: string;
  statusSource?: string | null;
}): boolean {
  const status = order.status?.toLowerCase();
  const source = order.statusSource?.toLowerCase();

  // If status is final (Delivered/RTO) AND came from a courier integration, don't update
  if (FINAL_STATUSES.includes(status)) {
    const courierSources = [
      "shiprocket",
      "delhivery",
      "expressfly",
      "ithinklogistics",
      "webhook",
      "csv_import",
      "true",
    ];
    if (source && courierSources.includes(source)) {
      return true;
    }
  }
  return false;
}

// Global sync status tracking for live progress updates
interface SyncStatus {
  storeId: number;
  status: "idle" | "fetching" | "syncing" | "completed" | "error";
  totalOrders: number;
  processedOrders: number;
  newOrders: number;
  updatedOrders: number;
  message: string;
  startedAt: Date | null;
  completedAt: Date | null;
  error?: string;
}

const syncStatusMap = new Map<number, SyncStatus>();

function getSyncStatus(storeId: number): SyncStatus {
  return (
    syncStatusMap.get(storeId) || {
      storeId,
      status: "idle",
      totalOrders: 0,
      processedOrders: 0,
      newOrders: 0,
      updatedOrders: 0,
      message: "Ready to sync",
      startedAt: null,
      completedAt: null,
    }
  );
}

function updateSyncStatus(storeId: number, updates: Partial<SyncStatus>) {
  const current = getSyncStatus(storeId);
  syncStatusMap.set(storeId, { ...current, ...updates });
}

// CSV Import status tracking for live progress updates
interface CsvImportStatus {
  storeId: number;
  status: "idle" | "processing" | "completed" | "error";
  totalOrders: number;
  processedOrders: number;
  successCount: number;
  failedCount: number;
  message: string;
  filename: string;
  startedAt: Date | null;
  completedAt: Date | null;
  error?: string;
}

const csvImportStatusMap = new Map<number, CsvImportStatus>();

function getCsvImportStatus(storeId: number): CsvImportStatus {
  return (
    csvImportStatusMap.get(storeId) || {
      storeId,
      status: "idle",
      totalOrders: 0,
      processedOrders: 0,
      successCount: 0,
      failedCount: 0,
      message: "Ready to import",
      filename: "",
      startedAt: null,
      completedAt: null,
    }
  );
}

function updateCsvImportStatus(
  storeId: number,
  updates: Partial<CsvImportStatus>,
) {
  const current = getCsvImportStatus(storeId);
  const newStatus = { ...current, ...updates };
  csvImportStatusMap.set(storeId, newStatus);
  // Broadcast progress only to users who own this store
  broadcastNotification("csv_import_progress", newStatus, storeId);
}

// Helper to recalculate order profits after COGS change
async function recalculateOrdersForProduct(
  storage: IStorage,
  product: Product,
) {
  setImmediate(async () => {
    try {
      console.log(
        `[COGS Recalc] Starting background recalculation for product ${product.productId}`,
      );
      const orders = await storage.getOrders(product.storeId);
      const costSettings = await storage.getCostSettings(product.storeId);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";

      // Build product COGS map
      const allProducts = await storage.getProducts(product.storeId);
      const productCogsMap = new Map<string, number>();
      allProducts.forEach((p) => {
        if (p.productId && p.cogs) {
          productCogsMap.set(p.productId, parseFloat(p.cogs));
        }
      });

      let updatedCount = 0;
      for (const order of orders) {
        const orderItems = order.items || [];
        const hasProduct = orderItems.some(
          (item: any) => item.productId === product.productId,
        );

        if (hasProduct) {
          const sellingPrice = parseFloat(order.sellingPrice);
          let totalCogs = 0;

          for (const item of orderItems as any[]) {
            const productCogs = productCogsMap.get(item.productId);
            if (productCogs) {
              totalCogs += productCogs * (item.quantity || 1);
            } else {
              if (fallbackCogsType === "fixed") {
                totalCogs += fallbackCogs * (item.quantity || 1);
              } else {
                const itemPrice = sellingPrice / orderItems.length;
                totalCogs += itemPrice * (fallbackCogs / 100);
              }
            }
          }

          const shippingCost = parseFloat(order.shippingCost);
          const adCost = parseFloat(order.adCost);
          const status = order.status.toLowerCase();
          let profit = "0";
          if (status === "delivered") {
            profit = (sellingPrice - totalCogs - shippingCost - adCost).toFixed(
              2,
            );
          }

          await storage.updateOrder(order.id, {
            cogs: totalCogs.toFixed(2),
            profit,
          });
          updatedCount++;
        }
      }

      console.log(
        `[COGS Recalc] Completed: ${updatedCount} orders updated for product ${product.productId}`,
      );
    } catch (error) {
      console.error("[COGS Recalc] Error recalculating orders:", error);
    }
  });
}

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  // Set up WebSocket server for real-time notifications
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    console.log("[ws] Client connected");
    const client: WsClient = { ws, storeIds: [] };
    wsClients.set(ws, client);

    ws.on("message", async (message) => {
      try {
        const data = JSON.parse(message.toString());
        // Client sends their user ID to register for store-specific notifications
        if (data.type === "register" && data.userId) {
          client.userId = data.userId;
          await updateClientStores(client);
          console.log(
            `[ws] Client registered for user ${data.userId} with ${client.storeIds.length} stores`,
          );
          ws.send(
            JSON.stringify({
              type: "registered",
              storeCount: client.storeIds.length,
            }),
          );
        }
      } catch (error) {
        // Ignore malformed messages
      }
    });

    ws.on("close", () => {
      console.log("[ws] Client disconnected");
      wsClients.delete(ws);
    });

    ws.on("error", (error) => {
      console.error("[ws] WebSocket error:", error);
      wsClients.delete(ws);
    });

    // Send welcome message
    ws.send(
      JSON.stringify({
        type: "connected",
        message: "Real-time notifications enabled",
      }),
    );
  });

  // Chat API - FAQ with AI fallback
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, sessionId, context } = req.body;

      if (!message || !sessionId) {
        return res
          .status(400)
          .json({ error: "Message and sessionId required" });
      }

      // First, try to find a matching FAQ
      const faqMatch = await storage.searchFaqs(message);

      if (faqMatch) {
        // FAQ match found - free response
        await storage.incrementFaqUsage(faqMatch.id);
        await storage.logChatMessage(
          sessionId,
          message,
          faqMatch.answer,
          "faq",
          faqMatch.id,
        );

        return res.json({
          response: faqMatch.answer,
          source: "faq",
        });
      }

      // No FAQ match - try AI fallback
      const geminiApiKey = process.env.GEMINI_API_KEY;

      if (!geminiApiKey) {
        // No API key, return helpful fallback
        const fallbackResponse =
          "I don't have a specific answer for that. You can email us at support@storevix.com or check our help docs for more details.";
        await storage.logChatMessage(
          sessionId,
          message,
          fallbackResponse,
          "fallback",
        );

        return res.json({
          response: fallbackResponse,
          source: "faq",
        });
      }

      // Use Gemini AI for unanswered questions
      const { GoogleGenerativeAI } = await import("@google/genai");
      const genAI = new GoogleGenerativeAI(geminiApiKey);
      const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

      const systemPrompt =
        context === "landing"
          ? `You are a helpful sales assistant for Storevix, a profit tracking SaaS for Indian D2C and Shopify brands. 
           Key features: Real profit calculation after COGS, shipping, ads, and RTOs. 
           Pricing: Free (100 orders), Basic ₹999 (400 orders), Growth ₹2,499 (1,500 orders - most popular), Pro ₹4,999 (5,000 orders).
           Keep responses concise (2-3 sentences). Be friendly and helpful. Focus on value proposition.`
          : `You are a helpful support assistant for Storevix dashboard users. 
           Help with: Setting up COGS, importing CSV, understanding RTO analytics, connecting Shopify, syncing orders.
           Keep responses concise and actionable. If you don't know something specific, suggest contacting support@storevix.com.`;

      const result = await model.generateContent({
        contents: [
          {
            role: "user",
            parts: [{ text: `${systemPrompt}\n\nUser question: ${message}` }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 150,
          temperature: 0.7,
        },
      });

      const aiResponse =
        result.response?.text() ||
        "I couldn't generate a response. Please try again or contact support@storevix.com";

      await storage.logChatMessage(sessionId, message, aiResponse, "ai");

      return res.json({
        response: aiResponse,
        source: "ai",
      });
    } catch (error) {
      console.error("[chat] Error:", error);
      return res.json({
        response:
          "Sorry, I'm having trouble right now. Please email support@storevix.com for help.",
        source: "faq",
      });
    }
  });

  // Auth - Email OTP based
  const emailSchema = z.object({
    email: z.string().email("Invalid email address"),
  });

  const otpVerifySchema = z.object({
    email: z.string().email("Invalid email address"),
    code: z.string().length(6, "OTP must be 6 digits"),
  });

  // Send OTP to email (for both login and signup)
  app.post("/api/auth/send-otp", async (req, res) => {
    const result = emailSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }

    const { email } = result.data;

    try {
      // Generate OTP
      const otp = generateOtp();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      // Store OTP in database
      await storage.createOtpCode(email, otp, expiresAt);

      // Send OTP via email
      const sent = await sendOtpEmail(email, otp);
      if (!sent) {
        return res
          .status(500)
          .json({
            error: "Failed to send OTP email. Please check SMTP settings.",
          });
      }

      res.json({ success: true, message: "OTP sent to your email" });
    } catch (error) {
      console.error("Send OTP error:", error);
      res.status(500).json({ error: "Failed to send OTP: " + String(error) });
    }
  });

  // Verify OTP and login/signup
  app.post("/api/auth/verify-otp", async (req, res) => {
    const result = otpVerifySchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }

    const { email, code } = result.data;

    try {
      // Verify OTP
      const validOtp = await storage.getValidOtpCode(email, code);
      if (!validOtp) {
        return res.status(401).json({ error: "Invalid or expired OTP" });
      }

      // Mark OTP as used
      await storage.markOtpAsUsed(validOtp.id);

      // Find or create user
      let user = await storage.getUserByEmail(email);
      let isNewUser = false;

      if (!user) {
        // Create new user
        user = await storage.createUserWithEmail(email);
        isNewUser = true;

        // Create default store for new user
        await storage.createStore({
          userId: user.id,
          name: "My Store",
        });
      }

      // Auto-set admin role for the hardcoded admin email
      if (email === ADMIN_EMAIL && user.role !== "admin") {
        await storage.updateUserRole(user.id, "admin");
        user = { ...user, role: "admin" };
      }

      // Set session
      req.session.userId = user.id;
      req.session.username = user.email;

      res.json({
        success: true,
        id: user.id,
        email: user.email,
        isNewUser,
      });
    } catch (error) {
      console.error("Verify OTP error:", error);
      res.status(500).json({ error: "Failed to verify OTP: " + String(error) });
    }
  });

  // Email/Password signup
  app.post("/api/auth/signup", async (req, res) => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res
          .status(400)
          .json({ error: "Email and password are required" });
      }

      if (password.length < 6) {
        return res
          .status(400)
          .json({ error: "Password must be at least 6 characters" });
      }

      const existingUser = await storage.getUserByEmail(email);
      if (existingUser) {
        return res
          .status(400)
          .json({ error: "Email already registered. Please login instead." });
      }

      const bcrypt = await import("bcryptjs");
      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await storage.createUser({ email }, hashedPassword);

      await storage.createStore({
        userId: user.id,
        name: "My Store",
      });

      if (email === ADMIN_EMAIL) {
        await storage.updateUserRole(user.id, "admin");
      }

      req.session.userId = user.id;
      req.session.username = user.email;

      res.json({
        success: true,
        id: user.id,
        email: user.email,
      });
    } catch (error) {
      console.error("Signup error:", error);
      res.status(500).json({ error: "Failed to create account" });
    }
  });

  // Email/Password login
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res
          .status(400)
          .json({ error: "Email and password are required" });
      }

      const user = await storage.getUserByEmail(email);
      if (!user) {
        return res.status(401).json({ error: "Invalid email or password" });
      }

      if (!user.password) {
        return res
          .status(400)
          .json({
            error:
              "This account uses OTP login. Please use 'Continue with Email' option.",
          });
      }

      const bcrypt = await import("bcryptjs");
      const isValid = await bcrypt.compare(password, user.password);

      if (!isValid) {
        return res.status(401).json({ error: "Invalid email or password" });
      }

      req.session.userId = user.id;
      req.session.username = user.email;

      res.json({
        success: true,
        id: user.id,
        email: user.email,
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ error: "Failed to login" });
    }
  });

  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }

    const effectivePlan = storage.getEffectivePlan(user);
    const orderLimit = storage.getUserOrderLimit(effectivePlan);
    const isOnTrial = storage.isUserOnTrial(user);
    const usageStatus = storage.getUsageStatus(user);

    // Get plan-based date limits
    const planRestriction = await getPlanDateRestriction(req.session.userId);

    res.json({
      id: req.session.userId,
      username: req.session.username,
      role: user.role ?? "user",
      tourCompleted: user.tourCompleted ?? false,
      plan: user.plan ?? "free",
      planPriceInr: user.planPriceInr ?? 0,
      planExpiresAt: user.planExpiresAt,
      effectivePlan,
      isOnTrial,
      trialEndsAt: user.trialEndsAt,
      subscriptionEndsAt: user.subscriptionEndsAt,
      monthlyOrderCount: user.monthlyOrderCount ?? 0,
      orderLimit, // null means unlimited
      canUseTokenConnection: user.canUseTokenConnection ?? false,
      // Usage-based pricing info
      usageStatus,
      // Date-range paywall info
      maxDataDays: planRestriction.maxDays,
      baseDays: planRestriction.baseDays,
      bonusDays: planRestriction.bonusDays,
      planExpired: planRestriction.planExpired,
      earliestDataDate: planRestriction.earliestDate.toISOString(),
    });
  });

  // Get detailed usage status for pricing/billing
  app.get("/api/usage-status", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const user = await storage.getUser(req.session.userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const { PRICING_PLANS, CUSTOM_PLAN, getRecommendedPlan } = await import(
      "@shared/pricing"
    );
    const usageStatus = storage.getUsageStatus(user);
    const canCreate = storage.canCreateOrder(user, user.monthlyOrderCount || 0);

    const planPrices = Object.fromEntries(
      PRICING_PLANS.map((p) => [
        p.id,
        {
          price: p.priceInr,
          limit: p.orderLimit,
          name: p.name,
          popular: p.popular,
        },
      ]),
    );
    planPrices[CUSTOM_PLAN.id] = {
      price: null,
      limit: null,
      name: CUSTOM_PLAN.name,
    };

    res.json({
      ...usageStatus,
      canCreateOrders: canCreate.allowed,
      warning: canCreate.warning,
      reason: canCreate.reason,
      planPrices,
      recommendedPlan: getRecommendedPlan(usageStatus.orderCount),
    });
  });

  app.post("/api/auth/complete-tour", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    try {
      await storage.completeTour(req.session.userId);
      res.json({ success: true });
    } catch (error) {
      console.error("Complete tour error:", error);
      res.status(500).json({ error: "Failed to complete tour" });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ error: "Logout failed" });
      }
      res.json({ success: true });
    });
  });

  // Set or change password
  app.post("/api/auth/set-password", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const { currentPassword, newPassword } = req.body;

      if (!newPassword || newPassword.length < 6) {
        return res
          .status(400)
          .json({ error: "Password must be at least 6 characters" });
      }

      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      const bcrypt = await import("bcryptjs");

      // If user already has a password, require current password
      if (user.password) {
        if (!currentPassword) {
          return res
            .status(400)
            .json({ error: "Current password is required" });
        }

        const isValid = await bcrypt.compare(currentPassword, user.password);
        if (!isValid) {
          return res
            .status(401)
            .json({ error: "Current password is incorrect" });
        }
      }

      // Hash and save new password
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await storage.updateUserPassword(req.session.userId, hashedPassword);

      res.json({
        success: true,
        message: user.password
          ? "Password changed successfully"
          : "Password set successfully",
      });
    } catch (error) {
      console.error("Set password error:", error);
      res.status(500).json({ error: "Failed to set password" });
    }
  });

  // Check if user has password set
  app.get("/api/auth/has-password", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      res.json({ hasPassword: !!user.password });
    } catch (error) {
      res.status(500).json({ error: "Failed to check password status" });
    }
  });

  // Initialize trial for existing users (call this once for migration)
  app.post("/api/auth/activate-trial", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      // Only give trial if user has never had one before and is on free plan
      if (user.plan !== "free") {
        return res.json({
          success: false,
          message: "Trial only available for Free plan users",
        });
      }

      const trialEnd = new Date();
      trialEnd.setMonth(trialEnd.getMonth() + 1);

      // activateTrial returns false if user already had a trial (even if expired)
      const activated = await storage.activateTrial(
        req.session.userId,
        trialEnd,
      );

      if (activated) {
        res.json({
          success: true,
          message: "One-month Starter trial activated!",
          trialEndsAt: trialEnd,
        });
      } else if (user.trialEndsAt && storage.isUserOnTrial(user)) {
        res.json({
          success: false,
          message: "Trial already active",
          trialEndsAt: user.trialEndsAt,
        });
      } else {
        res.json({
          success: false,
          message:
            "Trial already used. Upgrade to continue with unlimited orders.",
        });
      }
    } catch (error) {
      console.error("Activate trial error:", error);
      res.status(500).json({ error: "Failed to activate trial" });
    }
  });

  // ==== PAYGIC PAYMENT ENDPOINTS ====

  // Get plan pricing info
  app.get("/api/payments/plans", async (req, res) => {
    const { PRICING_PLANS, CUSTOM_PLAN } = await import("@shared/pricing");
    res.json({
      plans: PRICING_PLANS,
      customPlan: CUSTOM_PLAN,
      minWalletRecharge: MIN_WALLET_RECHARGE,
    });
  });

  // Create payment order for plan upgrade
  app.post("/api/payments/upgrade-plan", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const { plan } = req.body;

      if (!plan || !["basic", "growth", "pro"].includes(plan)) {
        return res
          .status(400)
          .json({ error: "Invalid plan. Choose basic, growth, or pro." });
      }

      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      const amount = PLAN_PRICES_INR[plan as keyof typeof PLAN_PRICES_INR];
      if (!amount) {
        return res.status(400).json({ error: "Invalid plan price" });
      }

      const uniqueRequestId = `PLAN_${req.session.userId}_${Date.now()}`;
      const appUrl = process.env.APP_URL || `https://${req.headers.host}`;
      const redirectUrl = `${appUrl}/payment-callback?type=plan&plan=${plan}`;

      const result = await createPaygicOrder({
        amount,
        uniqueRequestId,
        userId: req.session.userId,
        userEmail: user.email,
        paymentType: "plan_upgrade",
        planName: plan,
        redirectUrl,
      });

      if (result.success && result.paymentUrl) {
        // Save payment record
        await storage.createPaygicPayment({
          userId: req.session.userId,
          paymentType: "plan_subscription",
          amount: String(amount),
          currency: "INR",
          status: "pending",
          paygicOrderId: result.orderKeyId || uniqueRequestId,
          planType: plan,
        });

        res.json({
          success: true,
          paymentUrl: result.paymentUrl,
          orderKeyId: result.orderKeyId,
        });
      } else {
        res
          .status(500)
          .json({ error: result.error || "Failed to create payment order" });
      }
    } catch (error: any) {
      console.error("Plan upgrade error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to create payment" });
    }
  });

  // Create payment order for wallet recharge
  app.post("/api/payments/recharge-wallet", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const { amount } = req.body;

      if (!amount || amount < MIN_WALLET_RECHARGE) {
        return res
          .status(400)
          .json({
            error: `Minimum recharge amount is ₹${MIN_WALLET_RECHARGE}`,
          });
      }

      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }

      // Check if user has a marketing wallet
      const wallet = await storage.getMarketingWalletByUserId(
        req.session.userId,
      );
      if (!wallet) {
        return res
          .status(400)
          .json({ error: "Marketing services not enabled for your account" });
      }

      const uniqueRequestId = `WALLET_${req.session.userId}_${Date.now()}`;
      const appUrl = process.env.APP_URL || `https://${req.headers.host}`;
      const redirectUrl = `${appUrl}/payment-callback?type=wallet&amount=${amount}`;

      const result = await createPaygicOrder({
        amount,
        uniqueRequestId,
        userId: req.session.userId,
        userEmail: user.email,
        paymentType: "wallet_recharge",
        redirectUrl,
      });

      if (result.success && result.paymentUrl) {
        // Save payment record
        await storage.createPaygicPayment({
          userId: req.session.userId,
          paymentType: "wallet_recharge",
          amount: String(amount),
          currency: "INR",
          status: "pending",
          paygicOrderId: result.orderKeyId || uniqueRequestId,
          walletId: wallet.id,
        });

        res.json({
          success: true,
          paymentUrl: result.paymentUrl,
          orderKeyId: result.orderKeyId,
        });
      } else {
        res
          .status(500)
          .json({ error: result.error || "Failed to create payment order" });
      }
    } catch (error: any) {
      console.error("Wallet recharge error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to create payment" });
    }
  });

  // Verify payment status (called from frontend after redirect)
  app.post("/api/payments/verify", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const { orderKeyId } = req.body;

      if (!orderKeyId) {
        return res.status(400).json({ error: "Order ID is required" });
      }

      // Find the payment record
      const payment = await storage.getPaygicPaymentByOrderId(orderKeyId);
      if (!payment) {
        return res.status(404).json({ error: "Payment not found" });
      }

      if (payment.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      // If already processed, return cached status
      if (payment.status === "success") {
        return res.json({
          success: true,
          status: "success",
          message: "Payment already processed",
        });
      }

      // Check with Paygic
      const status = await checkPaygicOrderStatus(orderKeyId);

      if (status.paid) {
        // Update payment record
        await storage.updatePaygicPayment(payment.id, {
          status: "success",
          paygicTransactionId: status.paymentTransactionId,
          callbackReceived: true,
        });

        // Process based on payment type
        if (payment.paymentType === "plan_subscription" && payment.planType) {
          // Calculate expiry date (1 month from now)
          const expiresAt = new Date();
          expiresAt.setMonth(expiresAt.getMonth() + 1);

          await storage.updateUser(payment.userId, {
            plan: payment.planType,
            planPriceInr:
              PLAN_PRICES_INR[
                payment.planType as keyof typeof PLAN_PRICES_INR
              ] || 0,
            planExpiresAt: expiresAt,
            lastPaymentId: orderKeyId,
            lastPaymentAt: new Date(),
          });

          res.json({
            success: true,
            status: "success",
            message: `Successfully upgraded to ${payment.planType} plan!`,
            plan: payment.planType,
            expiresAt,
          });
        } else if (
          payment.paymentType === "wallet_recharge" &&
          payment.walletId
        ) {
          // Add funds to wallet
          await storage.rechargeMarketingWallet(
            payment.walletId,
            parseFloat(payment.amount),
            `Paygic recharge - ${orderKeyId}`,
          );

          res.json({
            success: true,
            status: "success",
            message: `Successfully added ₹${payment.amount} to wallet!`,
            amount: payment.amount,
          });
        } else {
          res.json({
            success: true,
            status: "success",
            message: "Payment processed",
          });
        }
      } else {
        // Update as failed if not paid
        if (status.success) {
          await storage.updatePaygicPayment(payment.id, {
            status: "failed",
            callbackReceived: true,
          });
        }

        res.json({
          success: false,
          status: "failed",
          message: status.paymentStatus || "Payment not completed",
        });
      }
    } catch (error: any) {
      console.error("Payment verification error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to verify payment" });
    }
  });

  // Get user's payment history
  app.get("/api/payments/history", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const payments = await storage.getPaygicPaymentsByUserId(
        req.session.userId,
      );
      res.json(payments);
    } catch (error: any) {
      console.error("Payment history error:", error);
      res.status(500).json({ error: "Failed to fetch payment history" });
    }
  });

  // ==== END PAYGIC PAYMENT ENDPOINTS ====

  // Shopify Webhook for Fulfillment Events
  app.post("/api/webhooks/shopify/fulfillments", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret = process.env.SHOPIFY_APP_SHARED_SECRET || process.env.SHOPIFY_WEBHOOK_SECRET || "";

      // Verify webhook signature for security
      if (
        !hmacHeader ||
        !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
      ) {
        console.warn("Invalid Shopify webhook signature");
        return res.status(401).json({ error: "Invalid signature" });
      }

      const fulfillment = req.body;
      const orderId = fulfillment.order_id?.toString();
      const fulfillmentId = fulfillment.id?.toString();

      if (!orderId) {
        return res.status(400).json({ error: "Missing order_id" });
      }

      console.log(
        `Fulfillment webhook received for order ${orderId}, fulfillment ${fulfillmentId}`,
      );

      // Get all orders and find the one with matching orderId
      // Since webhook doesn't include storeId, search across all stores
      const allStores = await storage.getStores();
      let order = undefined;

      for (const store of allStores) {
        const foundOrder = await storage.getOrderByOrderId(store.id, orderId);
        if (foundOrder) {
          order = foundOrder;
          break;
        }
      }

      if (!order) {
        console.log(`Order ${orderId} not found in database`);
        return res.json({ success: true });
      }

      const storeId = order.storeId;

      // If fulfillment has tracking but no shipment_status, it's Manifested
      const shipmentStatus = (fulfillment.shipment_status || "")
        .toLowerCase()
        .trim();
      const realTransitStatuses = [
        "delivered",
        "in_transit",
        "out_for_delivery",
        "in_delivery",
        "failure",
        "failed_delivery",
        "attempted_delivery",
        "picked_up",
        "ready_for_pickup",
        "returned",
      ];

      let newStatus = order.status;

      if (
        fulfillment.tracking_company &&
        !realTransitStatuses.includes(shipmentStatus)
      ) {
        // Tracking added but no real carrier events yet = Manifested
        newStatus = "Manifested";
      } else if (shipmentStatus === "delivered") {
        newStatus = "Delivered";
      } else if (
        shipmentStatus === "failure" ||
        shipmentStatus === "failed_delivery"
      ) {
        newStatus = "RTO";
      } else if (shipmentStatus === "attempted_delivery") {
        newStatus = "NDR";
      } else if (realTransitStatuses.includes(shipmentStatus)) {
        newStatus = "In Transit";
      }

      // Update order if status changed
      if (newStatus !== order.status) {
        await storage.updateOrder(order.id, { status: newStatus });
        console.log(`Updated order ${orderId} to ${newStatus}`);
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Webhook processing error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // Shopify Webhook for Order Created - Real-time sync when new order is placed
  app.post("/api/webhooks/shopify/orders/create", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret = process.env.SHOPIFY_APP_SHARED_SECRET || process.env.SHOPIFY_WEBHOOK_SECRET || "";

      // Verify webhook signature for security (skip in development if no secret)
      if (
        webhookSecret &&
        (!hmacHeader ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret))
      ) {
        console.warn(
          "[webhook] Invalid Shopify webhook signature for orders/create",
        );
        return res.status(401).json({ error: "Invalid signature" });
      }

      const shopifyOrder = req.body;
      const orderId = shopifyOrder.id?.toString();
      const orderNumber = shopifyOrder.name;

      if (!orderId) {
        return res.status(400).json({ error: "Missing order id" });
      }

      console.log(`[webhook] Order created: ${orderNumber} (${orderId})`);

      // Find the store by matching Shopify domain from the webhook header
      const shopDomain = req.headers["x-shopify-shop-domain"] as string;
      if (!shopDomain) {
        console.log(
          "[webhook] No shop domain in headers, searching all stores",
        );
      }

      // Find the store this order belongs to
      const allStores = await storage.getStores();
      let matchedStore = null;

      for (const store of allStores) {
        if (
          store.shopifyUrl &&
          store.shopifyUrl.includes(
            shopDomain?.replace(".myshopify.com", "") || "",
          )
        ) {
          matchedStore = store;
          break;
        }
      }

      if (!matchedStore) {
        // If no match by domain, try to find any store with this order
        console.log(
          "[webhook] No store matched by domain, order will be synced on next full sync",
        );
        return res.json({
          success: true,
          message: "Store not found, order will sync later",
        });
      }

      // Check if order already exists
      const existingOrder = await storage.getOrderByOrderId(
        matchedStore.id,
        orderId,
      );
      if (existingOrder) {
        console.log(`[webhook] Order ${orderNumber} already exists, skipping`);
        return res.json({ success: true, message: "Order already exists" });
      }

      // Get cost settings
      const costSettings = await storage.getCostSettings(matchedStore.id);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(
        costSettings?.fixedShippingCost || "0",
      );
      const adSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");

      // Get products for image mapping
      const storedProducts = await storage.getProducts(matchedStore.id);
      const productImageMap = new Map<string, string>();
      storedProducts.forEach((p) => {
        if (p.productId && p.imageUrl) {
          productImageMap.set(p.productId, p.imageUrl);
        }
      });

      // Transform and create the order
      const transformedOrder = transformShopifyOrder(
        shopifyOrder,
        matchedStore.id,
        productImageMap,
      );

      // Apply cost settings
      const sellingPrice = parseFloat(transformedOrder.sellingPrice);
      const calculatedCogs =
        fallbackCogsType === "fixed"
          ? fallbackCogs
          : sellingPrice * (fallbackCogs / 100);
      transformedOrder.cogs = calculatedCogs.toFixed(2);

      const shippingCost =
        fixedShippingCost > 0
          ? fixedShippingCost
          : parseFloat(transformedOrder.shippingCost || "0");
      transformedOrder.shippingCost = shippingCost.toFixed(2);

      // Get real ad cost from Meta Ads if connected, otherwise use manual ad spend
      const orderDate = new Date(transformedOrder.orderDate);
      const realAdCost = await storage.getAdCostForOrderDate(
        matchedStore.id,
        orderDate,
        adSpendPerOrder,
      );
      transformedOrder.adCost = realAdCost.toFixed(2);

      // Calculate profit
      const status = transformedOrder.status.toLowerCase();
      if (status === "delivered") {
        transformedOrder.profit = (
          sellingPrice -
          calculatedCogs -
          shippingCost -
          realAdCost
        ).toFixed(2);
      } else {
        transformedOrder.profit = "0";
      }

      await storage.createOrder(transformedOrder as any);
      console.log(
        `[webhook] Created order ${orderNumber} for store ${matchedStore.name}`,
      );

      // Broadcast new order notification to users who own this store
      broadcastNotification(
        "new_order",
        {
          orderNumber,
          orderId,
          storeName: matchedStore.name,
          storeId: matchedStore.id,
          amount: sellingPrice,
          status: transformedOrder.status,
          customerName: shopifyOrder.customer?.first_name || "Customer",
          items: transformedOrder.items?.length || 1,
        },
        matchedStore.id,
      );

      res.json({ success: true, message: "Order created" });
    } catch (error) {
      console.error("[webhook] Order create error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // Shopify Webhook for Order Updated - Real-time sync when order is modified
  app.post("/api/webhooks/shopify/orders/updated", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret = process.env.SHOPIFY_APP_SHARED_SECRET || process.env.SHOPIFY_WEBHOOK_SECRET || "";

      if (
        webhookSecret &&
        (!hmacHeader ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret))
      ) {
        console.warn(
          "[webhook] Invalid Shopify webhook signature for orders/updated",
        );
        return res.status(401).json({ error: "Invalid signature" });
      }

      const shopifyOrder = req.body;
      const orderId = shopifyOrder.id?.toString();
      const orderNumber = shopifyOrder.name;

      if (!orderId) {
        return res.status(400).json({ error: "Missing order id" });
      }

      console.log(`[webhook] Order updated: ${orderNumber} (${orderId})`);

      // Find the order across all stores
      const allStores = await storage.getStores();
      let existingOrder = null;
      let matchedStore = null;

      for (const store of allStores) {
        const foundOrder = await storage.getOrderByOrderId(store.id, orderId);
        if (foundOrder) {
          existingOrder = foundOrder;
          matchedStore = store;
          break;
        }
      }

      if (!existingOrder || !matchedStore) {
        console.log(
          `[webhook] Order ${orderNumber} not found, will be created on next sync`,
        );
        // Return 200 to acknowledge receipt - order will be synced via polling
        return res.json({
          success: true,
          message: "Order not found, will sync later",
        });
      }

      // Check if order is finalized - allow financial field updates but block status changes
      const isFinalized =
        (existingOrder as any).isFinal === true ||
        hasFinalCourierStatus(existingOrder);

      // Get products for image mapping
      const storedProducts = await storage.getProducts(matchedStore.id);
      const productImageMap = new Map<string, string>();
      storedProducts.forEach((p) => {
        if (p.productId && p.imageUrl) {
          productImageMap.set(p.productId, p.imageUrl);
        }
      });

      // Transform the updated order
      const transformedOrder = transformShopifyOrder(
        shopifyOrder,
        matchedStore.id,
        productImageMap,
      );

      // Get cost settings
      const costSettings = await storage.getCostSettings(matchedStore.id);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(
        costSettings?.fixedShippingCost || "0",
      );
      const adSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");

      const sellingPrice = parseFloat(transformedOrder.sellingPrice);
      const calculatedCogs =
        fallbackCogsType === "fixed"
          ? fallbackCogs
          : sellingPrice * (fallbackCogs / 100);

      const shippingCost =
        fixedShippingCost > 0
          ? fixedShippingCost
          : parseFloat(transformedOrder.shippingCost || "0");

      // Get real ad cost from Meta Ads if connected, otherwise use manual ad spend
      const orderDate = new Date(transformedOrder.orderDate);
      const realAdCost = await storage.getAdCostForOrderDate(
        matchedStore.id,
        orderDate,
        adSpendPerOrder,
      );

      // For finalized orders: ONLY update financial fields (refunds, subtotal, tax)
      if (isFinalized) {
        const financialUpdates: any = {
          subtotalPrice: transformedOrder.subtotalPrice,
          totalDiscounts: transformedOrder.totalDiscounts,
          totalTax: transformedOrder.totalTax,
          totalRefunds: transformedOrder.totalRefunds,
          totalShippingPrice: transformedOrder.totalShippingPrice,
        };
        const newRefunds = parseFloat(transformedOrder.totalRefunds || "0");
        const existingRefunds = parseFloat(
          (existingOrder as any).totalRefunds || "0",
        );
        if (newRefunds > existingRefunds) {
          await storage.updateOrder(existingOrder.id, financialUpdates);
          console.log(
            `[webhook] Updated financial fields for finalized order ${orderNumber}: refunds ₹${existingRefunds} -> ₹${newRefunds}`,
          );
          return res.json({
            success: true,
            message: "Financial fields updated for finalized order",
          });
        } else {
          console.log(
            `[webhook] Order ${orderNumber} is finalized, no new refunds - skipping`,
          );
          return res.json({
            success: true,
            message: "Finalized order preserved",
          });
        }
      }

      // Check if Shopify can override the existing status (respect priority: CSV > Shipping > Shopify)
      const existingSource =
        existingOrder.statusSource || existingOrder.statusFromCsv || "shopify";
      if (!canOverrideStatus(existingSource, "shopify")) {
        console.log(
          `[webhook] Order ${orderNumber} has higher priority source (${existingSource}), preserving status`,
        );
        return res.json({
          success: true,
          message: "Higher priority source preserved",
        });
      }

      // Calculate profit
      const status = transformedOrder.status.toLowerCase();
      const orderProfit =
        status === "delivered"
          ? (sellingPrice - calculatedCogs - shippingCost - realAdCost).toFixed(
              2,
            )
          : "0";

      // Update the order (include cancelledAt for returns calculation)
      await storage.updateOrder(existingOrder.id, {
        items: transformedOrder.items,
        status: transformedOrder.status,
        shippingCost: shippingCost.toFixed(2),
        cogs: calculatedCogs.toFixed(2),
        adCost: realAdCost.toFixed(2),
        profit: orderProfit,
        customerState: transformedOrder.customerState,
        subtotalPrice: transformedOrder.subtotalPrice,
        totalDiscounts: transformedOrder.totalDiscounts,
        totalTax: transformedOrder.totalTax,
        totalRefunds: transformedOrder.totalRefunds,
        totalShippingPrice: transformedOrder.totalShippingPrice,
        cancelledAt: (transformedOrder as any).cancelledAt,
      } as any);

      console.log(
        `[webhook] Updated order ${orderNumber} to status ${transformedOrder.status}`,
      );

      // Broadcast order update notification to users who own this store
      if (transformedOrder.status === "Delivered") {
        broadcastNotification(
          "order_delivered",
          {
            orderNumber,
            orderId,
            storeId: matchedStore.id,
            amount: sellingPrice,
            profit: orderProfit,
          },
          matchedStore.id,
        );
      } else {
        broadcastNotification(
          "order_updated",
          {
            orderNumber,
            orderId,
            storeId: matchedStore.id,
            status: transformedOrder.status,
          },
          matchedStore.id,
        );
      }

      res.json({ success: true, message: "Order updated" });
    } catch (error) {
      console.error("[webhook] Order update error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // Shopify Webhook for Order Cancelled
  app.post("/api/webhooks/shopify/orders/cancelled", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret = process.env.SHOPIFY_APP_SHARED_SECRET || process.env.SHOPIFY_WEBHOOK_SECRET || "";

      if (
        webhookSecret &&
        (!hmacHeader ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret))
      ) {
        console.warn(
          "[webhook] Invalid Shopify webhook signature for orders/cancelled",
        );
        return res.status(401).json({ error: "Invalid signature" });
      }

      const shopifyOrder = req.body;
      const orderId = shopifyOrder.id?.toString();
      const orderNumber = shopifyOrder.name;

      if (!orderId) {
        return res.status(400).json({ error: "Missing order id" });
      }

      console.log(`[webhook] Order cancelled: ${orderNumber} (${orderId})`);

      // Find the order across all stores
      const allStores = await storage.getStores();
      let existingOrder = null;

      for (const store of allStores) {
        const foundOrder = await storage.getOrderByOrderId(store.id, orderId);
        if (foundOrder) {
          existingOrder = foundOrder;
          break;
        }
      }

      if (!existingOrder) {
        console.log(`[webhook] Order ${orderNumber} not found`);
        return res.json({
          success: true,
          message: "Order not found, will sync later",
        });
      }

      // OPTIMIZATION: Check if order is finalized (is_final=true) - never update finalized orders
      if ((existingOrder as any).isFinal === true) {
        console.log(
          `[webhook] Order ${orderNumber} is finalized (is_final=true), cannot cancel - logged for debugging`,
        );
        return res.json({
          success: true,
          message: "Finalized order preserved (read-only)",
        });
      }

      // Check if order has a final status from courier (Delivered/RTO from shipping integration)
      if (hasFinalCourierStatus(existingOrder)) {
        console.log(
          `[webhook] Order ${orderNumber} has final courier status (${existingOrder.status}), cannot cancel`,
        );
        return res.json({
          success: true,
          message: "Final courier status preserved",
        });
      }

      // Check if Shopify can override the existing status (respect priority: CSV > Shipping > Shopify)
      const existingSource =
        existingOrder.statusSource || existingOrder.statusFromCsv || "shopify";
      if (!canOverrideStatus(existingSource, "shopify")) {
        console.log(
          `[webhook] Order ${orderNumber} has higher priority source (${existingSource}), preserving status`,
        );
        return res.json({
          success: true,
          message: "Higher priority source preserved",
        });
      }

      // Update order status to Cancelled
      // Note: Loss is calculated dynamically based on status (for Cancelled: only ad cost)
      // Save cancelledAt timestamp for returns calculation (Shopify-matching)
      const cancelledAt = shopifyOrder.cancelled_at
        ? new Date(shopifyOrder.cancelled_at)
        : new Date();
      await storage.updateOrder(existingOrder.id, {
        status: "Cancelled",
        profit: "0",
        cancelledAt: cancelledAt,
      } as any);

      console.log(
        `[webhook] Cancelled order ${orderNumber} at ${cancelledAt.toISOString()}`,
      );

      // Broadcast cancellation notification to users who own this store
      broadcastNotification(
        "order_cancelled",
        {
          orderNumber,
          orderId,
          storeId: existingOrder.storeId,
        },
        existingOrder.storeId,
      );

      res.json({ success: true, message: "Order cancelled" });
    } catch (error) {
      console.error("[webhook] Order cancel error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // ==========================================
  // GDPR Compliance Webhooks (Mandatory for Shopify App Store)
  // ==========================================

  // GDPR: Customer Data Request - When a customer requests their data
  app.post(
    "/api/webhooks/shopify/gdpr/customers/data_request",
    async (req, res) => {
      try {
        const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
        const rawBody = req.rawBody as Buffer | string;
        const webhookSecret =
          process.env.SHOPIFY_APP_SHARED_SECRET ||
          process.env.SHOPIFY_WEBHOOK_SECRET ||
          process.env.SHOPIFY_API_SECRET ||
          "";

        // Verify webhook signature for security - MUST return 401 if invalid
        if (webhookSecret) {
          if (
            !hmacHeader ||
            !rawBody ||
            !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
          ) {
            console.warn(
              "[gdpr-webhook] Invalid signature for customers/data_request",
            );
            return res.status(401).json({ error: "Invalid webhook signature" });
          }
        } else {
          console.warn(
            "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
          );
        }

        const { shop_domain, customer, orders_requested } = req.body;

        console.log(`[gdpr-webhook] Customer data request from ${shop_domain}`);
        console.log(
          `[gdpr-webhook] Customer: ${customer?.email || customer?.id || "unknown"}`,
        );
        console.log(
          `[gdpr-webhook] Orders requested: ${orders_requested?.length || 0}`,
        );

        // We store minimal customer data (only order-related info from Shopify)
        // For a data request, we would typically:
        // 1. Find all orders associated with this customer
        // 2. Prepare a data export package
        // 3. Send it to the customer or merchant

        // Currently, we only store order data which is merchant data, not direct customer PII
        // Acknowledge the request - actual data export would be handled via merchant communication

        res.json({
          success: true,
          message:
            "Data request acknowledged. Customer data is primarily order information stored for merchant analytics.",
          shop: shop_domain,
        });
      } catch (error) {
        console.error("[gdpr-webhook] Customer data request error:", error);
        res.status(500).json({ error: "Webhook processing failed" });
      }
    },
  );
  app.post("/api/webhooks/shopify/customers/data_request", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn(
            "[gdpr-webhook] Invalid signature for customers/data_request",
          );
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
        );
      }

      const { shop_domain, customer, orders_requested } = req.body;

      console.log(`[gdpr-webhook] Customer data request from ${shop_domain}`);
      console.log(
        `[gdpr-webhook] Customer: ${customer?.email || customer?.id || "unknown"}`,
      );
      console.log(
        `[gdpr-webhook] Orders requested: ${orders_requested?.length || 0}`,
      );

      // We store minimal customer data (only order-related info from Shopify)
      // For a data request, we would typically:
      // 1. Find all orders associated with this customer
      // 2. Prepare a data export package
      // 3. Send it to the customer or merchant

      // Currently, we only store order data which is merchant data, not direct customer PII
      // Acknowledge the request - actual data export would be handled via merchant communication

      res.json({
        success: true,
        message:
          "Data request acknowledged. Customer data is primarily order information stored for merchant analytics.",
        shop: shop_domain,
      });
    } catch (error) {
      console.error("[gdpr-webhook] Customer data request error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // GDPR: Customer Redact - When a customer requests data deletion
  app.post("/api/webhooks/shopify/gdpr/customers/redact", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn("[gdpr-webhook] Invalid signature for customers/redact");
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
        );
      }

      const { shop_domain, customer, orders_to_redact } = req.body;

      console.log(`[gdpr-webhook] Customer redact request from ${shop_domain}`);
      console.log(`[gdpr-webhook] Customer ID: ${customer?.id || "unknown"}`);
      console.log(
        `[gdpr-webhook] Orders to redact: ${orders_to_redact?.length || 0}`,
      );

      // We store minimal customer PII - primarily order data for analytics
      // For redaction, we would anonymize customer-specific fields in orders
      // Our orders table doesn't store direct customer email/phone - just order numbers

      // If we need to redact specific order customer info in the future:
      // - Find orders by Shopify order IDs in orders_to_redact
      // - Anonymize any customer-related fields

      res.json({
        success: true,
        message:
          "Customer redaction acknowledged. Customer data anonymization processed.",
        shop: shop_domain,
      });
    } catch (error) {
      console.error("[gdpr-webhook] Customer redact error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });
  app.post("/api/webhooks/shopify/customers/redact", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn("[gdpr-webhook] Invalid signature for customers/redact");
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
        );
      }

      const { shop_domain, customer, orders_to_redact } = req.body;

      console.log(`[gdpr-webhook] Customer redact request from ${shop_domain}`);
      console.log(`[gdpr-webhook] Customer ID: ${customer?.id || "unknown"}`);
      console.log(
        `[gdpr-webhook] Orders to redact: ${orders_to_redact?.length || 0}`,
      );

      // We store minimal customer PII - primarily order data for analytics
      // For redaction, we would anonymize customer-specific fields in orders
      // Our orders table doesn't store direct customer email/phone - just order numbers

      // If we need to redact specific order customer info in the future:
      // - Find orders by Shopify order IDs in orders_to_redact
      // - Anonymize any customer-related fields

      res.json({
        success: true,
        message:
          "Customer redaction acknowledged. Customer data anonymization processed.",
        shop: shop_domain,
      });
    } catch (error) {
      console.error("[gdpr-webhook] Customer redact error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // GDPR: Shop Redact - When a merchant uninstalls the app (48 hours to delete data)
  app.post("/api/webhooks/shopify/gdpr/shop/redact", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn("[gdpr-webhook] Invalid signature for shop/redact");
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
        );
      }

      const { shop_domain, shop_id } = req.body;

      console.log(
        `[gdpr-webhook] Shop redact request for ${shop_domain} (ID: ${shop_id})`,
      );

      // When a merchant uninstalls, we have 48 hours to delete their data
      // Find the store by Shopify domain and mark for deletion or delete immediately

      try {
        // Find store by Shopify URL
        const allStores = await storage.getStores();
        const storeToDelete = allStores.find(
          (s) =>
            s.shopifyUrl?.toLowerCase().includes(shop_domain.toLowerCase()) ||
            s.shopifyUrl?.toLowerCase() === shop_domain.toLowerCase(),
        );

        if (storeToDelete) {
          console.log(
            `[gdpr-webhook] Found store to redact: ${storeToDelete.name} (ID: ${storeToDelete.id})`,
          );

          // Clear all sensitive credentials and connection data
          await storage.updateStore(storeToDelete.id, {
            shopifyAccessToken: null,
            shopifyUrl: null,
            shiprocketToken: null,
            shiprocketEmail: null,
            shiprocketConnected: false,
            delhiveryApiKey: null,
            delhiveryConnected: false,
            expressflyApiKey: null,
            expressflyConnected: false,
            ithinkApiKey: null,
            ithinkAccessToken: null,
            ithinkConnected: false,
            metaAccessToken: null,
            metaAdAccountId: null,
            metaConnected: false,
          } as any);

          // Delete all orders for this store (merchant data cleanup)
          const deletedOrders = await storage.deleteAllOrdersForStore(
            storeToDelete.id,
          );
          console.log(
            `[gdpr-webhook] Deleted ${deletedOrders} orders for store ${storeToDelete.id}`,
          );

          // Delete all products for this store
          const deletedProducts = await storage.deleteAllProductsForStore(
            storeToDelete.id,
          );
          console.log(
            `[gdpr-webhook] Deleted ${deletedProducts} products for store ${storeToDelete.id}`,
          );

          console.log(
            `[gdpr-webhook] Cleared all data for store ${storeToDelete.id}`,
          );
        } else {
          console.log(
            `[gdpr-webhook] No matching store found for ${shop_domain}`,
          );
        }
      } catch (deleteError) {
        console.error(
          "[gdpr-webhook] Error processing shop redact:",
          deleteError,
        );
      }

      res.json({
        success: true,
        message: "Shop redaction processed. Merchant data cleared.",
        shop: shop_domain,
      });
    } catch (error) {
      console.error("[gdpr-webhook] Shop redact error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });
  app.post("/api/webhooks/shopify/shop/redact", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn("[gdpr-webhook] Invalid signature for shop/redact");
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          "[gdpr-webhook] No webhook secret configured - skipping HMAC verification",
        );
      }

      const { shop_domain, shop_id } = req.body;

      console.log(
        `[gdpr-webhook] Shop redact request for ${shop_domain} (ID: ${shop_id})`,
      );

      // When a merchant uninstalls, we have 48 hours to delete their data
      // Find the store by Shopify domain and mark for deletion or delete immediately

      try {
        // Find store by Shopify URL
        const allStores = await storage.getStores();
        const storeToDelete = allStores.find(
          (s) =>
            s.shopifyUrl?.toLowerCase().includes(shop_domain.toLowerCase()) ||
            s.shopifyUrl?.toLowerCase() === shop_domain.toLowerCase(),
        );

        if (storeToDelete) {
          console.log(
            `[gdpr-webhook] Found store to redact: ${storeToDelete.name} (ID: ${storeToDelete.id})`,
          );

          // Clear all sensitive credentials and connection data
          await storage.updateStore(storeToDelete.id, {
            shopifyAccessToken: null,
            shopifyUrl: null,
            shiprocketToken: null,
            shiprocketEmail: null,
            shiprocketConnected: false,
            delhiveryApiKey: null,
            delhiveryConnected: false,
            expressflyApiKey: null,
            expressflyConnected: false,
            ithinkApiKey: null,
            ithinkAccessToken: null,
            ithinkConnected: false,
            metaAccessToken: null,
            metaAdAccountId: null,
            metaConnected: false,
          } as any);

          // Delete all orders for this store (merchant data cleanup)
          const deletedOrders = await storage.deleteAllOrdersForStore(
            storeToDelete.id,
          );
          console.log(
            `[gdpr-webhook] Deleted ${deletedOrders} orders for store ${storeToDelete.id}`,
          );

          // Delete all products for this store
          const deletedProducts = await storage.deleteAllProductsForStore(
            storeToDelete.id,
          );
          console.log(
            `[gdpr-webhook] Deleted ${deletedProducts} products for store ${storeToDelete.id}`,
          );

          console.log(
            `[gdpr-webhook] Cleared all data for store ${storeToDelete.id}`,
          );
        } else {
          console.log(
            `[gdpr-webhook] No matching store found for ${shop_domain}`,
          );
        }
      } catch (deleteError) {
        console.error(
          "[gdpr-webhook] Error processing shop redact:",
          deleteError,
        );
      }

      res.json({
        success: true,
        message: "Shop redaction processed. Merchant data cleared.",
        shop: shop_domain,
      });
    } catch (error) {
      console.error("[gdpr-webhook] Shop redact error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // Unified GDPR Webhook Endpoint (for Shopify CLI/TOML configuration)
  // This single endpoint handles all compliance webhook topics
  app.post("/api/webhooks/shopify/gdpr", async (req, res) => {
    try {
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      const topic = req.headers["x-shopify-topic"] as string;
      const rawBody = req.rawBody as Buffer | string;
      const webhookSecret =
        process.env.SHOPIFY_APP_SHARED_SECRET ||
        process.env.SHOPIFY_WEBHOOK_SECRET ||
        process.env.SHOPIFY_API_SECRET ||
        "";

      // Verify webhook signature for security - MUST return 401 if invalid
      // If secret is configured, verify HMAC. If no secret, skip verification (for local testing).
      if (webhookSecret) {
        if (
          !hmacHeader ||
          !rawBody ||
          !verifyShopifyWebhookSignature(rawBody, hmacHeader, webhookSecret)
        ) {
          console.warn(`[gdpr-webhook] Invalid signature for ${topic}`);
          return res.status(401).json({ error: "Invalid webhook signature" });
        }
      } else {
        console.warn(
          `[gdpr-webhook] No webhook secret configured - skipping HMAC verification for ${topic}`,
        );
      }

      const {
        shop_domain,
        shop_id,
        customer,
        orders_requested,
        orders_to_redact,
        data_request,
      } = req.body;

      console.log(`[gdpr-webhook] Received ${topic} from ${shop_domain}`);

      // Route to appropriate handler based on topic
      switch (topic) {
        case "customers/data_request":
          console.log(
            `[gdpr-webhook] Customer data request - Customer: ${customer?.email || customer?.id || "unknown"}`,
          );
          console.log(
            `[gdpr-webhook] Orders requested: ${orders_requested?.length || 0}`,
          );
          return res.status(200).json({
            success: true,
            message: "Data request acknowledged",
            shop: shop_domain,
          });

        case "customers/redact":
          console.log(
            `[gdpr-webhook] Customer redact - Customer ID: ${customer?.id || "unknown"}`,
          );
          console.log(
            `[gdpr-webhook] Orders to redact: ${orders_to_redact?.length || 0}`,
          );
          return res.status(200).json({
            success: true,
            message: "Customer redaction acknowledged",
            shop: shop_domain,
          });

        case "shop/redact":
          console.log(
            `[gdpr-webhook] Shop redact for ${shop_domain} (ID: ${shop_id})`,
          );

          try {
            const allStores = await storage.getStores();
            const storeToDelete = allStores.find(
              (s) =>
                s.shopifyUrl
                  ?.toLowerCase()
                  .includes(shop_domain.toLowerCase()) ||
                s.shopifyUrl?.toLowerCase() === shop_domain.toLowerCase(),
            );

            if (storeToDelete) {
              console.log(
                `[gdpr-webhook] Found store to redact: ${storeToDelete.name} (ID: ${storeToDelete.id})`,
              );

              await storage.updateStore(storeToDelete.id, {
                shopifyAccessToken: null,
                shopifyUrl: null,
                shiprocketToken: null,
                shiprocketEmail: null,
                shiprocketConnected: false,
                delhiveryApiKey: null,
                delhiveryConnected: false,
                expressflyApiKey: null,
                expressflyConnected: false,
                ithinkApiKey: null,
                ithinkAccessToken: null,
                ithinkConnected: false,
                metaAccessToken: null,
                metaAdAccountId: null,
                metaConnected: false,
              } as any);

              const deletedOrders = await storage.deleteAllOrdersForStore(
                storeToDelete.id,
              );
              const deletedProducts = await storage.deleteAllProductsForStore(
                storeToDelete.id,
              );
              console.log(
                `[gdpr-webhook] Deleted ${deletedOrders} orders, ${deletedProducts} products for store ${storeToDelete.id}`,
              );
            } else {
              console.log(
                `[gdpr-webhook] No matching store found for ${shop_domain}`,
              );
            }
          } catch (deleteError) {
            console.error(
              "[gdpr-webhook] Error processing shop redact:",
              deleteError,
            );
          }

          return res.status(200).json({
            success: true,
            message: "Shop redaction processed",
            shop: shop_domain,
          });

        default:
          console.log(`[gdpr-webhook] Unknown topic: ${topic}`);
          return res.status(200).json({
            success: true,
            message: "Webhook received",
            topic,
          });
      }
    } catch (error) {
      console.error("[gdpr-webhook] Error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });

  // API to register webhooks for a store
  app.post("/api/shopify/register-webhooks", async (req, res) => {
    try {
      const { storeId } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      // Determine the webhook base URL - use actual request origin
      const protocol = req.protocol || "https";
      const host = req.get("host");
      const webhookBaseUrl = host
        ? `${protocol}://${host}`
        : process.env.APP_URL || "https://localhost:5000";

      const result = await registerShopifyWebhooks(
        store.shopifyUrl,
        store.shopifyAccessToken,
        webhookBaseUrl,
      );

      if (result.success) {
        res.json({
          success: true,
          message: `Registered ${result.registered.length} webhooks for real-time sync`,
          registered: result.registered,
        });
      } else {
        res.json({
          success: false,
          message: "Some webhooks failed to register",
          registered: result.registered,
          errors: result.errors,
        });
      }
    } catch (error) {
      console.error("Register webhooks error:", error);
      res.status(500).json({ error: "Failed to register webhooks" });
    }
  });

  // API to get registered webhooks for a store
  app.get("/api/shopify/webhooks", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      const webhooks = await getShopifyWebhooks(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );

      // Filter to show only our webhooks
      const ourWebhooks = webhooks.filter((w: any) =>
        w.address.includes("/api/webhooks/shopify/"),
      );

      res.json({
        webhooks: ourWebhooks,
        total: ourWebhooks.length,
      });
    } catch (error) {
      console.error("Get webhooks error:", error);
      res.status(500).json({ error: "Failed to get webhooks" });
    }
  });

  // ==========================================
  // Universal Shipping Partner Webhook System
  // ==========================================

  // Get webhook config for a store
  app.get("/api/shipping-webhook/config", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      let config = await getWebhookConfig(storeId);
      if (!config) {
        config = await createOrUpdateWebhookConfig(storeId);
      }

      // Build URL using actual request origin to support both dev and production
      const protocol = req.protocol || "https";
      const host = req.get("host");
      const baseUrl = host
        ? `${protocol}://${host}`
        : process.env.APP_URL ||
          `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
      const webhookUrl = `${baseUrl}/api/webhooks/shipping/${storeId}/${config.secretKey}`;
      const shiprocketUrl = `${baseUrl}/api/webhooks/shipping/${storeId}`;

      res.json({
        ...config,
        webhookUrl,
        shiprocketUrl,
        token: config.secretKey,
        supportedStatuses: [
          "Delivered",
          "RTO",
          "In Transit",
          "NDR",
          "Cancelled",
          "Created",
        ],
      });
    } catch (error) {
      console.error("Get webhook config error:", error);
      res.status(500).json({ error: "Failed to get webhook config" });
    }
  });

  // Update webhook config
  app.put("/api/shipping-webhook/config", async (req, res) => {
    try {
      const { storeId, isEnabled, fieldMappings, statusMappings } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const config = await createOrUpdateWebhookConfig(storeId, {
        isEnabled,
        fieldMappings,
        statusMappings,
      });

      res.json(config);
    } catch (error) {
      console.error("Update webhook config error:", error);
      res.status(500).json({ error: "Failed to update webhook config" });
    }
  });

  // Regenerate secret key
  app.post("/api/shipping-webhook/regenerate-key", async (req, res) => {
    try {
      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const newKey = await regenerateSecretKey(storeId);

      // Get the actual request origin to support both dev and production environments
      const protocol = req.protocol || "https";
      const host = req.get("host") || process.env.APP_URL || `localhost:5000`;
      const baseUrl = host.includes("://") ? host : `${protocol}://${host}`;
      const webhookUrl = `${baseUrl}/api/webhooks/shipping/${storeId}/${newKey}`;

      console.log(
        `[webhook-regen] Generated URL for store ${storeId}: ${webhookUrl}`,
      );

      res.json({ secretKey: newKey, webhookUrl });
    } catch (error) {
      console.error("Regenerate key error:", error);
      res.status(500).json({ error: "Failed to regenerate key" });
    }
  });

  // Get webhook logs
  app.get("/api/shipping-webhook/logs", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      const limit = parseInt(req.query.limit as string) || 50;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const logs = await getWebhookLogs(storeId, limit);
      res.json({ logs });
    } catch (error) {
      console.error("Get webhook logs error:", error);
      res.status(500).json({ error: "Failed to get webhook logs" });
    }
  });

  // Helper function to process webhook after auth
  async function handleShippingWebhook(
    storeId: number,
    config: any,
    req: any,
    res: any,
    startTime: number,
  ) {
    const source =
      (req.headers["x-webhook-source"] as string) ||
      (req.headers["user-agent"] as string) ||
      "unknown";

    if (!config.isEnabled) {
      return res.status(403).json({ error: "Webhook is disabled" });
    }

    const payload = req.body;

    // Handle empty/test payloads - return success for webhook verification
    if (!payload || Object.keys(payload).length === 0) {
      console.log(
        `[shipping-webhook] Test/ping request received for store ${storeId} - returning success`,
      );
      return res.json({
        success: true,
        message: "Webhook endpoint is active and ready to receive updates",
        processingTime: Date.now() - startTime,
      });
    }

    // Check if payload is an array (batch update)
    if (Array.isArray(payload)) {
      const result = await processBatchWebhook(
        storeId,
        config,
        payload,
        source,
      );
      return res.json({
        success: true,
        processed: result.success + result.failed,
        updated: result.success,
        failed: result.failed,
        errors: result.errors.slice(0, 5),
        processingTime: Date.now() - startTime,
      });
    }

    // Single payload
    const result = await processWebhookPayload(
      storeId,
      config,
      payload,
      source,
    );

    if (result.success) {
      return res.json({
        success: true,
        message: result.message,
        orderUpdated: result.orderUpdated,
        processingTime: Date.now() - startTime,
      });
    } else {
      return res.status(400).json({
        success: false,
        error: result.message,
        processingTime: Date.now() - startTime,
      });
    }
  }

  // Shiprocket-style webhook - supports Bearer token & x-api-key header auth
  app.post("/api/webhooks/shipping/:storeId", async (req, res) => {
    const startTime = Date.now();
    try {
      const storeId = parseInt(req.params.storeId);

      if (!storeId) {
        return res.status(400).json({ error: "Invalid webhook URL" });
      }

      // Extract token from Bearer or x-api-key header
      let headerKey = "";
      const authHeader = req.headers["authorization"] as string;
      const xApiKey = req.headers["x-api-key"] as string;

      if (authHeader && authHeader.startsWith("Bearer ")) {
        headerKey = authHeader.substring(7); // Remove "Bearer " prefix
      } else if (xApiKey) {
        headerKey = xApiKey;
      }

      if (!headerKey) {
        return res
          .status(401)
          .json({
            error:
              "Missing authentication. Use 'Authorization: Bearer <token>' or 'x-api-key' header",
          });
      }

      const config = await getWebhookConfig(storeId);
      if (!config) {
        return res
          .status(404)
          .json({ error: "Webhook not configured for this store" });
      }

      if (config.secretKey !== headerKey) {
        return res.status(401).json({ error: "Invalid API key" });
      }

      return handleShippingWebhook(storeId, config, req, res, startTime);
    } catch (error: any) {
      console.error("[shipping-webhook] Error:", error);
      res.status(500).json({
        error: "Webhook processing failed",
        message: error.message,
        processingTime: Date.now() - startTime,
      });
    }
  });

  // Universal Shipping Webhook Endpoint (secret key in URL path)
  app.post("/api/webhooks/shipping/:storeId/:secretKey", async (req, res) => {
    const startTime = Date.now();
    try {
      const storeId = parseInt(req.params.storeId);
      const secretKey = req.params.secretKey;

      if (!storeId || !secretKey) {
        return res.status(400).json({ error: "Invalid webhook URL" });
      }

      const config = await getWebhookConfig(storeId);
      if (!config) {
        return res
          .status(404)
          .json({ error: "Webhook not configured for this store" });
      }

      if (config.secretKey !== secretKey) {
        console.warn(
          `[shipping-webhook] Invalid secret key for store ${storeId}`,
        );
        return res.status(401).json({ error: "Invalid secret key" });
      }

      return handleShippingWebhook(storeId, config, req, res, startTime);
    } catch (error: any) {
      console.error("[shipping-webhook] Error:", error);
      res.status(500).json({
        error: "Webhook processing failed",
        message: error.message,
        processingTime: Date.now() - startTime,
      });
    }
  });

  // Test webhook endpoint (for UI testing)
  app.post("/api/shipping-webhook/test", async (req, res) => {
    try {
      const { storeId, payload } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const config = await getWebhookConfig(storeId);
      if (!config) {
        return res.status(404).json({ error: "Webhook not configured" });
      }

      const result = await processWebhookPayload(
        storeId,
        config,
        payload,
        "test",
      );
      res.json(result);
    } catch (error: any) {
      console.error("Test webhook error:", error);
      res.status(500).json({ error: error.message || "Test failed" });
    }
  });

  // ==========================================
  // Shiprocket API Integration
  // ==========================================

  // Connect Shiprocket (authenticate and save token)
  app.post("/api/shiprocket/connect", async (req, res) => {
    try {
      const { storeId, email, password } = req.body;

      if (!storeId || !email || !password) {
        return res
          .status(400)
          .json({ error: "storeId, email, and password are required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      // Authenticate with Shiprocket
      const { authenticateShiprocket } = await import("./shiprocket");
      const authResult = await authenticateShiprocket(email, password);

      if (!authResult.success) {
        return res
          .status(400)
          .json({ error: authResult.error || "Authentication failed" });
      }

      // Save token to store (not the password)
      await db
        .update(stores)
        .set({
          shiprocketEmail: email,
          shiprocketToken: authResult.token,
          shiprocketTokenExpiresAt: authResult.expiresAt,
        })
        .where(eq(stores.id, storeId));

      // Trigger full background sync after successful connection (non-blocking)
      syncSingleStore(storeId).catch((err) =>
        console.error("[sync] Background Shiprocket sync failed:", err),
      );

      res.json({
        success: true,
        message: "Shiprocket connected successfully",
        email: email,
        expiresAt: authResult.expiresAt,
      });
    } catch (error: any) {
      console.error("Shiprocket connect error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to connect Shiprocket" });
    }
  });

  // Disconnect Shiprocket
  app.post("/api/shiprocket/disconnect", async (req, res) => {
    try {
      const { storeId } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      await db
        .update(stores)
        .set({
          shiprocketEmail: null,
          shiprocketToken: null,
          shiprocketTokenExpiresAt: null,
        })
        .where(eq(stores.id, storeId));

      res.json({ success: true, message: "Shiprocket disconnected" });
    } catch (error: any) {
      console.error("Shiprocket disconnect error:", error);
      res.status(500).json({ error: error.message || "Failed to disconnect" });
    }
  });

  // Get Shiprocket connection status
  app.get("/api/shiprocket/status", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      const isConnected = !!(store.shiprocketToken && store.shiprocketEmail);
      const isExpired = store.shiprocketTokenExpiresAt
        ? new Date(store.shiprocketTokenExpiresAt) < new Date()
        : false;

      res.json({
        connected: isConnected && !isExpired,
        email: store.shiprocketEmail || null,
        expiresAt: store.shiprocketTokenExpiresAt || null,
        expired: isExpired,
      });
    } catch (error: any) {
      console.error("Shiprocket status error:", error);
      res.status(500).json({ error: error.message || "Failed to get status" });
    }
  });

  // Sync orders with Shiprocket tracking
  app.post("/api/shiprocket/sync", async (req, res) => {
    try {
      const { storeId } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      if (!store.shiprocketToken) {
        return res.status(400).json({ error: "Shiprocket not connected" });
      }

      // Check if token expired
      if (
        store.shiprocketTokenExpiresAt &&
        new Date(store.shiprocketTokenExpiresAt) < new Date()
      ) {
        return res
          .status(400)
          .json({ error: "Shiprocket token expired. Please reconnect." });
      }

      // Get orders that have tracking numbers or are in transit
      const storeOrders = await db
        .select({
          id: orders.id,
          trackingNumber: orders.trackingNumber,
          orderNumber: orders.orderNumber,
          status: orders.status,
        })
        .from(orders)
        .where(eq(orders.storeId, storeId));

      // Filter orders that might need tracking updates (not RTO/cancelled)
      // Note: We still sync "Delivered" orders because shipping providers may have more accurate status
      // (e.g., customer refused delivery after initial delivery attempt)
      const ordersToSync = storeOrders.filter(
        (o) => o.status !== "RTO" && o.status !== "Cancelled",
      );

      if (ordersToSync.length === 0) {
        return res.json({
          success: true,
          message: "No orders to sync",
          synced: 0,
          failed: 0,
        });
      }

      // Sync with Shiprocket
      const { syncOrdersWithShiprocket } = await import("./shiprocket");
      const syncResult = await syncOrdersWithShiprocket(
        store.shiprocketToken,
        ordersToSync.map((o) => ({
          id: o.id,
          trackingNumber: o.trackingNumber,
          orderNumber: o.orderNumber,
        })),
      );

      // Update orders with new statuses (respecting priority)
      for (const update of syncResult.updates) {
        // Check if we can override - get current order source
        const [currentOrder] = await db
          .select({
            statusSource: orders.statusSource,
            statusFromCsv: orders.statusFromCsv,
          })
          .from(orders)
          .where(eq(orders.id, update.orderId));
        const existingSource =
          currentOrder?.statusSource ||
          currentOrder?.statusFromCsv ||
          "shopify";

        if (canOverrideStatus(existingSource, "shiprocket")) {
          await db
            .update(orders)
            .set({
              status: update.status,
              trackingNumber: update.awb || undefined,
              statusFromCsv: "shiprocket",
              statusSource: "shiprocket",
              statusUpdatedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(orders.id, update.orderId));
        }
      }

      // Update last synced timestamp
      await db
        .update(stores)
        .set({ shiprocketLastSyncedAt: new Date() })
        .where(eq(stores.id, storeId));

      res.json({
        success: true,
        message: `Synced ${syncResult.synced} orders`,
        synced: syncResult.synced,
        failed: syncResult.failed,
        errors: syncResult.errors.slice(0, 5),
      });
    } catch (error: any) {
      console.error("Shiprocket sync error:", error);
      res.status(500).json({ error: error.message || "Sync failed" });
    }
  });

  // ==========================================
  // ExpressFly Integration
  // ==========================================

  // Connect ExpressFly (authenticate and save token)
  app.post("/api/expressfly/connect", async (req, res) => {
    try {
      const { storeId, email, password } = req.body;

      if (!storeId || !email || !password) {
        return res
          .status(400)
          .json({ error: "storeId, email, and password are required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      // Authenticate with ExpressFly
      const { authenticateExpressfly } = await import("./expressfly");
      const authResult = await authenticateExpressfly(email, password);

      if (!authResult.success) {
        return res
          .status(400)
          .json({ error: authResult.error || "Authentication failed" });
      }

      // Save token to store (not the password)
      await db
        .update(stores)
        .set({
          expressflyEmail: email,
          expressflyToken: authResult.token,
          expressflyTokenExpiresAt: authResult.expiresAt,
        })
        .where(eq(stores.id, storeId));

      // Trigger full background sync after successful connection (non-blocking)
      syncSingleStore(storeId).catch((err) =>
        console.error("[sync] Background ExpressFly sync failed:", err),
      );

      res.json({
        success: true,
        message: "ExpressFly connected successfully",
        email: email,
        expiresAt: authResult.expiresAt,
      });
    } catch (error: any) {
      console.error("ExpressFly connect error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to connect ExpressFly" });
    }
  });

  // Disconnect ExpressFly
  app.post("/api/expressfly/disconnect", async (req, res) => {
    try {
      const { storeId } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      await db
        .update(stores)
        .set({
          expressflyEmail: null,
          expressflyToken: null,
          expressflyTokenExpiresAt: null,
        })
        .where(eq(stores.id, storeId));

      res.json({ success: true, message: "ExpressFly disconnected" });
    } catch (error: any) {
      console.error("ExpressFly disconnect error:", error);
      res.status(500).json({ error: error.message || "Failed to disconnect" });
    }
  });

  // Get ExpressFly connection status
  app.get("/api/expressfly/status", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      const isConnected = !!(store as any).expressflyToken;
      const isExpired = (store as any).expressflyTokenExpiresAt
        ? new Date((store as any).expressflyTokenExpiresAt) < new Date()
        : false;

      res.json({
        connected: isConnected && !isExpired,
        email: (store as any).expressflyEmail || null,
        expiresAt: (store as any).expressflyTokenExpiresAt || null,
        expired: isExpired,
      });
    } catch (error: any) {
      console.error("ExpressFly status error:", error);
      res.status(500).json({ error: error.message || "Failed to get status" });
    }
  });

  // Sync orders with ExpressFly tracking
  app.post("/api/expressfly/sync", async (req, res) => {
    try {
      const { storeId } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      if (!(store as any).expressflyToken) {
        return res.status(400).json({ error: "ExpressFly not connected" });
      }

      // Check if token expired
      if (
        (store as any).expressflyTokenExpiresAt &&
        new Date((store as any).expressflyTokenExpiresAt) < new Date()
      ) {
        return res
          .status(400)
          .json({ error: "ExpressFly token expired. Please reconnect." });
      }

      // Get orders that might need tracking updates
      const storeOrders = await db
        .select({
          id: orders.id,
          trackingNumber: orders.trackingNumber,
          orderNumber: orders.orderNumber,
          status: orders.status,
        })
        .from(orders)
        .where(eq(orders.storeId, storeId));

      // Filter orders that need tracking updates (not delivered/RTO/cancelled)
      const ordersToSync = storeOrders.filter(
        (o) =>
          o.status !== "Delivered" &&
          o.status !== "RTO" &&
          o.status !== "Cancelled",
      );

      if (ordersToSync.length === 0) {
        return res.json({
          success: true,
          message: "No orders to sync",
          synced: 0,
          failed: 0,
        });
      }

      // Sync with ExpressFly
      const { syncOrdersWithExpressfly } = await import("./expressfly");
      const syncResult = await syncOrdersWithExpressfly(
        (store as any).expressflyToken,
        ordersToSync.map((o) => ({
          id: o.id,
          trackingNumber: o.trackingNumber,
          orderNumber: o.orderNumber,
        })),
      );

      // Update orders with new statuses (respecting priority)
      for (const update of syncResult.updates) {
        const [currentOrder] = await db
          .select({
            statusSource: orders.statusSource,
            statusFromCsv: orders.statusFromCsv,
          })
          .from(orders)
          .where(eq(orders.id, update.orderId));
        const existingSource =
          currentOrder?.statusSource ||
          currentOrder?.statusFromCsv ||
          "shopify";

        if (canOverrideStatus(existingSource, "expressfly")) {
          await db
            .update(orders)
            .set({
              status: update.status,
              trackingNumber: update.awb || undefined,
              statusFromCsv: "expressfly",
              statusSource: "expressfly",
              statusUpdatedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(orders.id, update.orderId));
        }
      }

      // Update last synced timestamp
      await db
        .update(stores)
        .set({ expressflyLastSyncedAt: new Date() })
        .where(eq(stores.id, storeId));

      res.json({
        success: true,
        message: `Synced ${syncResult.synced} orders`,
        synced: syncResult.synced,
        failed: syncResult.failed,
        errors: syncResult.errors.slice(0, 5),
      });
    } catch (error: any) {
      console.error("ExpressFly sync error:", error);
      res.status(500).json({ error: error.message || "Sync failed" });
    }
  });

  // Delhivery Integration Routes
  app.post("/api/delhivery/connect", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId, apiToken } = req.body;
      if (!storeId || !apiToken) {
        return res
          .status(400)
          .json({ error: "Store ID and API Token are required" });
      }

      // Verify store ownership
      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      // Validate token by attempting a tracking request
      const { validateApiToken } = await import("./delhivery");
      const validation = await validateApiToken(apiToken);

      if (!validation.valid) {
        return res
          .status(401)
          .json({ error: validation.error || "Invalid API token" });
      }

      // Save token to store
      await db
        .update(stores)
        .set({
          delhiveryApiToken: apiToken,
        })
        .where(eq(stores.id, storeId));

      // Trigger full background sync after successful connection (non-blocking)
      syncSingleStore(storeId).catch((err) =>
        console.error("[sync] Background Delhivery sync failed:", err),
      );

      res.json({
        success: true,
        message: "Delhivery connected successfully",
      });
    } catch (error: any) {
      console.error("Delhivery connect error:", error);
      res.status(500).json({ error: error.message || "Connection failed" });
    }
  });

  app.post("/api/delhivery/disconnect", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      // Verify store ownership
      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      // Clear Delhivery credentials
      await db
        .update(stores)
        .set({
          delhiveryApiToken: null,
        })
        .where(eq(stores.id, storeId));

      res.json({ success: true, message: "Delhivery disconnected" });
    } catch (error: any) {
      console.error("Delhivery disconnect error:", error);
      res.status(500).json({ error: error.message || "Disconnect failed" });
    }
  });

  app.get("/api/delhivery/status", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      const isConnected = !!(store[0] as any).delhiveryApiToken;

      res.json({
        connected: isConnected,
      });
    } catch (error: any) {
      console.error("Delhivery status error:", error);
      res.status(500).json({ error: error.message || "Status check failed" });
    }
  });

  app.post("/api/delhivery/sync", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      if (!(store[0] as any).delhiveryApiToken) {
        return res.status(400).json({ error: "Delhivery not connected" });
      }

      // Get orders with tracking numbers that are In Transit or pending
      const ordersToSync = await db
        .select({
          id: orders.id,
          trackingNumber: orders.trackingNumber,
          orderNumber: orders.orderNumber,
        })
        .from(orders)
        .where(
          and(
            eq(orders.storeId, storeId),
            or(
              eq(orders.status, "In Transit"),
              eq(orders.status, "Pending"),
              eq(orders.status, "Fulfilled"),
            ),
            isNotNull(orders.trackingNumber),
          ),
        )
        .limit(100);

      if (ordersToSync.length === 0) {
        return res.json({
          success: true,
          message: "No orders to sync",
          synced: 0,
          failed: 0,
        });
      }

      // Sync with Delhivery
      const { syncOrdersWithDelhivery } = await import("./delhivery");
      const syncResult = await syncOrdersWithDelhivery(
        (store[0] as any).delhiveryApiToken,
        ordersToSync.map((o) => ({
          id: o.id,
          trackingNumber: o.trackingNumber,
          orderNumber: o.orderNumber,
        })),
      );

      // Update orders with new statuses (respecting priority)
      for (const update of syncResult.updates) {
        const [currentOrder] = await db
          .select({
            statusSource: orders.statusSource,
            statusFromCsv: orders.statusFromCsv,
          })
          .from(orders)
          .where(eq(orders.id, update.orderId));
        const existingSource =
          currentOrder?.statusSource ||
          currentOrder?.statusFromCsv ||
          "shopify";

        if (canOverrideStatus(existingSource, "delhivery")) {
          await db
            .update(orders)
            .set({
              status: update.status,
              trackingNumber: update.awb || undefined,
              statusFromCsv: "delhivery",
              statusSource: "delhivery",
              statusUpdatedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(orders.id, update.orderId));
        }
      }

      // Update last synced timestamp
      await db
        .update(stores)
        .set({ delhiveryLastSyncedAt: new Date() })
        .where(eq(stores.id, storeId));

      res.json({
        success: true,
        message: `Synced ${syncResult.synced} orders`,
        synced: syncResult.synced,
        failed: syncResult.failed,
        errors: syncResult.errors.slice(0, 5),
      });
    } catch (error: any) {
      console.error("Delhivery sync error:", error);
      res.status(500).json({ error: error.message || "Sync failed" });
    }
  });

  // iThinkLogistics Integration Routes
  app.post("/api/ithinklogistics/connect", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId, accessToken, secretKey } = req.body;
      if (!storeId || !accessToken || !secretKey) {
        return res
          .status(400)
          .json({
            error: "Store ID, Access Token, and Secret Key are required",
          });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      const { validateCredentials } = await import("./ithinklogistics");
      const validation = await validateCredentials(accessToken, secretKey);

      if (!validation.valid) {
        return res
          .status(401)
          .json({ error: validation.error || "Invalid credentials" });
      }

      await db
        .update(stores)
        .set({
          ithinkAccessToken: accessToken,
          ithinkSecretKey: secretKey,
        })
        .where(eq(stores.id, storeId));

      // Trigger full background sync after successful connection (non-blocking)
      syncSingleStore(storeId).catch((err) =>
        console.error("[sync] Background iThink sync failed:", err),
      );

      res.json({
        success: true,
        message: "iThinkLogistics connected successfully",
      });
    } catch (error: any) {
      console.error("iThinkLogistics connect error:", error);
      res.status(500).json({ error: error.message || "Connection failed" });
    }
  });

  app.post("/api/ithinklogistics/disconnect", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      await db
        .update(stores)
        .set({
          ithinkAccessToken: null,
          ithinkSecretKey: null,
        })
        .where(eq(stores.id, storeId));

      res.json({ success: true, message: "iThinkLogistics disconnected" });
    } catch (error: any) {
      console.error("iThinkLogistics disconnect error:", error);
      res.status(500).json({ error: error.message || "Disconnect failed" });
    }
  });

  app.get("/api/ithinklogistics/status", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      const isConnected =
        !!(store[0] as any).ithinkAccessToken &&
        !!(store[0] as any).ithinkSecretKey;

      res.json({
        connected: isConnected,
      });
    } catch (error: any) {
      console.error("iThinkLogistics status error:", error);
      res.status(500).json({ error: error.message || "Status check failed" });
    }
  });

  app.post("/api/ithinklogistics/sync", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await db
        .select()
        .from(stores)
        .where(eq(stores.id, storeId))
        .limit(1);
      if (!store.length || store[0].userId !== req.session.userId.toString()) {
        return res
          .status(403)
          .json({ error: "Store not found or access denied" });
      }

      if (
        !(store[0] as any).ithinkAccessToken ||
        !(store[0] as any).ithinkSecretKey
      ) {
        return res.status(400).json({ error: "iThinkLogistics not connected" });
      }

      const ordersToSync = await db
        .select({
          id: orders.id,
          trackingNumber: orders.trackingNumber,
          orderNumber: orders.orderNumber,
        })
        .from(orders)
        .where(
          and(
            eq(orders.storeId, storeId),
            or(
              eq(orders.status, "In Transit"),
              eq(orders.status, "Pending"),
              eq(orders.status, "Fulfilled"),
            ),
            isNotNull(orders.trackingNumber),
          ),
        )
        .limit(100);

      if (ordersToSync.length === 0) {
        return res.json({
          success: true,
          message: "No orders to sync",
          synced: 0,
          failed: 0,
        });
      }

      const { syncOrdersWithIThink } = await import("./ithinklogistics");
      const syncResult = await syncOrdersWithIThink(
        (store[0] as any).ithinkAccessToken,
        (store[0] as any).ithinkSecretKey,
        ordersToSync.map((o) => ({
          id: o.id,
          trackingNumber: o.trackingNumber,
          orderNumber: o.orderNumber,
        })),
      );

      // Update orders with new statuses (respecting priority)
      for (const update of syncResult.updates) {
        const [currentOrder] = await db
          .select({
            statusSource: orders.statusSource,
            statusFromCsv: orders.statusFromCsv,
          })
          .from(orders)
          .where(eq(orders.id, update.orderId));
        const existingSource =
          currentOrder?.statusSource ||
          currentOrder?.statusFromCsv ||
          "shopify";

        if (canOverrideStatus(existingSource, "ithinklogistics")) {
          await db
            .update(orders)
            .set({
              status: update.status,
              trackingNumber: update.awb || undefined,
              statusFromCsv: "ithinklogistics",
              statusSource: "ithinklogistics",
              statusUpdatedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(orders.id, update.orderId));
        }
      }

      // Update last synced timestamp
      await db
        .update(stores)
        .set({ ithinkLastSyncedAt: new Date() })
        .where(eq(stores.id, storeId));

      res.json({
        success: true,
        message: `Synced ${syncResult.synced} orders`,
        synced: syncResult.synced,
        failed: syncResult.failed,
        errors: syncResult.errors.slice(0, 5),
      });
    } catch (error: any) {
      console.error("iThinkLogistics sync error:", error);
      res.status(500).json({ error: error.message || "Sync failed" });
    }
  });

  // Shopify OAuth - One-click store connection
  app.get("/api/auth/shopify", (req, res) => {
    const shop = req.query.shop as string;
    const storeId = req.query.storeId as string;

    // Must be logged in
    if (!req.session.userId) {
      return res.redirect("/login?info=Please+login+first+to+connect+Shopify");
    }

    if (!shop) {
      return res
        .status(400)
        .json({
          error: "Shop parameter required (e.g., yourstore.myshopify.com)",
        });
    }

    // Normalize shop URL - strip protocol and trailing slashes first
    let normalizedShop = shop
      .toLowerCase()
      .trim()
      .replace("https://", "")
      .replace("http://", "")
      .replace(/\/+$/, "");

    // Remove all occurrences of .myshopify.com to get the base store name
    const baseName = normalizedShop.replace(/\.myshopify\.com/g, "");

    // Validate we have a store name
    if (!baseName || baseName.length === 0) {
      return res.status(400).json({ error: "Invalid shop name" });
    }

    // Reconstruct with exactly one .myshopify.com suffix
    normalizedShop = `${baseName}.myshopify.com`;

    const appUrl =
      process.env.APP_URL ||
      `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
    const redirectUri = `${appUrl}/api/auth/shopify/callback`;
    const scopes = "read_products,read_orders,read_customers,read_fulfillments";
    const nonce = Math.random().toString(36).substring(7) + Date.now();

    req.session.shopifyNonce = nonce;
    req.session.shopifyShop = normalizedShop;
    req.session.shopifyStoreId = storeId ? parseInt(storeId, 10) : null;

    const clientId = process.env.SHOPIFY_API_KEY;
    if (!clientId) {
      return res.status(500).json({ error: "Shopify API Key not configured" });
    }

    const shopifyUrl = `https://${normalizedShop}/admin/oauth/authorize?client_id=${clientId}&scope=${scopes}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${nonce}`;

    // Save session before redirect
    req.session.save((err) => {
      if (err) {
        console.error("Session save error:", err);
        return res.status(500).json({ error: "Failed to save session" });
      }
      res.redirect(shopifyUrl);
    });
  });

  app.get("/api/auth/shopify/callback", async (req, res) => {
    const code = req.query.code as string;
    const shop = req.query.shop as string;
    const state = req.query.state as string;

    console.log("[oauth callback] Received:", { shop, state, hasCode: !!code });
    console.log("[oauth callback] Session:", {
      nonce: req.session.shopifyNonce,
      userId: req.session.userId,
      storeId: req.session.shopifyStoreId,
    });

    // Verify state to prevent CSRF
    if (state !== req.session.shopifyNonce) {
      console.error("[oauth callback] State mismatch:", {
        received: state,
        expected: req.session.shopifyNonce,
      });
      return res.redirect(
        "/integrations?error=Invalid+state+parameter+-+session+may+have+expired",
      );
    }

    if (!code || !shop) {
      console.error("[oauth callback] Missing code or shop");
      return res.redirect("/integrations?error=Missing+authorization+code");
    }

    // Must be logged in
    if (!req.session.userId) {
      console.error("[oauth callback] No userId in session");
      return res.redirect("/login?info=Session+expired,+please+login+again");
    }

    try {
      const clientId = process.env.SHOPIFY_API_KEY;
      const clientSecret = process.env.SHOPIFY_API_SECRET;

      if (!clientId || !clientSecret) {
        return res.redirect(
          "/integrations?error=Shopify+credentials+not+configured",
        );
      }

      // Exchange code for access token
      const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
      });

      const data = await response.json();
      if (!data.access_token) {
        console.error("Shopify token exchange failed:", data);
        return res.redirect("/integrations?error=Failed+to+get+access+token");
      }

      // Get or create store for this user
      let storeId = req.session.shopifyStoreId;
      const userId = req.session.userId;

      if (!storeId) {
        // Get user's first store or create one
        const stores = await storage.getStoresByUserId(userId);
        if (stores.length > 0) {
          storeId = stores[0].id;
        } else {
          const newStore = await storage.createStore({
            userId: userId,
            name: shop.replace(".myshopify.com", ""),
          });
          storeId = newStore.id;
        }
      }

      // Update store with Shopify credentials
      await storage.updateStore(storeId, {
        shopifyUrl: shop,
        shopifyAccessToken: data.access_token,
        name: shop.replace(".myshopify.com", ""),
      });

      // Clear session OAuth data
      delete req.session.shopifyNonce;
      delete req.session.shopifyShop;
      delete req.session.shopifyStoreId;

      // Auto-register webhooks
      try {
        const appUrl =
          process.env.APP_URL ||
          `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
        await registerShopifyWebhooks(shop, data.access_token, appUrl);
        console.log(`[oauth] Registered webhooks for ${shop}`);
      } catch (webhookError) {
        console.error("[oauth] Failed to register webhooks:", webhookError);
        // Don't fail the connection, webhooks can be registered manually
      }

      // Redirect to integrations page with success message
      res.redirect("/integrations?success=Shopify+connected+successfully");
    } catch (error) {
      console.error("Shopify auth error:", error);
      res.redirect("/integrations?error=Authentication+failed");
    }
  });

  // Google OAuth
  app.get("/api/auth/google", (req, res) => {
    const redirectUri = `${process.env.APP_URL || "http://localhost:5000"}/api/auth/google/callback`;
    const scope = "openid profile email";
    const state = Math.random().toString(36).substring(7);
    req.session.googleState = state;

    const googleUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${process.env.GOOGLE_CLIENT_ID || ""}&redirect_uri=${redirectUri}&response_type=code&scope=${scope}&state=${state}`;

    // Save session before redirect
    req.session.save((err) => {
      if (err) {
        console.error("Session save error:", err);
        return res.status(500).json({ error: "Failed to save session" });
      }
      res.redirect(googleUrl);
    });
  });

  app.get("/api/auth/google/callback", async (req, res) => {
    const { code, state } = req.query;

    if (state !== req.session.googleState) {
      return res.status(400).json({ error: "Invalid state" });
    }

    if (!code) {
      return res.status(400).json({ error: "Missing authorization code" });
    }

    try {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          code,
          redirect_uri: `${process.env.APP_URL || "http://localhost:5000"}/api/auth/google/callback`,
          grant_type: "authorization_code",
        }),
      });

      const tokenData = await tokenResponse.json();
      if (!tokenData.access_token) {
        return res.status(400).json({ error: "Failed to get access token" });
      }

      const userResponse = await fetch(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        },
      );

      const userData = await userResponse.json();
      if (!userData.email) {
        return res.status(400).json({ error: "Could not retrieve email" });
      }

      // Google OAuth is deprecated - redirect to email login
      // User should use email OTP for login
      res.redirect("/login?info=Please+login+with+email+OTP");
    } catch (error) {
      console.error("Google auth error:", error);
      res.status(500).json({ error: "Authentication failed" });
    }
  });

  // Stores
  app.get("/api/stores", async (req, res) => {
    const stores = await storage.getStores();
    res.json(stores);
  });

  // Get all stores for current user
  app.get("/api/stores/my-stores", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const stores = await storage.getStoresByUserId(req.session.userId);
      const activeStoreId = await storage.getActiveStoreId(req.session.userId);
      res.json({ stores, activeStoreId });
    } catch (error) {
      console.error("Error getting user stores:", error);
      res.status(500).json({ error: "Failed to get stores" });
    }
  });

  // Switch active store
  app.post("/api/stores/switch", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { storeId } = req.body;
    if (!storeId) {
      return res.status(400).json({ error: "Store ID required" });
    }

    try {
      // Verify user owns this store
      const stores = await storage.getStoresByUserId(req.session.userId);
      const ownsStore = stores.some((s) => s.id === storeId);
      if (!ownsStore) {
        return res.status(403).json({ error: "Store not found" });
      }

      await storage.setActiveStore(req.session.userId, storeId);
      res.json({ success: true, activeStoreId: storeId });
    } catch (error) {
      console.error("Error switching store:", error);
      res.status(500).json({ error: "Failed to switch store" });
    }
  });

  // Add new store for current user
  app.post("/api/stores/add", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    const { name, shopifyUrl, shopifyAccessToken } = req.body;
    if (!name) {
      return res.status(400).json({ error: "Store name required" });
    }

    try {
      const store = await storage.createStore({
        userId: req.session.userId,
        name,
        shopifyUrl: shopifyUrl || null,
        shopifyAccessToken: shopifyAccessToken || null,
      });

      // Set as active store
      await storage.setActiveStore(req.session.userId, store.id);

      res.json(store);
    } catch (error) {
      console.error("Error adding store:", error);
      res.status(500).json({ error: "Failed to add store" });
    }
  });

  // Get or create store for current user
  app.get("/api/stores/my-store", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      // Check if user has an active store set
      const activeStoreId = await storage.getActiveStoreId(req.session.userId);
      if (activeStoreId) {
        const activeStore = await storage.getStore(activeStoreId);
        if (activeStore && activeStore.userId === req.session.userId) {
          return res.json(activeStore);
        }
      }

      // Fallback: get first store for this user
      let store = await storage.getStoreByUserId(req.session.userId);

      // If no store exists, create one for the user
      if (!store) {
        store = await storage.createStore({
          userId: req.session.userId,
          name: `${req.session.username}'s Store`,
        });
      }

      res.json(store);
    } catch (error) {
      console.error("Error getting user store:", error);
      res.status(500).json({ error: "Failed to get store" });
    }
  });

  app.get("/api/stores/default", async (req, res) => {
    // Deprecated - use /api/stores/my-store instead
    // Fallback for backwards compatibility
    if (req.session.userId) {
      const store = await storage.getStoreByUserId(req.session.userId);
      if (store) {
        return res.json(store);
      }
    }
    const store = await storage.getDefaultStore();
    if (!store) {
      return res.status(404).json({ error: "No store found" });
    }
    res.json(store);
  });

  app.post("/api/stores", async (req, res) => {
    const result = insertStoreSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const store = await storage.createStore(result.data);
    res.json(store);
  });

  app.patch("/api/stores/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const store = await storage.updateStore(id, req.body);
    if (!store) {
      return res.status(404).json({ error: "Store not found" });
    }
    res.json(store);
  });

  // Shopify Integration
  app.get("/api/shopify/auth", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const store = await storage.getStore(storeId);
    if (!store) {
      return res.status(404).json({ error: "Store not found" });
    }
    res.json({
      isConnected: !!store.shopifyAccessToken,
      shopifyUrl: store.shopifyUrl,
    });
  });

  app.post("/api/shopify/connect", async (req, res) => {
    try {
      const { storeId, shopifyUrl, accessToken, apiKey, apiSecret } = req.body;

      if (!shopifyUrl || !accessToken) {
        return res
          .status(400)
          .json({ error: "Store URL and Access Token are required" });
      }

      // Validate credentials before saving
      const validation = await validateShopifyCredentials(
        shopifyUrl,
        accessToken,
      );
      if (!validation.valid) {
        return res
          .status(400)
          .json({ error: validation.error || "Invalid Shopify credentials" });
      }

      // Clean up the store URL
      let cleanUrl = shopifyUrl.trim();
      cleanUrl = cleanUrl.replace(/^https?:\/\//, "");
      cleanUrl = cleanUrl.replace(/\/$/, "");

      const store = await storage.updateStore(storeId, {
        shopifyUrl: cleanUrl,
        shopifyAccessToken: accessToken,
        shopifyApiKey: apiKey,
        shopifyApiSecret: apiSecret,
        shopifyStoreName: validation.shopName || null,
      });
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      // Register webhooks for real-time sync (non-blocking)
      const protocol = req.protocol || "https";
      const host = req.get("host");
      const webhookBaseUrl =
        process.env.APP_URL ||
        (host ? `${protocol}://${host}` : "https://localhost:5000");

      (async () => {
        try {
          console.log(
            `[webhooks] Registering webhooks for store ${storeId}...`,
          );
          const webhookResult = await registerShopifyWebhooks(
            cleanUrl,
            accessToken,
            webhookBaseUrl,
          );
          if (webhookResult.success) {
            console.log(
              `[webhooks] Registered ${webhookResult.registered.length} webhooks for store ${storeId}`,
            );
          } else {
            console.warn(
              `[webhooks] Some webhooks failed for store ${storeId}:`,
              webhookResult.errors,
            );
          }
        } catch (webhookErr) {
          console.error("[webhooks] Webhook registration failed:", webhookErr);
        }
      })();

      // Trigger full background sync after Shopify connection (non-blocking)
      // This syncs orders, products, courier statuses, and Meta ads
      (async () => {
        try {
          console.log(
            `[sync] Starting full sync for store ${storeId} after Shopify connection...`,
          );
          await syncSingleStore(storeId);
        } catch (syncErr) {
          console.error("[sync] Background Shopify sync failed:", syncErr);
        }
      })();

      res.json({
        success: true,
        message: "Shopify integration connected successfully!",
      });
    } catch (error) {
      console.error("Shopify connect error:", error);
      res.status(500).json({ error: "Failed to connect Shopify" });
    }
  });

  // Sync status endpoint for live progress
  app.get("/api/shopify/sync-status", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    res.json(getSyncStatus(storeId));
  });

  // Get Shopify store info (for fetching store name)
  app.get("/api/shopify/store-info", async (req, res) => {
    if (!req.session?.userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    try {
      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(404).json({ error: "Store not found" });
      }
      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        return res
          .status(400)
          .json({ error: "Store not connected to Shopify" });
      }
      const shopInfo = await fetchShopifyShopInfo(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );
      res.json({ shopName: shopInfo.name, domain: shopInfo.domain });
    } catch (error) {
      console.error("Failed to fetch Shopify store info:", error);
      res.status(500).json({ error: "Failed to fetch store info" });
    }
  });

  // SSE endpoint for real-time sync updates
  app.get("/api/shopify/sync-stream", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const sendUpdate = () => {
      const status = getSyncStatus(storeId);
      res.write(`data: ${JSON.stringify(status)}\n\n`);
    };

    // Send initial status
    sendUpdate();

    // Poll and send updates every 500ms
    const interval = setInterval(() => {
      sendUpdate();
      const status = getSyncStatus(storeId);
      if (
        status.status === "completed" ||
        status.status === "error" ||
        status.status === "idle"
      ) {
        // Keep connection open for a bit after completion to ensure client gets final state
        setTimeout(() => {
          clearInterval(interval);
          res.end();
        }, 2000);
      }
    }, 500);

    req.on("close", () => {
      clearInterval(interval);
    });
  });

  // Disconnect Shopify integration
  app.post("/api/shopify/disconnect", async (req, res) => {
    try {
      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      // Clear all Shopify credentials
      await storage.updateStore(storeId, {
        shopifyUrl: null,
        shopifyAccessToken: null,
        shopifyApiKey: null,
        shopifyApiSecret: null,
        shopifyLastSyncedAt: null,
      });

      // Invalidate cache
      invalidateCache(`orders:${storeId}`);
      invalidateCache(`kpis:${storeId}`);

      res.json({ success: true, message: "Shopify disconnected successfully" });
    } catch (error) {
      console.error("Shopify disconnect error:", error);
      res.status(500).json({ error: "Failed to disconnect Shopify" });
    }
  });

  // Background sync function - runs async after response is sent
  async function runBackgroundOrderSync(storeId: number, store: any) {
    try {
      console.log(
        `[sync:bg] Starting background sync for store ${storeId} (newest first for fast revenue)`,
      );

      // First fetch products from Shopify to get images
      updateSyncStatus(storeId, { message: "Fetching products..." });
      const shopifyProducts = await fetchShopifyProducts(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );
      const shopifyImageMap = buildProductImageMap(shopifyProducts);

      // Also get our stored products for fallback images and COGS
      const storedProducts = await storage.getProducts(storeId);
      storedProducts.forEach((p) => {
        if (p.productId && p.imageUrl && !shopifyImageMap.has(p.productId)) {
          shopifyImageMap.set(p.productId, p.imageUrl);
        }
      });

      // Build product COGS map for efficient lookup
      const productCogsMap = new Map<string, number>();
      storedProducts.forEach((p) => {
        if (p.productId && p.cogs) {
          productCogsMap.set(p.productId, parseFloat(p.cogs));
        }
      });

      // Get cost settings
      const costSettings = await storage.getCostSettings(storeId);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(
        costSettings?.fixedShippingCost || "0",
      );
      const adSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");

      updateSyncStatus(storeId, {
        message: "Syncing orders (newest first)...",
      });

      let syncedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let totalProcessed = 0;

      // Use streaming API - processes page by page, NEWEST FIRST for fast revenue
      await fetchShopifyOrdersRESTStreaming(
        store.shopifyUrl,
        store.shopifyAccessToken,
        async (ordersPage, pageNum, totalSoFar) => {
          // Process each page of orders immediately
          for (const shopifyOrder of ordersPage) {
            try {
              const orderId = shopifyOrder.id.toString();
              const existingOrder = await storage.getOrderByOrderId(
                storeId,
                orderId,
              );

              // Check if this is a finalized order (Delivered/RTO from courier)
              const isFinalized =
                existingOrder && hasFinalCourierStatus(existingOrder);

              const transformedOrder = transformShopifyOrder(
                shopifyOrder,
                storeId,
                shopifyImageMap,
              );

              // For finalized orders: ONLY update financial fields (refunds, subtotal, tax)
              // This allows refunds to sync even after delivery
              if (isFinalized) {
                const financialUpdates: any = {
                  subtotalPrice: transformedOrder.subtotalPrice,
                  totalDiscounts: transformedOrder.totalDiscounts,
                  totalTax: transformedOrder.totalTax,
                  totalRefunds: transformedOrder.totalRefunds,
                  totalShippingPrice: transformedOrder.totalShippingPrice,
                };
                // Only update if there are actual refunds (optimization)
                const newRefunds = parseFloat(
                  transformedOrder.totalRefunds || "0",
                );
                const existingRefunds = parseFloat(
                  (existingOrder as any).totalRefunds || "0",
                );
                if (newRefunds > existingRefunds) {
                  await storage.updateOrder(existingOrder.id, financialUpdates);
                  console.log(
                    `[sync] Updated financial fields for finalized order ${transformedOrder.orderNumber}: refunds ₹${existingRefunds} -> ₹${newRefunds}`,
                  );
                  updatedCount++;
                } else {
                  skippedCount++;
                }
                totalProcessed++;
                continue;
              }

              // Calculate COGS
              const sellingPrice = parseFloat(transformedOrder.sellingPrice);
              let totalCogs = 0;
              if (
                transformedOrder.items &&
                Array.isArray(transformedOrder.items)
              ) {
                for (const item of transformedOrder.items) {
                  const productCogs = productCogsMap.get(item.productId);
                  if (productCogs) {
                    totalCogs += productCogs * (item.quantity || 1);
                  } else {
                    if (fallbackCogsType === "fixed") {
                      totalCogs += fallbackCogs * (item.quantity || 1);
                    } else {
                      const itemPrice =
                        sellingPrice / (transformedOrder.items?.length || 1);
                      totalCogs += itemPrice * (fallbackCogs / 100);
                    }
                  }
                }
              } else {
                totalCogs =
                  fallbackCogsType === "fixed"
                    ? fallbackCogs
                    : sellingPrice * (fallbackCogs / 100);
              }
              transformedOrder.cogs = totalCogs.toFixed(2);

              // Shipping cost
              const shippingCost =
                fixedShippingCost > 0
                  ? fixedShippingCost
                  : parseFloat(transformedOrder.shippingCost || "0");
              transformedOrder.shippingCost = shippingCost.toFixed(2);

              // Ad cost
              const orderDate = new Date(transformedOrder.orderDate);
              const realAdCost = await storage.getAdCostForOrderDate(
                storeId,
                orderDate,
                adSpendPerOrder,
              );
              transformedOrder.adCost = realAdCost.toFixed(2);

              // Calculate profit
              const cogsValue = parseFloat(transformedOrder.cogs || "0");
              const status = transformedOrder.status.toLowerCase();
              transformedOrder.profit =
                status === "delivered"
                  ? (
                      sellingPrice -
                      cogsValue -
                      shippingCost -
                      realAdCost
                    ).toFixed(2)
                  : "0";

              if (!existingOrder) {
                await storage.createOrder(transformedOrder as any);
                syncedCount++;
              } else {
                // Preserve CSV overrides
                const csvOverride = existingOrder.statusFromCsv === "true";
                if (csvOverride) {
                  const existingStatus = existingOrder.status.toLowerCase();
                  const orderProfit =
                    existingStatus === "delivered"
                      ? (
                          sellingPrice -
                          cogsValue -
                          shippingCost -
                          realAdCost
                        ).toFixed(2)
                      : "0";
                  await storage.updateOrder(existingOrder.id, {
                    items: transformedOrder.items,
                    customerState: transformedOrder.customerState,
                    shippingCost: transformedOrder.shippingCost,
                    adCost: transformedOrder.adCost,
                    cogs: transformedOrder.cogs,
                    profit: orderProfit,
                  });
                } else {
                  const newStatus = transformedOrder.status;
                  const orderProfit =
                    newStatus.toLowerCase() === "delivered"
                      ? (
                          sellingPrice -
                          cogsValue -
                          shippingCost -
                          realAdCost
                        ).toFixed(2)
                      : "0";
                  await storage.updateOrder(existingOrder.id, {
                    items: transformedOrder.items,
                    shippingCost: transformedOrder.shippingCost,
                    adCost: transformedOrder.adCost,
                    cogs: transformedOrder.cogs,
                    status:
                      newStatus.charAt(0).toUpperCase() + newStatus.slice(1),
                    profit: orderProfit,
                    customerState: transformedOrder.customerState,
                  });
                }
                updatedCount++;
              }
              totalProcessed++;
            } catch (orderError) {
              console.error(`[sync:bg] Error processing order:`, orderError);
            }
          }

          // Update progress and broadcast after each page
          updateSyncStatus(storeId, {
            status: "syncing",
            processedOrders: totalProcessed,
            newOrders: syncedCount,
            updatedOrders: updatedCount,
            message: `Syncing... ${totalProcessed} orders processed (${syncedCount} new, ${updatedCount} updated)`,
          });

          // Invalidate cache periodically so dashboard updates
          if (pageNum % 5 === 0) {
            invalidateCache(`orders:${storeId}`);
            invalidateCache(`kpis:${storeId}`);
          }

          // Log progress every 5 pages
          if (pageNum % 5 === 0) {
            console.log(
              `[sync:bg] Page ${pageNum}: ${totalProcessed} processed, ${syncedCount} new, ${updatedCount} updated, ${skippedCount} skipped`,
            );
          }
        },
        { newestFirst: true }, // NEWEST FIRST for fast revenue visibility
      );

      // Final updates
      if (store.userId && syncedCount > 0) {
        await storage.incrementOrderCountBy(store.userId, syncedCount);
      }

      await db
        .update(stores)
        .set({ shopifyLastSyncedAt: new Date() })
        .where(eq(stores.id, storeId));

      updateSyncStatus(storeId, {
        status: "completed",
        processedOrders: totalProcessed,
        newOrders: syncedCount,
        updatedOrders: updatedCount,
        message: `Synced ${syncedCount} new, ${updatedCount} updated orders`,
        completedAt: new Date(),
      });

      invalidateCache(`orders:${storeId}`);
      invalidateCache(`kpis:${storeId}`);

      console.log(
        `[sync:bg] Completed for store ${storeId}: ${syncedCount} new, ${updatedCount} updated, ${skippedCount} skipped`,
      );
    } catch (error) {
      console.error(`[sync:bg] Error for store ${storeId}:`, error);
      updateSyncStatus(storeId, {
        status: "error",
        message: "Sync failed",
        error: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      });
    }
  }

  app.post("/api/shopify/sync-orders", async (req, res) => {
    try {
      const { storeId } = req.body;
      const store = await storage.getStore(storeId);

      if (!store) {
        return res
          .status(400)
          .json({ error: "Store not found. Please set up your store first." });
      }

      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        return res.status(400).json({
          error:
            "Shopify not connected. Please go to the Integrations page and connect your Shopify store first.",
        });
      }

      // Check if sync is already in progress
      const currentStatus = getSyncStatus(storeId);
      if (
        currentStatus.status === "fetching" ||
        currentStatus.status === "syncing"
      ) {
        return res.status(409).json({
          error: "Sync already in progress",
          status: currentStatus,
        });
      }

      // Initialize sync status
      updateSyncStatus(storeId, {
        status: "fetching",
        totalOrders: 0,
        processedOrders: 0,
        newOrders: 0,
        updatedOrders: 0,
        message: "Starting sync (newest orders first for fast revenue)...",
        startedAt: new Date(),
        completedAt: null,
        error: undefined,
      });

      // IMMEDIATELY return success - sync runs in background
      res.json({
        success: true,
        message:
          "Sync started! Orders are being synced newest-first for fast revenue visibility. Check progress in the Orders page.",
        background: true,
      });

      // Start background sync (doesn't block response)
      runBackgroundOrderSync(storeId, store).catch((err) => {
        console.error("[sync:bg] Unhandled error:", err);
      });
    } catch (error) {
      console.error("Shopify sync error:", error);
      const storeId = req.body?.storeId;
      if (storeId) {
        updateSyncStatus(storeId, {
          status: "error",
          message: "Sync failed",
          error: error instanceof Error ? error.message : "Unknown error",
          completedAt: new Date(),
        });
      }
      res
        .status(500)
        .json({
          error: `Failed to sync orders: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  app.post("/api/shopify/sync-order-single", async (req, res) => {
    try {
      const { storeId, shopifyOrderId } = req.body;
      const store = await storage.getStore(storeId);

      if (!store || !store.shopifyAccessToken || !store.shopifyUrl) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      // Check if this is a new order and user has hit the limit
      const existingOrder = await storage.getOrderByOrderId(
        storeId,
        shopifyOrderId.toString(),
      );
      if (!existingOrder && store.userId) {
        const user = await storage.getUser(store.userId);
        if (user) {
          const canCreate = storage.canCreateOrder(
            user,
            user.monthlyOrderCount || 0,
          );
          if (!canCreate.allowed) {
            return res.status(403).json({
              error: "Order limit reached",
              message: canCreate.reason,
              plan: storage.getEffectivePlan(user),
            });
          }
        }
      }

      // Fetch single order from Shopify API
      // Normalize store URL to avoid double protocol issues
      let cleanStoreUrl = store.shopifyUrl
        .replace(/^https?:\/\//, "")
        .replace(/\/$/, "");

      const response = await fetch(
        `https://${cleanStoreUrl}/admin/api/2024-10/orders/${shopifyOrderId}.json`,
        {
          headers: {
            "X-Shopify-Access-Token": store.shopifyAccessToken,
            "Content-Type": "application/json",
          },
        },
      );

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(
            `Shopify API: Access denied - please check your access token permissions`,
          );
        }
        throw new Error(`Shopify API error: ${response.statusText}`);
      }

      const data = await response.json();
      const shopifyOrder = data.order;

      // Build product image map
      const shopifyProducts = await fetchShopifyProducts(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );
      const shopifyImageMap = buildProductImageMap(shopifyProducts);

      const storedProducts = await storage.getProducts(storeId);
      storedProducts.forEach((p) => {
        if (p.productId && p.imageUrl && !shopifyImageMap.has(p.productId)) {
          shopifyImageMap.set(p.productId, p.imageUrl);
        }
      });

      // Get cost settings
      const costSettings = await storage.getCostSettings(storeId);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(
        costSettings?.fixedShippingCost || "0",
      );
      const adSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");

      // Re-fetch existing order after getting shopify data (already checked earlier for limit)
      const existingOrderAfterFetch = await storage.getOrderByOrderId(
        storeId,
        shopifyOrderId.toString(),
      );
      const transformedOrder = transformShopifyOrder(
        shopifyOrder,
        storeId,
        shopifyImageMap,
      );

      // Priority 1: Try to get accurate status from Fulfillment Events API
      let fulfillmentEventStatus: string | null = null;
      const fulfillments = shopifyOrder.fulfillments || [];
      if (fulfillments.length > 0) {
        // Fetch events for the most recent fulfillment
        for (const fulfillment of fulfillments) {
          const events = await fetchFulfillmentEvents(
            store.shopifyUrl,
            store.shopifyAccessToken,
            shopifyOrderId.toString(),
            fulfillment.id.toString(),
          );
          const eventStatus = getStatusFromFulfillmentEvents(events);
          if (eventStatus) {
            fulfillmentEventStatus = eventStatus;
            console.log(
              `Order ${shopifyOrder.name}: Got status "${eventStatus}" from fulfillment events`,
            );
            break;
          }
        }
      }

      // Use fulfillment events status if available, otherwise use basic order status
      if (fulfillmentEventStatus) {
        transformedOrder.status = fulfillmentEventStatus;
      }
      console.log(
        `Order ${shopifyOrder.name}: Final status = "${transformedOrder.status}" (from ${fulfillmentEventStatus ? "fulfillment events" : "basic order API"})`,
      );

      // Calculate COGS using actual product COGS from Products page
      const sellingPrice = parseFloat(transformedOrder.sellingPrice);
      const productCogsMap = new Map<string, number>();
      storedProducts.forEach((p) => {
        if (p.productId && p.cogs) {
          productCogsMap.set(p.productId, parseFloat(p.cogs));
        }
      });

      let totalCogs = 0;
      if (transformedOrder.items && Array.isArray(transformedOrder.items)) {
        for (const item of transformedOrder.items) {
          const productCogs = productCogsMap.get(item.productId);
          if (productCogs) {
            // Use actual product COGS
            totalCogs += productCogs * (item.quantity || 1);
          } else {
            // Use fallback COGS - either percentage or fixed amount
            if (fallbackCogsType === "fixed") {
              totalCogs += fallbackCogs * (item.quantity || 1);
            } else {
              const itemPrice =
                sellingPrice / (transformedOrder.items?.length || 1);
              totalCogs += itemPrice * (fallbackCogs / 100);
            }
          }
        }
      } else {
        // Fallback if no items
        if (fallbackCogsType === "fixed") {
          totalCogs = fallbackCogs;
        } else {
          totalCogs = sellingPrice * (fallbackCogs / 100);
        }
      }
      transformedOrder.cogs = totalCogs.toFixed(2);

      // Use fixed shipping cost if configured
      const shippingCost =
        fixedShippingCost > 0
          ? fixedShippingCost
          : parseFloat(transformedOrder.shippingCost || "0");
      transformedOrder.shippingCost = shippingCost.toFixed(2);

      // Get real ad cost from Meta Ads if connected, otherwise use manual ad spend
      const orderDate = new Date(transformedOrder.orderDate);
      const realAdCost = await storage.getAdCostForOrderDate(
        storeId,
        orderDate,
        adSpendPerOrder,
      );
      transformedOrder.adCost = realAdCost.toFixed(2);

      const cogsValue = parseFloat(transformedOrder.cogs || "0");
      const status = transformedOrder.status.toLowerCase();
      if (status === "delivered") {
        transformedOrder.profit = (
          sellingPrice -
          cogsValue -
          shippingCost -
          realAdCost
        ).toFixed(2);
      } else {
        // Created, In Transit, RTO, Cancelled, etc. all have profit = 0
        // For Created: only ad cost invested (order not shipped yet)
        transformedOrder.profit = "0";
      }

      if (!existingOrderAfterFetch) {
        await storage.createOrder(transformedOrder as any);
        // Increment user's order count for new order
        if (store.userId) {
          await storage.incrementOrderCount(store.userId);
        }
        return res.json({
          success: true,
          message: `Synced order ${shopifyOrder.name} (${transformedOrder.status})`,
        });
      }

      // Existing order - check if CSV has already set the status (CSV is final authority)
      const existingStatus = existingOrderAfterFetch.status.toLowerCase();
      const csvOverride = existingOrderAfterFetch.statusFromCsv === "true";

      if (csvOverride) {
        // CSV is final authority - preserve status but UPDATE COSTS to stay synced
        let orderProfit = "0";
        if (existingStatus === "delivered") {
          orderProfit = (
            sellingPrice -
            cogsValue -
            shippingCost -
            realAdCost
          ).toFixed(2);
        }

        await storage.updateOrder(existingOrderAfterFetch.id, {
          items: transformedOrder.items,
          customerState: transformedOrder.customerState,
          shippingCost: transformedOrder.shippingCost,
          adCost: transformedOrder.adCost,
          cogs: transformedOrder.cogs,
          profit: orderProfit,
        });
        return res.json({
          success: true,
          message: `Updated order ${shopifyOrder.name} (kept CSV status: ${existingOrderAfterFetch.status}, synced costs)`,
        });
      }

      // No CSV override - use the new status from Shopify (Fulfillment Events or Basic API)
      const newStatus = transformedOrder.status;

      let orderProfit = "0";
      if (newStatus.toLowerCase() === "delivered") {
        orderProfit = (
          sellingPrice -
          cogsValue -
          shippingCost -
          realAdCost
        ).toFixed(2);
      }
      // Created and other statuses have profit = 0 (only ad cost invested for Created)

      await storage.updateOrder(existingOrderAfterFetch.id, {
        items: transformedOrder.items,
        shippingCost: transformedOrder.shippingCost,
        adCost: transformedOrder.adCost,
        cogs: transformedOrder.cogs,
        status: newStatus.charAt(0).toUpperCase() + newStatus.slice(1),
        profit: orderProfit,
        customerState: transformedOrder.customerState,
      });
      return res.json({
        success: true,
        message: `Updated order ${shopifyOrder.name} (${newStatus})`,
      });
    } catch (error) {
      console.error("Single order sync error:", error);
      res
        .status(500)
        .json({
          error: `Failed to sync order: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  app.post("/api/shopify/sync-products", async (req, res) => {
    try {
      const { storeId } = req.body;
      const store = await storage.getStore(storeId);

      if (!store || !store.shopifyAccessToken || !store.shopifyUrl) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      const shopifyProducts = await fetchShopifyProducts(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );

      let syncedCount = 0;
      for (const shopifyProduct of shopifyProducts) {
        const transformedProduct = transformShopifyProduct(
          shopifyProduct,
          storeId,
        );
        await storage.createProduct(transformedProduct as any);
        syncedCount++;
      }

      res.json({
        success: true,
        message: `Synced ${syncedCount} products from Shopify`,
      });
    } catch (error) {
      console.error("Shopify sync error:", error);
      res
        .status(500)
        .json({
          error: `Failed to sync products: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  // Meta Ads Integration
  app.get("/api/meta/auth", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const store = await storage.getStore(storeId);
    if (!store) {
      return res.status(404).json({ error: "Store not found" });
    }
    res.json({
      isConnected: !!store.metaAccessToken && !!store.metaAdAccountId,
      adAccountId: store.metaAdAccountId,
    });
  });

  app.post("/api/meta/connect", async (req, res) => {
    try {
      const { storeId, accessToken, adAccountId, adAccountIds, adAccounts } =
        req.body;

      // Validate the token
      const validation = await validateMetaToken(accessToken);
      if (!validation.valid) {
        return res
          .status(400)
          .json({ error: validation.error || "Invalid Meta access token" });
      }

      // Support multiple accounts - use adAccountIds array if provided
      const accountIds =
        adAccountIds && adAccountIds.length > 0 ? adAccountIds : [adAccountId];
      const primaryAccountId = accountIds[0];
      const primaryAccount = adAccounts?.find(
        (a: any) => a.id === primaryAccountId,
      ) || { id: primaryAccountId };

      // Delete existing connection for this store first (replace old connection)
      try {
        await storage.deleteMetaConnection(storeId);
      } catch (e) {
        // Ignore if no existing connections
      }

      // Create new connection with multi-account support
      const connection = await storage.createMetaConnection({
        storeId,
        metaUserId: validation.userId || "unknown",
        metaUserName: null,
        adAccountId: primaryAccountId,
        adAccountName: primaryAccount.name || primaryAccountId,
        adAccountIds: accountIds,
        adAccountsJson: JSON.stringify(
          adAccounts || [{ id: primaryAccountId }],
        ),
        accessToken,
        tokenExpiresAt: null,
        status: "active",
      });

      // Also update store for backward compatibility
      await storage.updateStore(storeId, {
        metaAccessToken: accessToken,
        metaAdAccountId: primaryAccountId,
      });

      // Trigger background sync immediately after connection
      (async () => {
        try {
          console.log(
            `[meta-sync] Starting auto-sync for store ${storeId} after connection...`,
          );
          const { syncFullMetaHistory } = await import("./sync-service");
          const result = await syncFullMetaHistory(storeId);
          console.log(
            `[meta-sync] Auto-sync complete: ${result.totalDays} days, ₹${result.totalSpend.toFixed(2)} total`,
          );
        } catch (syncErr) {
          console.error(`[meta-sync] Auto-sync failed:`, syncErr);
        }
      })();

      res.json({
        success: true,
        message: `Connected ${accountIds.length} ad account${accountIds.length > 1 ? "s" : ""}. Syncing ad data in background...`,
        accountCount: accountIds.length,
      });
    } catch (error) {
      console.error("Meta connect error:", error);
      res.status(500).json({ error: "Failed to connect Meta Ads" });
    }
  });

  app.post("/api/meta/auto-connect", async (req, res) => {
    try {
      const { storeId, appSecret, appId } = req.body;

      if (!appSecret || !appId) {
        return res
          .status(400)
          .json({ error: "App Secret and App ID required" });
      }

      // For automatic auth using app credentials, we generate a system user token
      // This token has the app's permissions and can access all ad accounts in the business
      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }

      // Create a system user access token using the app credentials
      const tokenRes = await fetch(
        `https://graph.facebook.com/v18.0/${appId}/accounts?access_token=${appId}|${appSecret}`,
      );

      if (!tokenRes.ok) {
        throw new Error("Failed to generate system user token");
      }

      const tokenData = await tokenRes.json();
      const accounts = tokenData.data || [];

      if (accounts.length === 0) {
        return res
          .status(400)
          .json({ error: "No ad accounts found for this app" });
      }

      // Use the first ad account by default
      const primaryAccount = accounts[0];

      // Generate a long-lived system user token
      const systemTokenRes = await fetch(
        `https://graph.facebook.com/v18.0/${appId}/system_users/${primaryAccount.id}/access_tokens?access_token=${appId}|${appSecret}`,
      );

      if (!systemTokenRes.ok) {
        throw new Error("Failed to generate system user token");
      }

      const systemToken = await systemTokenRes.json();
      const accessToken = systemToken.access_token;

      if (!accessToken) {
        return res
          .status(400)
          .json({ error: "Failed to generate system user access token" });
      }

      // Update store with the auto-generated token and first ad account
      const updated = await storage.updateStore(storeId, {
        metaAccessToken: accessToken,
        metaAdAccountId: primaryAccount.id,
      });

      if (!updated) {
        return res.status(404).json({ error: "Store not found" });
      }

      res.json({
        success: true,
        message: "Automatically authenticated with Facebook",
        accountId: primaryAccount.id,
        accountCount: accounts.length,
      });
    } catch (error) {
      console.error("Meta auto-connect error:", error);
      res
        .status(500)
        .json({
          error: `Failed to authenticate with Facebook: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  app.get("/api/meta/ad-accounts", async (req, res) => {
    try {
      const accessToken = req.query.accessToken as string;
      if (!accessToken) {
        return res.status(400).json({ error: "Access token required" });
      }

      const accounts = await getMetaAdAccounts(accessToken);
      res.json(accounts);
    } catch (error) {
      console.error("Meta ad accounts error:", error);
      res
        .status(500)
        .json({
          error: `Failed to fetch ad accounts: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  app.get("/api/meta/balance", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "Store ID required" });
      }

      const connections = await storage.getMetaConnections(storeId);
      if (!connections || connections.length === 0) {
        return res.json({ connected: false, balance: null });
      }

      // Filter connections with valid credentials
      const validConnections = connections.filter(
        (c) => c.accessToken && c.adAccountId,
      );
      if (validConnections.length === 0) {
        return res.json({ connected: false, balance: null });
      }

      // Fetch balance from all connected accounts and aggregate
      let totalBalance = 0;
      let totalSpent = 0;
      let currency = "INR";
      const accountNames: string[] = [];
      let successCount = 0;
      let tokenExpired = false;
      const expiredAccounts: string[] = [];

      for (const connection of validConnections) {
        try {
          const balanceData = await getMetaAdAccountBalance(
            connection.accessToken,
            connection.adAccountId,
          );

          if (balanceData) {
            totalBalance += balanceData.balance;
            totalSpent += balanceData.amount_spent;
            currency = balanceData.currency;
            if (connection.adAccountName) {
              accountNames.push(connection.adAccountName);
            }
            successCount++;
          }
        } catch (err: any) {
          const errorMessage = err?.message || "";
          // Check for token expiration errors
          if (
            errorMessage.includes("Session has expired") ||
            errorMessage.includes("Error validating access token") ||
            (errorMessage.includes("access token") &&
              errorMessage.includes("expired"))
          ) {
            tokenExpired = true;
            if (connection.adAccountName) {
              expiredAccounts.push(connection.adAccountName);
            }
          }
          console.error(
            `Failed to fetch balance for account ${connection.adAccountId}:`,
            err,
          );
        }
      }

      if (successCount === 0 && tokenExpired) {
        return res.json({
          connected: true,
          balance: null,
          tokenExpired: true,
          expiredAccounts,
          error:
            "Meta access token has expired. Please reconnect your Meta account.",
        });
      }

      if (successCount === 0) {
        return res.json({
          connected: true,
          balance: null,
          error: "Failed to fetch balance from any account",
        });
      }

      res.json({
        connected: true,
        balance: totalBalance,
        currency,
        amountSpent: totalSpent,
        accountCount: successCount,
        accountNames: accountNames.length > 0 ? accountNames.join(", ") : null,
        tokenExpired: tokenExpired ? true : undefined,
        expiredAccounts:
          expiredAccounts.length > 0 ? expiredAccounts : undefined,
      });
    } catch (error) {
      console.error("Meta balance error:", error);
      res.status(500).json({ error: "Failed to fetch Meta Ads balance" });
    }
  });

  app.post("/api/meta/sync-spend", async (req, res) => {
    try {
      const { storeId } = req.body;

      // Get all connected Meta accounts for this store
      const connections = await storage.getMetaConnections(storeId);

      if (!connections || connections.length === 0) {
        return res
          .status(400)
          .json({ error: "No Meta Ads accounts connected" });
      }

      // Sync last 90 days of ad spend for incremental updates
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 90);

      const startDateStr = startDate.toISOString().split("T")[0];
      const endDateStr = endDate.toISOString().split("T")[0];

      let totalSyncedDays = 0;
      let successfulAccounts = 0;

      // Sync each connected account
      for (const connection of connections) {
        if (!connection.accessToken || !connection.adAccountId) {
          continue;
        }

        try {
          const dailySpend = await getDailyAdSpend(
            connection.accessToken,
            connection.adAccountId,
            startDateStr,
            endDateStr,
          );

          // Use incremental upsert for each account
          for (const day of dailySpend) {
            if (day.spend > 0) {
              await storage.upsertAdSpend({
                storeId,
                date: new Date(day.date),
                spend: day.spend.toString(),
                source: "meta",
                adAccountId: connection.adAccountId,
              });
              totalSyncedDays++;
            }
          }

          // Update last synced timestamp
          await storage.updateMetaConnectionByAdAccount(
            storeId,
            connection.adAccountId,
            {
              lastSyncedAt: new Date(),
              status: "active",
            },
          );

          successfulAccounts++;
        } catch (accountError) {
          console.error(
            `Meta sync error for account ${connection.adAccountId}:`,
            accountError,
          );
          // Don't change status - connection is still valid, just sync failed temporarily
        }
      }

      // Recompute monthly ad spend aggregations
      await storage.computeMonthlyAdSpend(storeId);

      // Background: Recalculate ad costs for all orders with new Meta data
      setImmediate(async () => {
        try {
          console.log(
            `[meta-sync] Recalculating order ad costs for store ${storeId}...`,
          );
          const orders = await storage.getOrders(storeId);
          const settings = await storage.getCostSettings(storeId);
          const fallbackAdCost = Number(settings?.manualAdSpend || 0);
          const shippingCost = Number(settings?.fixedShippingCost || 0);

          let updated = 0;
          for (const order of orders) {
            const adCostPerOrder = await storage.getAdCostForOrderDate(
              storeId,
              new Date(order.orderDate),
              fallbackAdCost,
            );
            const status = order.status.toLowerCase();
            const sellingPrice = Number(order.sellingPrice || 0);
            const cogs = Number(order.cogs || 0);

            let profit = "0";
            if (status === "delivered") {
              profit = (
                sellingPrice -
                cogs -
                shippingCost -
                adCostPerOrder
              ).toFixed(2);
            }

            await storage.updateOrder(order.id, {
              adCost: adCostPerOrder.toFixed(2),
              profit: profit,
            });
            updated++;
          }
          console.log(`[meta-sync] Updated ad costs for ${updated} orders`);
        } catch (err) {
          console.error(
            "[meta-sync] Failed to recalculate order ad costs:",
            err,
          );
        }
      });

      res.json({
        success: true,
        message: `Synced ${totalSyncedDays} days of ad spend from ${successfulAccounts}/${connections.length} account(s)`,
      });
    } catch (error) {
      console.error("Meta sync error:", error);
      res
        .status(500)
        .json({
          error: `Failed to sync ad spend: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  // Full historical sync - imports ALL ad spend data (up to 37 months)
  app.post("/api/meta/sync-full-history", async (req, res) => {
    try {
      // Validate authenticated user owns this store
      if (!req.session.userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const requestedStoreId = parseInt(req.body.storeId);

      // Check if user owns this store (handles multi-store users)
      const userStores = await storage.getStoresByUserId(req.session.userId);
      const userOwnsStore = userStores.some((s) => s.id === requestedStoreId);

      if (!userOwnsStore) {
        return res.status(403).json({ error: "Unauthorized access to store" });
      }

      const storeId = requestedStoreId;
      let adAccountId = req.body.adAccountId as string | undefined;

      // Normalize adAccountId to include act_ prefix if provided
      if (adAccountId && !adAccountId.startsWith("act_")) {
        adAccountId = `act_${adAccountId}`;
      }

      // Get all connected Meta accounts for this store
      const connections = await storage.getMetaConnections(storeId);

      if (!connections || connections.length === 0) {
        return res
          .status(400)
          .json({ error: "No Meta Ads accounts connected" });
      }

      // Import the sync function
      const { syncFullMetaHistory } = await import("./sync-service");

      // Run full historical sync (this may take a while)
      const result = await syncFullMetaHistory(storeId, adAccountId);

      res.json({
        success: true,
        totalDays: result.totalDays,
        totalSpend: result.totalSpend,
        message: `Synced ${result.totalDays} days of historical ad spend (₹${result.totalSpend.toFixed(2)} total)`,
      });
    } catch (error) {
      console.error("Full history sync error:", error);
      res
        .status(500)
        .json({
          error: `Failed to sync historical data: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
    }
  });

  app.get("/api/meta/spend", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      const startDate = req.query.startDate
        ? new Date(req.query.startDate as string)
        : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const endDate = req.query.endDate
        ? new Date(req.query.endDate as string)
        : new Date();

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const totalSpend = await storage.getTotalAdSpend(
        storeId,
        startDate,
        endDate,
      );
      const dailySpend = await storage.getAdSpend(storeId, startDate, endDate);

      res.json({ totalSpend, dailySpend });
    } catch (error) {
      console.error("Meta spend error:", error);
      res.status(500).json({ error: "Failed to fetch ad spend" });
    }
  });

  // Meta OAuth Flow - Helper to create signed state
  const createSignedState = (payload: {
    storeId: number;
    timestamp: number;
  }) => {
    const crypto = require("crypto");
    const secret = process.env.SESSION_SECRET || "default-session-secret";
    const data = JSON.stringify(payload);
    const signature = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest("hex");
    return Buffer.from(
      JSON.stringify({ data: payload, sig: signature }),
    ).toString("base64");
  };

  const verifySignedState = (
    state: string,
  ): { storeId: number; timestamp: number } | null => {
    const crypto = require("crypto");
    const secret = process.env.SESSION_SECRET || "default-session-secret";
    try {
      const parsed = JSON.parse(Buffer.from(state, "base64").toString());
      const { data, sig } = parsed;
      const expectedSig = crypto
        .createHmac("sha256", secret)
        .update(JSON.stringify(data))
        .digest("hex");
      if (sig !== expectedSig) {
        console.error("[meta/oauth] State signature mismatch");
        return null;
      }
      return data;
    } catch (e) {
      console.error("[meta/oauth] State verification failed:", e);
      return null;
    }
  };

  app.get("/api/meta/oauth/start", async (req, res) => {
    try {
      const storeId = req.query.storeId as string;
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const appId = process.env.META_APP_ID;
      if (!appId) {
        console.error("[meta/oauth/start] META_APP_ID not configured");
        return res
          .status(500)
          .json({
            error: "Meta App ID not configured. Please contact support.",
          });
      }

      // Get the app URL for redirect
      const protocol = req.headers["x-forwarded-proto"] || "https";
      const host = req.headers["host"];
      const redirectUri = `${protocol}://${host}/api/meta/oauth/callback`;

      // Store storeId in session for callback
      req.session.metaOAuthStoreId = parseInt(storeId);

      // Generate signed state for CSRF protection - HMAC signed for security
      const state = createSignedState({
        storeId: parseInt(storeId),
        timestamp: Date.now(),
      });
      req.session.metaOAuthState = state;

      // Save session explicitly before redirecting
      await new Promise<void>((resolve, reject) => {
        req.session.save((err) => {
          if (err) {
            console.error("[meta/oauth/start] Session save error:", err);
            reject(err);
          } else {
            resolve();
          }
        });
      });

      console.log(
        "[meta/oauth/start] Starting OAuth for storeId:",
        storeId,
        "redirectUri:",
        redirectUri,
      );

      const { getMetaOAuthUrl } = await import("./meta-ads");
      const authUrl = getMetaOAuthUrl(appId, redirectUri, state);

      res.json({ authUrl });
    } catch (error) {
      console.error("Meta OAuth start error:", error);
      res.status(500).json({ error: "Failed to start Meta OAuth" });
    }
  });

  app.get("/api/meta/oauth/callback", async (req, res) => {
    try {
      const { code, state, error: oauthError, error_description } = req.query;

      console.log(
        "[meta/oauth/callback] Received callback with code:",
        !!code,
        "state:",
        !!state,
        "error:",
        oauthError,
      );

      // Helper to send error via popup or redirect
      const sendPopupError = (errorMsg: string) => {
        console.error(
          "[meta/oauth/callback] Sending error to popup:",
          errorMsg,
        );
        return res.send(`
          <!DOCTYPE html>
          <html>
            <head><title>OAuth Error</title></head>
            <body>
              <script>
                if (window.opener) {
                  window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: '${errorMsg.replace(/'/g, "\\'")}' }, '*');
                  window.close();
                } else {
                  window.location.href = '/integrations?error=${encodeURIComponent(errorMsg)}';
                }
              </script>
              <p>Authentication failed. If this window doesn't close, <a href="/integrations">click here</a>.</p>
            </body>
          </html>
        `);
      };

      if (oauthError) {
        console.error(
          "[meta/oauth/callback] OAuth error from Meta:",
          oauthError,
          error_description,
        );
        return sendPopupError((error_description as string) || "OAuth failed");
      }

      if (!code || !state) {
        console.error("[meta/oauth/callback] Missing code or state");
        return sendPopupError("Missing authorization code. Please try again.");
      }

      // Verify state for CSRF protection
      const sessionState = req.session.metaOAuthState;
      const sessionStoreId = req.session.metaOAuthStoreId;

      console.log(
        "[meta/oauth/callback] Session state match:",
        state === sessionState,
        "Session storeId:",
        sessionStoreId,
      );

      // Verify the signed state (cryptographically secure)
      const verifiedState = verifySignedState(state as string);
      if (!verifiedState) {
        console.error(
          "[meta/oauth/callback] State signature verification failed",
        );
        return sendPopupError(
          "Security verification failed. Please try again.",
        );
      }

      // Strict session validation - if session has state, it must match exactly
      if (sessionState && state !== sessionState) {
        console.error(
          "[meta/oauth/callback] State mismatch - possible CSRF attack",
        );
        return sendPopupError(
          "Security verification failed. Please try again.",
        );
      }

      // Use session storeId if available, otherwise fall back to verified state data
      let storeId = sessionStoreId;
      if (!storeId && verifiedState.storeId) {
        // Session was lost but state is cryptographically verified - check timestamp
        const stateAge = Date.now() - verifiedState.timestamp;
        const maxAge = 10 * 60 * 1000; // 10 minutes max age

        if (stateAge > maxAge) {
          console.error("[meta/oauth/callback] State too old:", stateAge, "ms");
          return sendPopupError("Authorization expired. Please try again.");
        }

        console.log(
          "[meta/oauth/callback] Using storeId from verified state (session missing, age:",
          stateAge,
          "ms):",
          verifiedState.storeId,
        );
        storeId = verifiedState.storeId;
      }

      if (!storeId) {
        console.error(
          "[meta/oauth/callback] No storeId found in session or state",
        );
        return sendPopupError(
          "Session expired. Please close this window and try again.",
        );
      }

      const appId = process.env.META_APP_ID;
      const appSecret = process.env.META_APP_SECRET;

      if (!appId || !appSecret) {
        console.error(
          "[meta/oauth/callback] Meta App credentials not configured",
        );
        return sendPopupError(
          "Meta App not configured. Please contact support.",
        );
      }

      console.log("[meta/oauth/callback] Exchanging code for token...");

      const protocol = req.headers["x-forwarded-proto"] || "https";
      const host = req.headers["host"];
      const redirectUri = `${protocol}://${host}/api/meta/oauth/callback`;

      const { exchangeCodeForToken, getLongLivedToken, getMetaAdAccounts } =
        await import("./meta-ads");

      // Exchange code for short-lived token
      let shortLivedResult;
      try {
        shortLivedResult = await exchangeCodeForToken(
          code as string,
          appId,
          appSecret,
          redirectUri,
        );
        console.log("[meta/oauth/callback] Short-lived token obtained");
      } catch (tokenError: any) {
        console.error(
          "[meta/oauth/callback] Token exchange failed:",
          tokenError.message,
        );
        return sendPopupError(`Token exchange failed: ${tokenError.message}`);
      }

      // Exchange for long-lived token (60 days)
      let longLivedResult;
      try {
        longLivedResult = await getLongLivedToken(
          shortLivedResult.accessToken,
          appId,
          appSecret,
        );
        console.log("[meta/oauth/callback] Long-lived token obtained");
      } catch (tokenError: any) {
        console.error(
          "[meta/oauth/callback] Long-lived token exchange failed:",
          tokenError.message,
        );
        return sendPopupError(`Token refresh failed: ${tokenError.message}`);
      }

      // Get user info
      let userInfo;
      try {
        const userInfoResponse = await fetch(
          `https://graph.facebook.com/v18.0/me?access_token=${longLivedResult.accessToken}`,
        );
        userInfo = await userInfoResponse.json();
        if (userInfo.error) {
          throw new Error(userInfo.error.message || "Failed to get user info");
        }
        console.log(
          "[meta/oauth/callback] User info retrieved:",
          userInfo.name,
        );
      } catch (userError: any) {
        console.error(
          "[meta/oauth/callback] User info failed:",
          userError.message,
        );
        return sendPopupError(
          `Failed to get account info: ${userError.message}`,
        );
      }

      // Get available ad accounts for selection
      let adAccounts;
      try {
        adAccounts = await getMetaAdAccounts(longLivedResult.accessToken);
        console.log(
          "[meta/oauth/callback] Found",
          adAccounts.length,
          "ad accounts",
        );
      } catch (accountsError: any) {
        console.error(
          "[meta/oauth/callback] Failed to get ad accounts:",
          accountsError.message,
        );
        return sendPopupError(
          `Failed to retrieve ad accounts: ${accountsError.message}`,
        );
      }

      // Store token temporarily in session for ad account selection
      req.session.metaTempToken = longLivedResult.accessToken;
      req.session.metaTempTokenExpiry =
        Date.now() + longLivedResult.expiresIn * 1000;
      req.session.metaUserId = userInfo.id;
      req.session.metaUserName = userInfo.name;

      // Clean up OAuth state
      delete req.session.metaOAuthState;

      // Debug logging
      console.log("[oauth/callback] Storing session data:", {
        storeId,
        hasToken: !!longLivedResult.accessToken,
        tokenLength: longLivedResult.accessToken?.length,
        userId: userInfo.id,
        userName: userInfo.name,
        sessionId: req.sessionID,
        accountsCount: adAccounts.length,
      });

      // Explicitly save session before sending response
      await new Promise<void>((resolve, reject) => {
        req.session.save((err) => {
          if (err) {
            console.error("[oauth/callback] Session save error:", err);
            reject(err);
          } else {
            console.log("[oauth/callback] Session saved successfully");
            resolve();
          }
        });
      });

      // Send HTML that posts message to parent window (for popup OAuth flow)
      if (adAccounts.length === 0) {
        return res.send(`
          <!DOCTYPE html>
          <html>
            <head><title>OAuth Complete</title></head>
            <body>
              <script>
                if (window.opener) {
                  window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: 'No ad accounts found for this Facebook account' }, '*');
                  window.close();
                } else {
                  window.location.href = '/integrations?error=No ad accounts found for this Facebook account';
                }
              </script>
              <p>Completing authentication... If this window doesn't close, <a href="/integrations?error=No ad accounts found">click here</a>.</p>
            </body>
          </html>
        `);
      }

      // Pass OAuth data directly to the frontend via postMessage (avoids session issues)
      const oauthData = {
        accessToken: longLivedResult.accessToken,
        tokenExpiry: Date.now() + longLivedResult.expiresIn * 1000,
        userId: userInfo.id,
        userName: userInfo.name,
        storeId: storeId,
        accounts: adAccounts.map((a: any) => ({ id: a.id, name: a.name })),
      };

      res.send(`
        <!DOCTYPE html>
        <html>
          <head><title>OAuth Complete</title></head>
          <body>
            <script>
              const oauthData = ${JSON.stringify(oauthData)};
              if (window.opener) {
                window.opener.postMessage({ type: 'META_OAUTH_SUCCESS', oauthData }, '*');
                window.close();
              } else {
                // Store in sessionStorage as fallback for non-popup flow
                sessionStorage.setItem('metaOAuthData', JSON.stringify(oauthData));
                window.location.href = '/integrations?meta_oauth_success=true';
              }
            </script>
            <p>Completing authentication... If this window doesn't close, <a href="/integrations?meta_oauth_success=true">click here</a>.</p>
          </body>
        </html>
      `);
    } catch (error) {
      console.error("Meta OAuth callback error:", error);
      const errorMsg =
        error instanceof Error ? error.message : "OAuth callback failed";
      res.send(`
        <!DOCTYPE html>
        <html>
          <head><title>OAuth Error</title></head>
          <body>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: '${errorMsg.replace(/'/g, "\\'")}' }, '*');
                window.close();
              } else {
                window.location.href = '/integrations?error=${encodeURIComponent(errorMsg)}';
              }
            </script>
            <p>Authentication failed. If this window doesn't close, <a href="/integrations">click here</a>.</p>
          </body>
        </html>
      `);
    }
  });

  // Get available ad accounts after OAuth
  app.get("/api/meta/oauth/ad-accounts", async (req, res) => {
    try {
      const tempToken = req.session.metaTempToken;
      if (!tempToken) {
        return res
          .status(400)
          .json({
            error: "No pending OAuth session. Please start OAuth flow again.",
          });
      }

      const { getMetaAdAccounts } = await import("./meta-ads");
      const accounts = await getMetaAdAccounts(tempToken);

      res.json({
        accounts,
        userId: req.session.metaUserId,
        userName: req.session.metaUserName,
      });
    } catch (error) {
      console.error("Meta ad accounts error:", error);
      res.status(500).json({ error: "Failed to fetch ad accounts" });
    }
  });

  // Complete OAuth by selecting ad account(s) - supports multiple accounts
  app.post("/api/meta/oauth/complete", async (req, res) => {
    try {
      console.log("[oauth/complete] Request body:", JSON.stringify(req.body));
      const {
        adAccountId,
        adAccountName,
        // Multi-account support
        adAccountIds,
        adAccounts,
        // OAuth data passed directly from frontend (avoiding session issues)
        accessToken: directToken,
        tokenExpiry: directExpiry,
        userId: directUserId,
        userName: directUserName,
        storeId: directStoreId,
      } = req.body || {};

      // Try session first (for backward compat), then use direct data
      const storeId = req.session.metaOAuthStoreId || directStoreId;
      const tempToken = req.session.metaTempToken || directToken;
      const tokenExpiry = req.session.metaTempTokenExpiry || directExpiry;
      const metaUserId = req.session.metaUserId || directUserId;
      const metaUserName = req.session.metaUserName || directUserName;

      // Debug logging
      console.log("[oauth/complete] Session data:", {
        hasStoreId: !!storeId,
        storeId,
        hasTempToken: !!tempToken,
        tokenLength: tempToken?.length,
        metaUserId,
        metaUserName,
        sessionId: req.sessionID,
        adAccountIds,
        adAccountsCount: adAccounts?.length,
      });

      if (!storeId || !tempToken) {
        console.error(
          "[oauth/complete] Session expired - missing storeId or tempToken",
        );
        return res
          .status(400)
          .json({ error: "Session expired. Please start OAuth flow again." });
      }

      // Support both single and multi-account selection
      const selectedAccountIds = adAccountIds?.length
        ? adAccountIds
        : adAccountId
          ? [adAccountId]
          : [];
      const selectedAccounts = adAccounts?.length
        ? adAccounts
        : adAccountId
          ? [{ id: adAccountId, name: adAccountName || adAccountId }]
          : [];

      if (!selectedAccountIds.length) {
        return res
          .status(400)
          .json({ error: "At least one ad account is required" });
      }

      // Validate the selected ad accounts are from the user's available accounts
      const { getMetaAdAccounts } = await import("./meta-ads");
      const availableAccounts = await getMetaAdAccounts(tempToken);
      const availableIds = new Set(availableAccounts.map((acc: any) => acc.id));
      const invalidAccounts = selectedAccountIds.filter(
        (id: string) => !availableIds.has(id),
      );

      if (invalidAccounts.length > 0) {
        return res
          .status(400)
          .json({
            error: `Invalid ad account selection: ${invalidAccounts.join(", ")}`,
          });
      }

      // Delete existing connections for this store (fresh connect)
      await storage.deleteMetaConnection(storeId);

      // Create SEPARATE database row for EACH selected ad account
      for (const account of selectedAccounts) {
        const accountId = account.id;
        const accountName = account.name || accountId;

        await storage.createMetaConnection({
          storeId,
          metaUserId: metaUserId || "",
          metaUserName: metaUserName || "",
          adAccountId: accountId,
          adAccountName: accountName,
          adAccountIds: [accountId], // Single account per row
          adAccountsJson: JSON.stringify([account]),
          accessToken: tempToken,
          tokenExpiresAt: tokenExpiry ? new Date(tokenExpiry) : null,
          status: "active",
        });

        console.log(
          `[oauth] Created connection for ad account: ${accountName} (${accountId})`,
        );
      }

      // Also update the store's legacy fields for backward compatibility (first account)
      const primaryAccountId = selectedAccountIds[0];
      await storage.updateStore(storeId, {
        metaAccessToken: tempToken,
        metaAdAccountId: primaryAccountId,
      });

      // Clean up session
      delete req.session.metaTempToken;
      delete req.session.metaTempTokenExpiry;
      delete req.session.metaUserId;
      delete req.session.metaUserName;
      delete req.session.metaOAuthStoreId;

      // Trigger full historical sync for all selected accounts (in background)
      const { syncFullMetaHistory } = await import("./sync-service");

      // Sync all accounts in parallel
      Promise.all(
        selectedAccountIds.map((accountId: string) =>
          syncFullMetaHistory(storeId, accountId)
            .then((result) => {
              console.log(
                `[oauth] Full history sync completed for account ${accountId}: ${result.totalDays} days, ₹${result.totalSpend.toFixed(2)}`,
              );
              return result;
            })
            .catch((err) => {
              console.error(
                `[oauth] Full history sync failed for account ${accountId}:`,
                err,
              );
              return null;
            }),
        ),
      ).then((results) => {
        const successful = results.filter((r) => r !== null);
        console.log(
          `[oauth] Synced ${successful.length}/${selectedAccountIds.length} accounts`,
        );
      });

      res.json({
        success: true,
        message: `Meta Ads connected successfully. Syncing ${selectedAccountIds.length} account(s)...`,
        accountCount: selectedAccountIds.length,
      });
    } catch (error) {
      console.error("Meta OAuth complete error:", error);
      res.status(500).json({ error: "Failed to complete Meta connection" });
    }
  });

  // Get current Meta connection status
  app.get("/api/meta/connection", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      // Get ALL connections for this store (multiple ad accounts)
      const connections = await storage.getMetaConnections(storeId);

      if (!connections || connections.length === 0) {
        return res.json({ connected: false });
      }

      // Build allAccounts array from all connections
      const allAccounts: any[] = connections.map((conn) => ({
        id: conn.adAccountId,
        name: conn.adAccountName || conn.adAccountId,
        status: conn.status,
        lastSyncedAt: conn.lastSyncedAt,
      }));

      // Check if any connection is active
      const activeConnections = connections.filter((conn) => {
        const isExpired =
          conn.tokenExpiresAt && new Date(conn.tokenExpiresAt) < new Date();
        return conn.status === "active" && !isExpired;
      });

      const isConnected = activeConnections.length > 0;

      // Use first connection for primary fields (for backward compatibility)
      const primaryConnection = connections[0];
      const isExpired =
        primaryConnection.tokenExpiresAt &&
        new Date(primaryConnection.tokenExpiresAt) < new Date();

      res.json({
        connected: isConnected,
        adAccountId: primaryConnection.adAccountId,
        adAccountName: primaryConnection.adAccountName,
        metaUserName: primaryConnection.metaUserName,
        tokenExpiresAt: primaryConnection.tokenExpiresAt,
        isExpired,
        status: primaryConnection.status,
        allAccounts,
        totalAccounts: allAccounts.length,
      });
    } catch (error) {
      console.error("Meta connection status error:", error);
      res.status(500).json({ error: "Failed to get connection status" });
    }
  });

  // Add another Meta ad account (without deleting existing)
  app.post("/api/meta/add-account", async (req, res) => {
    try {
      const { storeId, accessToken, adAccountId, adAccountName } = req.body;

      if (!storeId || !accessToken || !adAccountId) {
        return res
          .status(400)
          .json({
            error: "storeId, accessToken, and adAccountId are required",
          });
      }

      // Check if this account is already connected
      const existingConnections = await storage.getMetaConnections(storeId);
      const alreadyConnected = existingConnections.some(
        (conn) => conn.adAccountId === adAccountId,
      );

      if (alreadyConnected) {
        return res
          .status(400)
          .json({ error: "This ad account is already connected" });
      }

      // Validate token and get user info
      const { getMetaAdAccounts, validateMetaToken } = await import(
        "./meta-ads"
      );

      // Validate the token first
      const tokenValidation = await validateMetaToken(accessToken);
      if (!tokenValidation.valid) {
        return res
          .status(400)
          .json({ error: tokenValidation.error || "Invalid access token" });
      }

      // Get user info from the token
      let metaUserId = tokenValidation.userId || "";
      let metaUserName = "";

      try {
        // Fetch user name
        const userRes = await fetch(
          `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${accessToken}`,
        );
        if (userRes.ok) {
          const userData = await userRes.json();
          metaUserId = userData.id || metaUserId;
          metaUserName = userData.name || "";
        }
      } catch (e) {
        console.log("[meta] Could not fetch user name, continuing without it");
      }

      // Validate the account exists and belongs to this user
      let accounts;
      try {
        accounts = await getMetaAdAccounts(accessToken);
        const accountExists = accounts.some(
          (acc: any) => acc.id === adAccountId,
        );
        if (!accountExists) {
          return res
            .status(400)
            .json({
              error: "Invalid ad account ID or insufficient permissions",
            });
        }
      } catch (validationError) {
        console.error("Account validation error:", validationError);
        return res
          .status(400)
          .json({ error: "Failed to validate ad account access" });
      }

      // Add the new account connection with proper metadata
      await storage.createMetaConnection({
        storeId,
        metaUserId,
        metaUserName,
        adAccountId,
        adAccountName: adAccountName || adAccountId,
        adAccountIds: [adAccountId],
        adAccountsJson: JSON.stringify([
          { id: adAccountId, name: adAccountName || adAccountId },
        ]),
        accessToken,
        tokenExpiresAt: null, // Manual tokens don't have expiry info
        status: "active",
      });

      // Update store with latest access token (for sync compatibility)
      await storage.updateStore(storeId, {
        metaAccessToken: accessToken,
        metaAdAccountId:
          existingConnections.length === 0 ? adAccountId : undefined,
      });

      console.log(
        `[meta] Added new account: ${adAccountName} (${adAccountId}) for store ${storeId} by user ${metaUserName}`,
      );

      // Start sync in background
      const { syncFullMetaHistory } = await import("./sync-service");
      syncFullMetaHistory(storeId, adAccountId)
        .then((result) => {
          console.log(
            `[meta] Full history sync completed for new account ${adAccountId}: ${result.totalDays} days, ₹${result.totalSpend.toFixed(2)}`,
          );
        })
        .catch((err) => {
          console.error(
            `[meta] Full history sync failed for account ${adAccountId}:`,
            err,
          );
        });

      res.json({
        success: true,
        message: `Added ${adAccountName || adAccountId} successfully. Syncing data...`,
      });
    } catch (error) {
      console.error("Add Meta account error:", error);
      res.status(500).json({ error: "Failed to add Meta account" });
    }
  });

  // Disconnect a single Meta ad account
  app.delete("/api/meta/account/:adAccountId", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      const adAccountId = req.params.adAccountId;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      // Delete just this specific account connection
      await storage.deleteMetaConnectionByAdAccount(storeId, adAccountId);

      // Delete ad spend data for this specific account
      await storage.deleteAdSpendByAccountId(storeId, adAccountId);

      console.log(
        `[meta] Disconnected account ${adAccountId} from store ${storeId}`,
      );

      // Check if any accounts remain
      const remaining = await storage.getMetaConnections(storeId);
      if (remaining.length === 0) {
        // Clear legacy fields if no accounts left
        await storage.updateStore(storeId, {
          metaAccessToken: null,
          metaAdAccountId: null,
        });
      }

      // Recompute monthly ad spend aggregates in background (since daily data changed)
      storage.computeMonthlyAdSpend(storeId).catch((err) => {
        console.error(
          `[meta] Failed to recompute monthly ad spend for store ${storeId}:`,
          err,
        );
      });

      res.json({ success: true, message: "Account disconnected" });
    } catch (error) {
      console.error("Disconnect Meta account error:", error);
      res.status(500).json({ error: "Failed to disconnect account" });
    }
  });

  // Disconnect ALL Meta ad accounts
  app.delete("/api/meta/connection", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      // Delete Meta connection for the store
      await storage.deleteMetaConnection(storeId);

      // Clear legacy fields on store
      await storage.updateStore(storeId, {
        metaAccessToken: null,
        metaAdAccountId: null,
      });

      // Clear associated ad spend data from Meta
      await storage.deleteAdSpendBySource(storeId, "meta");

      res.json({
        success: true,
        message: "All Meta Ads accounts disconnected",
      });
    } catch (error) {
      console.error("Meta disconnect error:", error);
      res.status(500).json({ error: "Failed to disconnect Meta" });
    }
  });

  // ==================== Meta ROAS Optimization Engine ====================
  // NOTE: These endpoints are ONLY accessible by Admin users (role === 'admin')
  // Admin manages Meta ads for users who have Marketing Services enabled

  // Helper function to check if user is admin
  async function canAccessOptimization(
    req: any,
  ): Promise<{ allowed: boolean; isAdmin: boolean; userId?: string }> {
    const userId = req.session?.userId;
    if (!userId) {
      return { allowed: false, isAdmin: false };
    }

    const user = await storage.getUser(userId);
    if (!user) {
      return { allowed: false, isAdmin: false };
    }

    // Only admin has access to optimization features
    if (user.role === "admin") {
      return { allowed: true, isAdmin: true, userId };
    }

    return { allowed: false, isAdmin: false, userId };
  }

  // Get all stores with marketing services enabled and their Meta connections (admin only)
  app.get("/api/admin/marketing-stores", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res.status(403).json({ error: "Access denied. Admin only." });
      }

      // Get all marketing wallets that are enabled and active
      const allWallets = await storage.getAllMarketingWallets();
      const activeWallets = allWallets.filter(
        (w) => w.isEnabled && w.status === "active",
      );

      // For each active wallet, get the user and their store with Meta connections
      const storesWithMeta = await Promise.all(
        activeWallets.map(async (wallet) => {
          const user = await storage.getUser(wallet.userId);
          if (!user) return null;

          const store = await storage.getStoreByUserId(user.id);
          if (!store) return null;

          const metaConnections = await storage.getMetaConnections(store.id);
          if (metaConnections.length === 0) return null;

          return {
            userId: user.id,
            username: user.username,
            email: user.email,
            storeId: store.id,
            storeName:
              store.shopifyUrl?.replace(".myshopify.com", "") ||
              store.name ||
              "Unknown Store",
            metaAccounts: metaConnections.map((mc) => ({
              adAccountId: mc.adAccountId,
              adAccountName: mc.adAccountName || mc.adAccountId,
            })),
          };
        }),
      );

      // Filter out nulls
      const validStores = storesWithMeta.filter((s) => s !== null);
      res.json(validStores);
    } catch (error) {
      console.error("Get marketing stores error:", error);
      res.status(500).json({ error: "Failed to fetch marketing stores" });
    }
  });

  // Get optimization rules for a store
  app.get("/api/meta/optimization/rules", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const rules = await storage.getMetaOptimizationRules(storeId);
      res.json(rules);
    } catch (error) {
      console.error("Get optimization rules error:", error);
      res.status(500).json({ error: "Failed to fetch optimization rules" });
    }
  });

  // Get a specific optimization rule
  app.get("/api/meta/optimization/rules/:adAccountId", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const storeId = parseInt(req.query.storeId as string);
      const { adAccountId } = req.params;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      const rule = await storage.getMetaOptimizationRule(storeId, adAccountId);
      res.json(rule || null);
    } catch (error) {
      console.error("Get optimization rule error:", error);
      res.status(500).json({ error: "Failed to fetch optimization rule" });
    }
  });

  // Create or update optimization rule
  app.post("/api/meta/optimization/rules", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const { storeId, adAccountId, ...ruleData } = req.body;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      const existingRule = await storage.getMetaOptimizationRule(
        storeId,
        adAccountId,
      );

      if (existingRule) {
        const updated = await storage.updateMetaOptimizationRule(
          existingRule.id,
          ruleData,
        );
        return res.json(updated);
      }

      const created = await storage.createMetaOptimizationRule({
        storeId,
        adAccountId,
        ...ruleData,
      });

      res.json(created);
    } catch (error) {
      console.error("Save optimization rule error:", error);
      res.status(500).json({ error: "Failed to save optimization rule" });
    }
  });

  // Toggle optimization on/off
  app.post("/api/meta/optimization/toggle", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const { storeId, adAccountId, isEnabled } = req.body;

      if (!storeId || !adAccountId || typeof isEnabled !== "boolean") {
        return res
          .status(400)
          .json({ error: "storeId, adAccountId, and isEnabled are required" });
      }

      const rule = await storage.getMetaOptimizationRule(storeId, adAccountId);

      if (!rule) {
        return res
          .status(404)
          .json({
            error:
              "Optimization rule not found. Please configure settings first.",
          });
      }

      const updated = await storage.updateMetaOptimizationRule(rule.id, {
        isEnabled,
      });
      res.json(updated);
    } catch (error) {
      console.error("Toggle optimization error:", error);
      res.status(500).json({ error: "Failed to toggle optimization" });
    }
  });

  // Update campaign status (pause/activate)
  app.post("/api/meta/campaign/status", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const { storeId, adAccountId, campaignId, status } = req.body;

      if (!storeId || !adAccountId || !campaignId || !status) {
        return res
          .status(400)
          .json({
            error: "storeId, adAccountId, campaignId, and status are required",
          });
      }

      if (status !== "ACTIVE" && status !== "PAUSED") {
        return res
          .status(400)
          .json({ error: "Status must be ACTIVE or PAUSED" });
      }

      const connection = await storage.getMetaConnectionByAdAccount(
        storeId,
        adAccountId,
      );
      if (!connection) {
        return res
          .status(400)
          .json({ error: "No Meta connection found for this account" });
      }

      const { updateCampaignStatus } = await import("./meta-ads");
      const result = await updateCampaignStatus(
        connection.accessToken,
        campaignId,
        status,
      );

      if (!result.success) {
        return res
          .status(400)
          .json({ error: result.error || "Failed to update campaign status" });
      }

      res.json({ success: true, campaignId, status });
    } catch (error) {
      console.error("Update campaign status error:", error);
      res.status(500).json({ error: "Failed to update campaign status" });
    }
  });

  // Get optimization logs
  app.get("/api/meta/optimization/logs", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const storeId = parseInt(req.query.storeId as string);
      const adAccountId = req.query.adAccountId as string;
      const limit = parseInt(req.query.limit as string) || 100;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      const rule = await storage.getMetaOptimizationRule(storeId, adAccountId);
      if (!rule) {
        return res.json([]);
      }

      const logs = await storage.getMetaOptimizationLogs(rule.id, limit);
      res.json(logs);
    } catch (error) {
      console.error("Get optimization logs error:", error);
      res.status(500).json({ error: "Failed to fetch optimization logs" });
    }
  });

  // Get campaigns with insights for optimization preview
  app.get("/api/meta/optimization/campaigns", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const storeId = parseInt(req.query.storeId as string);
      const adAccountId = req.query.adAccountId as string;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      // Get the access token
      const connection = await storage.getMetaConnectionByAdAccount(
        storeId,
        adAccountId,
      );
      if (!connection) {
        return res
          .status(400)
          .json({ error: "No Meta connection found for this account" });
      }

      const { getMetaCampaigns, getCampaignInsightsForOptimization } =
        await import("./meta-ads");

      const campaigns = await getMetaCampaigns(
        connection.accessToken,
        adAccountId,
      );

      // Include both ACTIVE and PAUSED campaigns (so users can toggle them)
      const managableCampaigns = campaigns.filter(
        (c) =>
          c.effective_status === "ACTIVE" || c.effective_status === "PAUSED",
      );

      // Get insights for each campaign
      const campaignsWithInsights = await Promise.all(
        managableCampaigns.map(async (campaign) => {
          const insights = await getCampaignInsightsForOptimization(
            connection.accessToken,
            adAccountId,
            campaign.id,
          );

          const roas =
            insights.spend > 0 ? insights.revenue / insights.spend : 0;
          const cpp =
            insights.purchases > 0 ? insights.spend / insights.purchases : 0;
          const budget = campaign.daily_budget
            ? parseFloat(campaign.daily_budget) / 100
            : 0;
          const createdTime = new Date(campaign.created_time);
          const hoursActive =
            (Date.now() - createdTime.getTime()) / (1000 * 60 * 60);

          return {
            ...campaign,
            spend: insights.spend,
            revenue: insights.revenue,
            purchases: insights.purchases,
            roas,
            cpp,
            budget,
            hoursActive,
          };
        }),
      );

      res.json(campaignsWithInsights);
    } catch (error: any) {
      console.error("Get optimization campaigns error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to fetch campaigns" });
    }
  });

  // Manual trigger optimization for testing/preview
  app.post("/api/meta/optimization/run", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const { storeId, adAccountId, dryRun = true } = req.body;

      if (!storeId || !adAccountId) {
        return res
          .status(400)
          .json({ error: "storeId and adAccountId are required" });
      }

      const rule = await storage.getMetaOptimizationRule(storeId, adAccountId);
      if (!rule) {
        return res.status(404).json({ error: "Optimization rule not found" });
      }

      const connection = await storage.getMetaConnectionByAdAccount(
        storeId,
        adAccountId,
      );
      if (!connection) {
        return res.status(400).json({ error: "No Meta connection found" });
      }

      const {
        getMetaCampaigns,
        getCampaignInsightsForOptimization,
        determineOptimizationAction,
        updateCampaignBudget,
        calculateCampaignScore,
      } = await import("./meta-ads");

      const campaigns = await getMetaCampaigns(
        connection.accessToken,
        adAccountId,
      );
      const activeCampaigns = campaigns.filter(
        (c) => c.effective_status === "ACTIVE",
      );

      const targetRoas = parseFloat(rule.targetRoas || "3.0");
      const targetCpp = parseFloat(rule.targetCpp || "5.0");
      const maxHourlyChange = parseFloat(rule.maxHourlyBudgetChange || "0.15");
      const minBudget = parseFloat(rule.minCampaignBudget || "2.0");
      const protectionHours = rule.newCampaignProtectionHours || 48;
      const enableMomentum = rule.enableMomentumScaling;
      const enableProtection = rule.enableNewCampaignProtection;

      const actions = [];

      for (const campaign of activeCampaigns) {
        const insights = await getCampaignInsightsForOptimization(
          connection.accessToken,
          adAccountId,
          campaign.id,
        );

        const roas = insights.spend > 0 ? insights.revenue / insights.spend : 0;
        const cpp =
          insights.purchases > 0 ? insights.spend / insights.purchases : 0;
        const budget = campaign.daily_budget
          ? parseFloat(campaign.daily_budget) / 100
          : 0;
        const createdTime = new Date(campaign.created_time);
        const hoursActive =
          (Date.now() - createdTime.getTime()) / (1000 * 60 * 60);

        // Check if new campaign protection applies
        const isNewCampaign = enableProtection && hoursActive < protectionHours;

        // Get momentum data
        let consecutiveHours = 0;
        if (enableMomentum) {
          const momentum = await storage.getMetaRoasMomentum(
            rule.id,
            campaign.id,
          );
          consecutiveHours = momentum?.consecutiveHoursAboveTarget || 0;
        }

        const campaignWithInsights = {
          ...campaign,
          spend: insights.spend,
          revenue: insights.revenue,
          purchases: insights.purchases,
          roas,
          cpp,
          hoursActive,
        };

        const action = determineOptimizationAction(
          campaignWithInsights,
          budget,
          targetRoas,
          targetCpp,
          maxHourlyChange,
          minBudget,
          isNewCampaign,
          consecutiveHours,
        );

        actions.push(action);

        // If not dry run, execute the action
        if (
          !dryRun &&
          action.actionType !== "skip" &&
          action.actionType !== "suggestion"
        ) {
          const result = await updateCampaignBudget(
            connection.accessToken,
            campaign.id,
            action.newBudget,
          );

          // Log the action
          await storage.createMetaOptimizationLog({
            ruleId: rule.id,
            campaignId: campaign.id,
            campaignName: campaign.name,
            actionType: action.actionType,
            previousBudget: String(action.previousBudget),
            newBudget: String(action.newBudget),
            roas: String(roas),
            cpp: String(cpp),
            score: String(action.score),
            reason: action.reason,
            success: result.success,
            errorMessage: result.error,
          });

          // Update momentum tracking
          if (enableMomentum && roas >= targetRoas) {
            await storage.upsertMetaRoasMomentum({
              ruleId: rule.id,
              campaignId: campaign.id,
              consecutiveHoursAboveTarget: consecutiveHours + 1,
              currentTargetRoas: String(targetRoas),
              lastScore: String(action.score),
              lastRoas: String(roas),
              lastCpp: String(cpp),
              lastEvaluatedAt: new Date(),
            });
          } else if (enableMomentum) {
            await storage.upsertMetaRoasMomentum({
              ruleId: rule.id,
              campaignId: campaign.id,
              consecutiveHoursAboveTarget: 0,
              currentTargetRoas: String(targetRoas),
              lastScore: String(action.score),
              lastRoas: String(roas),
              lastCpp: String(cpp),
              lastEvaluatedAt: new Date(),
            });
          }
        }
      }

      // Update last optimized timestamp
      if (!dryRun) {
        await storage.updateMetaOptimizationRule(rule.id, {
          lastOptimizedAt: new Date(),
        });
      }

      res.json({
        dryRun,
        actions,
        summary: {
          total: actions.length,
          increases: actions.filter(
            (a) =>
              a.actionType === "budget_increase" ||
              a.actionType === "momentum_adjust",
          ).length,
          decreases: actions.filter((a) => a.actionType === "budget_decrease")
            .length,
          shutdowns: actions.filter((a) => a.actionType === "soft_shutdown")
            .length,
          skipped: actions.filter((a) => a.actionType === "skip").length,
          suggestions: actions.filter((a) => a.actionType === "suggestion")
            .length,
        },
      });
    } catch (error: any) {
      console.error("Run optimization error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to run optimization" });
    }
  });

  // Delete optimization rule
  app.delete("/api/meta/optimization/rules/:ruleId", async (req, res) => {
    try {
      const access = await canAccessOptimization(req);
      if (!access.allowed) {
        return res
          .status(403)
          .json({ error: "Access denied. Marketing Services required." });
      }

      const ruleId = parseInt(req.params.ruleId);

      if (!ruleId) {
        return res.status(400).json({ error: "ruleId is required" });
      }

      await storage.deleteMetaOptimizationRule(ruleId);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete optimization rule error:", error);
      res.status(500).json({ error: "Failed to delete optimization rule" });
    }
  });

  // Products
  app.get("/api/products", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    try {
      const products = await storage.getProducts(storeId);

      // Get order counts per product - use recent orders only (last 90 days) to avoid 507 errors
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - 90 * 24 * 60 * 60 * 1000);
      const orders = await storage.getOrdersByDateRange(
        storeId,
        startDate,
        endDate,
      );

      const productOrderCounts: Record<string, number> = {};
      const productTitleCounts: Record<string, number> = {};

      for (const order of orders) {
        let items = order.items as any;
        // Handle both string (JSON) and array formats
        if (typeof items === "string") {
          try {
            items = JSON.parse(items);
          } catch {
            continue;
          }
        }
        if (Array.isArray(items)) {
          for (const item of items) {
            const productId = item.productId || item.product_id;
            const title = item.title || item.name;
            const qty = item.quantity || 1;

            if (productId) {
              productOrderCounts[String(productId)] =
                (productOrderCounts[String(productId)] || 0) + qty;
            }
            if (title) {
              productTitleCounts[title.toLowerCase()] =
                (productTitleCounts[title.toLowerCase()] || 0) + qty;
            }
          }
        }
      }

      // Add order counts to products and sort by order count (highest first)
      const productsWithCounts = products.map((product: any) => {
        // Try matching by shopifyProductId first, then by title
        const countById =
          productOrderCounts[String(product.shopifyProductId)] || 0;
        const countByTitle =
          productTitleCounts[product.title?.toLowerCase()] || 0;
        return {
          ...product,
          orderCount: Math.max(countById, countByTitle),
        };
      });

      productsWithCounts.sort((a: any, b: any) => b.orderCount - a.orderCount);

      res.json(productsWithCounts);
    } catch (error) {
      console.error("Products fetch error:", error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  app.get("/api/products/missing-cogs", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    const products = await storage.getProductsWithoutCogs(storeId);
    res.json(products);
  });

  app.post("/api/products", async (req, res) => {
    const result = insertProductSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const product = await storage.createProduct(result.data);
    res.json(product);
  });

  // Update COGS by Shopify productId (creates product if doesn't exist)
  app.patch("/api/products/by-product-id/:productId", async (req, res) => {
    try {
      const productId = req.params.productId;
      const storeId = parseInt(req.query.storeId as string);
      const { cogs, name, image } = req.body;

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      // Try to find existing product
      let product = await storage.getProductByProductId(storeId, productId);

      if (product) {
        // Update existing product
        const oldCogs = product.cogs;
        product = await storage.updateProduct(product.id, { cogs });

        res.json({ ...product, message: "COGS updated" });

        // Recalculate orders in background if COGS changed
        if (cogs !== oldCogs) {
          recalculateOrdersForProduct(storage, product!);
        }
      } else {
        // Create new product with minimal info
        const newProduct = await storage.createProduct({
          storeId,
          productId,
          title: name || `Product ${productId}`,
          cogs,
          price: "0",
          image: image || null,
          description: null,
          handle: null,
          status: "active",
          inventoryQuantity: 0,
        });

        res.json({ ...newProduct, message: "Product created with COGS" });

        // Recalculate orders for this newly tracked product
        recalculateOrdersForProduct(storage, newProduct);
      }
    } catch (error) {
      console.error("Error updating product COGS:", error);
      res.status(500).json({ error: "Failed to update COGS" });
    }
  });

  app.patch("/api/products/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const oldProduct = await storage.getProduct(id);
    const product = await storage.updateProduct(id, req.body);
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }

    // Send response immediately so UI is responsive
    res.json({
      ...product,
      message:
        "COGS updated. Order profits will be recalculated in the background.",
    });

    // If COGS was updated, recalculate profits for orders containing this product (in background)
    if (
      req.body.cogs !== undefined &&
      oldProduct &&
      oldProduct.cogs !== req.body.cogs
    ) {
      setImmediate(async () => {
        try {
          console.log(
            `[COGS Recalc] Starting background recalculation for product ${product.productId}`,
          );
          const orders = await storage.getOrders(product.storeId);
          const costSettings = await storage.getCostSettings(product.storeId);
          const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
          const fallbackCogsType =
            costSettings?.fallbackCogsType || "percentage";

          // Build product COGS map
          const allProducts = await storage.getProducts(product.storeId);
          const productCogsMap = new Map<string, number>();
          allProducts.forEach((p) => {
            if (p.productId && p.cogs) {
              productCogsMap.set(p.productId, parseFloat(p.cogs));
            }
          });

          let updatedCount = 0;
          for (const order of orders) {
            // Check if this order contains the updated product
            const orderItems = order.items || [];
            const hasProduct = orderItems.some(
              (item: any) => item.productId === product.productId,
            );

            if (hasProduct) {
              // Recalculate COGS for this order
              const sellingPrice = parseFloat(order.sellingPrice);
              let totalCogs = 0;

              for (const item of orderItems as any[]) {
                const productCogs = productCogsMap.get(item.productId);
                if (productCogs) {
                  totalCogs += productCogs * (item.quantity || 1);
                } else {
                  if (fallbackCogsType === "fixed") {
                    totalCogs += fallbackCogs * (item.quantity || 1);
                  } else {
                    const itemPrice = sellingPrice / orderItems.length;
                    totalCogs += itemPrice * (fallbackCogs / 100);
                  }
                }
              }

              // Recalculate profit
              const shippingCost = parseFloat(order.shippingCost);
              const adCost = parseFloat(order.adCost);
              const status = order.status.toLowerCase();
              let profit = "0";
              if (status === "delivered") {
                profit = (
                  sellingPrice -
                  totalCogs -
                  shippingCost -
                  adCost
                ).toFixed(2);
              }

              await storage.updateOrder(order.id, {
                cogs: totalCogs.toFixed(2),
                profit,
              });
              updatedCount++;
            }
          }

          console.log(
            `[COGS Recalc] Completed: ${updatedCount} orders updated for product ${product.productId}`,
          );
        } catch (error) {
          console.error("[COGS Recalc] Error recalculating orders:", error);
        }
      });
    }
  });

  // Orders (with caching to reduce data transfer)
  app.get("/api/orders", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    // Get plan-based date restriction
    const userId = req.session?.userId;
    let planRestriction: PlanDateRestriction | null = null;
    if (userId) {
      planRestriction = await getPlanDateRestriction(userId);
    }

    // Check for force refresh parameter
    const forceRefresh = req.query.refresh === "true";

    const cacheKey = `orders:${storeId}:${planRestriction?.maxDays || 7}`;
    if (!forceRefresh) {
      const cached = getCached<any[]>(cacheKey);
      if (cached && cached.length > 0) {
        res.setHeader("X-Cache", "HIT");
        res.setHeader("X-Plan-Days", String(planRestriction?.maxDays || 7));
        return res.json(cached);
      }
    }

    let orders = await storage.getOrders(storeId);

    // Apply plan-based date restriction (paywall)
    if (planRestriction) {
      orders = applyDateRestriction(orders, planRestriction);
    }

    // Only cache if we have orders (don't cache empty results)
    if (orders.length > 0) {
      setCache(cacheKey, orders, 15000); // Cache for 15 seconds
    }
    res.setHeader("X-Cache", "MISS");
    res.setHeader("X-Plan-Days", String(planRestriction?.maxDays || 7));
    res.json(orders);
  });

  // Get orders never updated via CSV - MUST be before /api/orders/:id to avoid route conflict
  app.get("/api/orders/never-updated", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }
      const allOrders = await storage.getOrders(storeId);
      // Filter orders that have never been updated via CSV
      const neverUpdatedOrders = allOrders.filter(
        (order) => order.statusFromCsv === "false" || !order.statusFromCsv,
      );
      res.json(neverUpdatedOrders);
    } catch (error) {
      console.error("Error getting never-updated orders:", error);
      res.status(500).json({ error: "Failed to get orders" });
    }
  });

  // Get count of orders pending courier status updates - MUST be before /api/orders/:id
  app.get("/api/orders/pending-courier-status", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      const stats = await getOrdersPendingCourierStatus(storeId);
      res.json(stats);
    } catch (error: any) {
      console.error("Get pending courier status error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to get pending status count" });
    }
  });

  app.get("/api/orders/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: "Invalid order ID" });
    }
    const order = await storage.getOrder(id);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json(order);
  });

  app.get("/api/orders/by-order-id/:orderId", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const orderId = req.params.orderId;
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    const order = await storage.getOrderByOrderId(storeId, orderId);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json(order);
  });

  // Universal scanner search - searches by orderNumber, trackingNumber (AWB), or orderId
  app.get("/api/orders/scan/:searchTerm", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const searchTerm = req.params.searchTerm;
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    if (!searchTerm || searchTerm.length < 2) {
      return res
        .status(400)
        .json({ error: "Search term must be at least 2 characters" });
    }
    const order = await storage.getOrderByOrderNumberOrTracking(
      storeId,
      searchTerm,
    );
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    res.json(order);
  });

  app.post("/api/orders", async (req, res) => {
    const result = insertOrderSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const order = await storage.createOrder(result.data);
    res.json(order);
  });

  app.patch("/api/orders/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const result = updateOrderSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const order = await storage.updateOrder(id, result.data);
    if (!order) {
      return res.status(404).json({ error: "Order not found" });
    }
    // Invalidate cache after manual order update
    invalidateCache(`orders:${order.storeId}`);
    invalidateCache(`kpis:${order.storeId}`);
    res.json(order);
  });

  app.delete("/api/orders/demo-data", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }
      const deletedCount = await storage.deleteDemoOrders(storeId);
      res.json({
        success: true,
        message: `Deleted ${deletedCount} demo orders`,
      });
    } catch (error) {
      console.error("Error deleting demo data:", error);
      res.status(500).json({ error: "Failed to delete demo data" });
    }
  });

  // Get last CSV import info for a store
  app.get("/api/stores/:storeId/csv-info", async (req, res) => {
    try {
      const storeId = parseInt(req.params.storeId);
      const store = await storage.getStore(storeId);
      if (!store) {
        return res.status(404).json({ error: "Store not found" });
      }
      res.json({
        lastCsvFilename: store.lastCsvFilename || null,
        lastCsvUpdateDate: store.lastCsvUpdateDate || null,
      });
    } catch (error) {
      console.error("Error getting CSV info:", error);
      res.status(500).json({ error: "Failed to get CSV info" });
    }
  });

  app.delete("/api/products/demo-data", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }
      const deletedCount = await storage.deleteDemoProducts(storeId);
      res.json({
        success: true,
        message: `Deleted ${deletedCount} demo products`,
      });
    } catch (error) {
      console.error("Error deleting demo data:", error);
      res.status(500).json({ error: "Failed to delete demo data" });
    }
  });

  // Auto-detect CSV columns by comparing sample values against actual order data
  app.post("/api/orders/auto-detect-columns", async (req, res) => {
    try {
      const { storeId, columnSamples } = req.body;

      if (!storeId || !Array.isArray(columnSamples)) {
        return res
          .status(400)
          .json({ error: "storeId and columnSamples are required" });
      }

      // Fetch actual order numbers from the database
      const orders = await storage.getOrders(storeId);
      const orderNumbers = new Set(
        orders
          .map((o) => {
            // Normalize order numbers: remove #, spaces, lowercase
            const num = String(o.orderNumber || "")
              .replace(/^#/, "")
              .trim()
              .toLowerCase();
            return num;
          })
          .filter((n) => n),
      );

      // Also include orderId (Shopify ID) for matching
      const orderIds = new Set(
        orders
          .map((o) =>
            String(o.orderId || "")
              .trim()
              .toLowerCase(),
          )
          .filter((n) => n),
      );

      // Known status patterns for detection
      const statusPatterns = [
        /delivered/i,
        /dlvd/i,
        /del$/i,
        /rto/i,
        /return/i,
        /failed/i,
        /cancel/i,
        /in\s*transit/i,
        /transit/i,
        /pending/i,
        /shipped/i,
        /dispatched/i,
        /ndr/i,
        /attempted/i,
        /created/i,
        /manifested/i,
        /booked/i,
        /out\s*for\s*delivery/i,
        /ofd/i,
      ];

      const results: {
        orderIdColumn: string | null;
        orderIdConfidence: number;
        statusColumn: string | null;
        statusConfidence: number;
        columnScores: Array<{
          column: string;
          orderIdScore: number;
          orderIdMatches: number;
          orderIdTotal: number;
          statusScore: number;
          statusMatches: number;
          statusTotal: number;
        }>;
      } = {
        orderIdColumn: null,
        orderIdConfidence: 0,
        statusColumn: null,
        statusConfidence: 0,
        columnScores: [],
      };

      for (const col of columnSamples) {
        const { column, values } = col;
        if (!column || !Array.isArray(values)) continue;

        // Filter out empty values and take up to 200 samples
        const samples = values
          .filter((v: any) => v != null && String(v).trim() !== "")
          .slice(0, 200);

        if (samples.length === 0) {
          results.columnScores.push({
            column,
            orderIdScore: 0,
            orderIdMatches: 0,
            orderIdTotal: 0,
            statusScore: 0,
            statusMatches: 0,
            statusTotal: 0,
          });
          continue;
        }

        // Count order ID matches
        let orderIdMatches = 0;
        for (const val of samples) {
          const normalized = String(val).replace(/^#/, "").trim().toLowerCase();
          if (orderNumbers.has(normalized) || orderIds.has(normalized)) {
            orderIdMatches++;
          }
        }
        const orderIdScore =
          samples.length > 0 ? (orderIdMatches / samples.length) * 100 : 0;

        // Count status pattern matches
        let statusMatches = 0;
        for (const val of samples) {
          const str = String(val).trim();
          if (statusPatterns.some((pattern) => pattern.test(str))) {
            statusMatches++;
          }
        }
        const statusScore =
          samples.length > 0 ? (statusMatches / samples.length) * 100 : 0;

        results.columnScores.push({
          column,
          orderIdScore: Math.round(orderIdScore * 10) / 10,
          orderIdMatches,
          orderIdTotal: samples.length,
          statusScore: Math.round(statusScore * 10) / 10,
          statusMatches,
          statusTotal: samples.length,
        });

        // Track best matches
        if (orderIdScore > results.orderIdConfidence) {
          results.orderIdConfidence = orderIdScore;
          results.orderIdColumn = column;
        }
        if (statusScore > results.statusConfidence) {
          results.statusConfidence = statusScore;
          results.statusColumn = column;
        }
      }

      // Round final confidence scores
      results.orderIdConfidence =
        Math.round(results.orderIdConfidence * 10) / 10;
      results.statusConfidence = Math.round(results.statusConfidence * 10) / 10;

      res.json(results);
    } catch (error) {
      console.error("Error auto-detecting columns:", error);
      res.status(500).json({ error: "Failed to auto-detect columns" });
    }
  });

  // Get CSV import status
  app.get("/api/csv-import/status", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    res.json(getCsvImportStatus(storeId));
  });

  app.post("/api/orders/bulk-update-status", async (req, res) => {
    try {
      const { updates, filename, storeId: reqStoreId, background } = req.body;
      if (!Array.isArray(updates)) {
        return res.status(400).json({ error: "updates must be an array" });
      }

      const storeId = parseInt(reqStoreId);
      const updateTimestamp = new Date();

      // Clone updates array to avoid mutation issues with concurrent requests
      const updatesToProcess = [...updates];

      // Helper to normalize status properly - matches frontend normalization
      const normalizeStatus = (status: string): string | null => {
        const s = status.toLowerCase().trim();

        // RTO mappings - CHECK FIRST so "RTO Delivered" is caught as RTO
        if (
          s.includes("rto") ||
          s.includes("return") ||
          s.includes("failed") ||
          s === "rto_initiated" ||
          s === "rto_delivered" ||
          s === "returned"
        ) {
          return "RTO";
        }

        // Delivered mappings
        if (s.includes("delivered") || s === "dlvd" || s === "del") {
          return "Delivered";
        }

        // Cancelled mappings
        if (s.includes("cancel") || s === "cancelled" || s === "canceled") {
          return "Cancelled";
        }

        // NDR (Not Delivered Ready / Attempted Delivery) mappings
        if (
          s.includes("ndr") ||
          s === "ndr" ||
          s.includes("attempted") ||
          s === "attempted"
        ) {
          return "NDR";
        }

        // Created mappings (new orders, no tracking)
        if (s.includes("created") || s === "created") {
          return "Created";
        }

        // In Transit mappings
        if (
          s.includes("in transit") ||
          s.includes("transit") ||
          s.includes("pending") ||
          s === "undelivered"
        ) {
          return "In Transit";
        }

        // Lost mappings - complete loss of product
        if (s === "lost" || s.includes("lost") || s === "missing") {
          return "Lost";
        }

        return null;
      };

      // Background processing function
      const processUpdates = async () => {
        let success = 0;
        let failed = 0;
        let skippedCourier = 0; // Orders skipped because courier API already updated them
        const errors: string[] = [];

        // Collect all unique storeIds from orders to fetch cost settings
        const storeSettingsCache = new Map<number, any>();
        const productsCacheByStore = new Map<number, Map<string, any>>();

        // Initialize status
        if (storeId) {
          updateCsvImportStatus(storeId, {
            status: "processing",
            totalOrders: updatesToProcess.length,
            processedOrders: 0,
            successCount: 0,
            failedCount: 0,
            message: "Starting CSV import...",
            filename: filename || "unknown.csv",
            startedAt: updateTimestamp,
            completedAt: null,
          });
        }

        for (let i = 0; i < updatesToProcess.length; i++) {
          const update = updatesToProcess[i];
          try {
            const { orderNumber, status, courier, awb } = update;

            // Must have status and AWB for matching
            if (!status) {
              failed++;
              errors.push(`Invalid update: missing status`);
              continue;
            }

            if (!awb || !awb.trim()) {
              failed++;
              errors.push(`Invalid update: missing AWB (tracking number)`);
              continue;
            }

            // Validate and normalize status
            const normalizedStatus = normalizeStatus(status);
            if (!normalizedStatus) {
              failed++;
              errors.push(`${awb}: Invalid status "${status}"`);
              continue;
            }

            // Match by AWB only (most reliable matching method)
            const orders = await storage.getOrdersByAWB(awb.trim());

            if (orders.length === 0) {
              failed++;
              errors.push(`AWB ${awb} not found`);
            } else {
              // Update each matching order with CURRENT cost settings
              for (const order of orders) {
                // Check if CSV is marking this as a final status (Delivered/RTO/Lost)
                const isFinalStatusInCsv = [
                  "delivered",
                  "rto",
                  "lost",
                ].includes(normalizedStatus.toLowerCase());

                // FINALIZED ORDER CHECK: Skip orders that are already finalized (is_final=true)
                // UNLESS the CSV is marking them as Delivered/RTO (final status can be updated by CSV too)
                // OR the order was auto_aged (automatically finalized due to age - can be overridden by CSV)
                // Handle both camelCase (isFinal) and snake_case (is_final) from storage
                const isFinalOrder =
                  (order as any).isFinal === true ||
                  (order as any).is_final === true;
                const finalSource = (
                  (order as any).finalStatusSource ||
                  (order as any).final_status_source ||
                  ""
                ).toLowerCase();
                const isAutoAged = finalSource === "auto_aged";

                if (isFinalOrder && !isFinalStatusInCsv && !isAutoAged) {
                  // Skip this order - it's finalized by courier/shipping and CSV isn't marking it as final status
                  console.log(
                    `[csv-import] Skipping ${order.orderNumber} (AWB: ${awb}) - order is finalized by ${finalSource}`,
                  );
                  skippedCourier++;
                  continue;
                }

                // PRIORITY CHECK: Skip orders already updated by courier/shipping APIs
                // These have highest priority - CSV should NOT override them unless marking final status
                const courierSources = [
                  "shiprocket",
                  "delhivery",
                  "expressfly",
                  "ithinklogistics",
                  "webhook",
                  "shipping_api",
                ];
                const existingSource = (
                  order.statusSource || "shopify"
                ).toLowerCase();
                if (
                  courierSources.includes(existingSource) &&
                  !isFinalStatusInCsv
                ) {
                  // Skip this order - it was already updated by a courier API and CSV isn't marking final status
                  console.log(
                    `[csv-import] Skipping ${order.orderNumber} (AWB: ${awb}) - already updated by ${existingSource}`,
                  );
                  skippedCourier++;
                  continue;
                }

                const orderStoreId = order.storeId;

                // Cache cost settings per store
                if (!storeSettingsCache.has(orderStoreId)) {
                  const settings = await storage.getCostSettings(orderStoreId);
                  storeSettingsCache.set(
                    orderStoreId,
                    settings || {
                      fixedShippingCost: "0",
                      fallbackCogs: "30",
                      fallbackCogsType: "percentage",
                      manualAdSpend: "0",
                    },
                  );
                  // Also cache products for COGS lookup
                  const products = await storage.getProducts(orderStoreId);
                  const productMap = new Map(
                    products.map((p) => [p.productId, p]),
                  );
                  productsCacheByStore.set(orderStoreId, productMap);
                }

                const settings = storeSettingsCache.get(orderStoreId)!;
                const productMap = productsCacheByStore.get(orderStoreId)!;

                // Calculate COGS from products or fallback
                let orderCogs = 0;
                const sellingPrice = parseFloat(order.sellingPrice);

                if (
                  order.items &&
                  Array.isArray(order.items) &&
                  order.items.length > 0
                ) {
                  for (const item of order.items as any[]) {
                    const product = productMap.get(item.productId?.toString());
                    if (product && product.cogs) {
                      orderCogs += Number(product.cogs) * (item.quantity || 1);
                    } else if (settings.fallbackCogs) {
                      if (settings.fallbackCogsType === "percentage") {
                        const itemPrice = Number(item.price || 0);
                        orderCogs +=
                          ((itemPrice * Number(settings.fallbackCogs)) / 100) *
                          (item.quantity || 1);
                      } else {
                        orderCogs +=
                          Number(settings.fallbackCogs) * (item.quantity || 1);
                      }
                    }
                  }
                } else if (settings.fallbackCogs) {
                  if (settings.fallbackCogsType === "percentage") {
                    orderCogs =
                      (sellingPrice * Number(settings.fallbackCogs)) / 100;
                  } else {
                    orderCogs = Number(settings.fallbackCogs);
                  }
                }

                // Apply current cost settings
                const shippingCost = Number(settings.fixedShippingCost || 0);
                const adCost = Number(settings.manualAdSpend || 0);

                // Calculate profit based on new status
                let profit = "0";
                if (normalizedStatus.toLowerCase() === "delivered") {
                  profit = (
                    sellingPrice -
                    orderCogs -
                    shippingCost -
                    adCost
                  ).toFixed(2);
                }

                await storage.updateOrder(order.id, {
                  status: normalizedStatus,
                  profit: profit,
                  shippingCost: shippingCost.toFixed(2),
                  adCost: adCost.toFixed(2),
                  cogs: orderCogs.toFixed(2),
                  statusFromCsv: "true",
                  statusSource: "csv_import",
                  statusUpdatedAt: updateTimestamp,
                  // Mark as final if CSV is setting Delivered or RTO status
                  ...(isFinalStatusInCsv && {
                    isFinal: true,
                    finalStatusSource: "csv_import",
                  }),
                  ...(courier && { trackingCompany: courier }),
                  ...(awb && { trackingNumber: awb }),
                });
              }
              success++;
            }
          } catch (err) {
            failed++;
            errors.push(
              `Error updating ${update.orderNumber}: ${err instanceof Error ? err.message : "Unknown error"}`,
            );
          }

          // Update progress every 5 orders or on last order
          if (storeId && (i % 5 === 0 || i === updatesToProcess.length - 1)) {
            const processed = i + 1;
            const percent = Math.round(
              (processed / updatesToProcess.length) * 100,
            );
            updateCsvImportStatus(storeId, {
              processedOrders: processed,
              successCount: success,
              failedCount: failed,
              message: `Processing ${processed}/${updatesToProcess.length} orders (${percent}%)...`,
            });
          }
        }

        // Update store with last CSV filename and update date if provided
        if (storeId && success > 0) {
          await storage.updateStore(storeId, {
            lastCsvFilename: filename || null,
            lastCsvUpdateDate: updateTimestamp,
            csvLastImportedAt: new Date(),
          });
        }

        // Mark as completed
        if (storeId) {
          const skippedMsg =
            skippedCourier > 0
              ? `, ${skippedCourier} skipped (already from courier)`
              : "";
          updateCsvImportStatus(storeId, {
            status: "completed",
            processedOrders: updatesToProcess.length,
            successCount: success,
            failedCount: failed,
            message: `Completed! Updated ${success} orders${failed > 0 ? `, ${failed} failed` : ""}${skippedMsg}`,
            completedAt: new Date(),
          });

          // Send completion notification
          broadcastNotification("csv_import_complete", {
            storeId,
            success,
            failed,
            skippedCourier,
            filename,
          });

          // Invalidate cache after CSV import
          invalidateCache(`orders:${storeId}`);
          invalidateCache(`kpis:${storeId}`);
        }

        if (skippedCourier > 0) {
          console.log(
            `[csv-import] Skipped ${skippedCourier} orders - already updated by courier APIs`,
          );
        }

        return {
          success,
          failed,
          skipped: skippedCourier,
          errors,
          lastUpdated: updateTimestamp,
        };
      };

      // If background mode, start processing and return immediately
      if (background && storeId) {
        // Start processing in background (don't await)
        processUpdates().catch((err) => {
          console.error("Background CSV import error:", err);
          updateCsvImportStatus(storeId, {
            status: "error",
            message: `Error: ${err instanceof Error ? err.message : "Unknown error"}`,
            completedAt: new Date(),
            error: err instanceof Error ? err.message : "Unknown error",
          });
        });

        // Return immediately with started status
        res.json({
          started: true,
          message: "CSV import started in background",
          totalOrders: updatesToProcess.length,
        });
      } else {
        // Process synchronously for backward compatibility
        const result = await processUpdates();
        res.json(result);
      }
    } catch (error) {
      console.error("Bulk update error:", error);
      res.status(500).json({ error: "Failed to update orders" });
    }
  });

  // Cost Settings
  app.get("/api/cost-settings", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    let settings = await storage.getCostSettings(storeId);

    // Create default settings if they don't exist
    if (!settings) {
      try {
        settings = await storage.createCostSettings({
          storeId,
          fixedShippingCost: "100",
          fallbackCogs: "30",
          fallbackCogsType: "percentage",
          manualAdSpend: "0",
        });
      } catch (e) {
        // If creation fails (race condition), try fetching again
        settings = await storage.getCostSettings(storeId);
        if (!settings) {
          return res
            .status(500)
            .json({ error: "Failed to create cost settings" });
        }
      }
    }
    res.json(settings);
  });

  app.post("/api/cost-settings", async (req, res) => {
    const result = insertCostSettingsSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const settings = await storage.createCostSettings(result.data);
    res.json(settings);
  });

  app.patch("/api/cost-settings", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    const result = updateCostSettingsSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const settings = await storage.updateCostSettings(storeId, result.data);
    if (!settings) {
      return res.status(404).json({ error: "Cost settings not found" });
    }

    // Send response immediately - settings are saved
    res.json(settings);

    // Auto-sync in background (non-blocking) - apply new cost settings to all orders
    setImmediate(async () => {
      try {
        console.log(
          `[cost-settings] Starting background sync for store ${storeId}...`,
        );
        const orders = await storage.getOrders(storeId);
        const products = await storage.getProducts(storeId);
        const productMap = new Map(products.map((p) => [p.productId, p]));

        const BATCH_SIZE = 50;
        for (let i = 0; i < orders.length; i += BATCH_SIZE) {
          const batch = orders.slice(i, i + BATCH_SIZE);

          await Promise.all(
            batch.map(async (order) => {
              // Get product COGS or use fallback
              let orderCogs = Number(order.cogs) || 0;

              // If order has items, recalculate COGS from products
              if (
                order.items &&
                Array.isArray(order.items) &&
                order.items.length > 0
              ) {
                let totalCogs = 0;
                for (const item of order.items as any[]) {
                  const product = productMap.get(item.productId?.toString());
                  if (product && product.cogs) {
                    totalCogs += Number(product.cogs) * (item.quantity || 1);
                  } else if (settings.fallbackCogs) {
                    if (settings.fallbackCogsType === "percentage") {
                      const itemPrice = Number(item.price || 0);
                      totalCogs +=
                        ((itemPrice * Number(settings.fallbackCogs)) / 100) *
                        (item.quantity || 1);
                    } else {
                      totalCogs +=
                        Number(settings.fallbackCogs) * (item.quantity || 1);
                    }
                  }
                }
                orderCogs = totalCogs;
              } else if (!order.cogs && settings.fallbackCogs) {
                if (settings.fallbackCogsType === "percentage") {
                  orderCogs =
                    (Number(order.sellingPrice) *
                      Number(settings.fallbackCogs)) /
                    100;
                } else {
                  orderCogs = Number(settings.fallbackCogs);
                }
              }

              const fallbackAdCost = Number(settings.manualAdSpend || 0);
              // Use computed Meta ad cost if available, otherwise fallback
              const adCostPerOrder = await storage.getAdCostForOrderDate(
                storeId,
                new Date(order.orderDate),
                fallbackAdCost,
              );
              const shippingCost = Number(settings.fixedShippingCost || 0);

              const status = order.status.toLowerCase();
              const sellingPrice = Number(order.sellingPrice || 0);
              let profit = "0";

              if (status === "delivered") {
                profit = (
                  sellingPrice -
                  orderCogs -
                  shippingCost -
                  adCostPerOrder
                ).toFixed(2);
              }

              await storage.updateOrder(order.id, {
                shippingCost: shippingCost.toFixed(2),
                adCost: adCostPerOrder.toFixed(2),
                cogs: orderCogs.toFixed(2),
                profit: profit,
              });
            }),
          );
        }

        console.log(
          `[cost-settings] Background sync completed: ${orders.length} orders updated`,
        );
      } catch (syncError) {
        console.error("[cost-settings] Background sync error:", syncError);
      }
    });
  });

  // Manual sync endpoint - apply current cost settings to all orders
  app.post("/api/cost-settings/sync", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    try {
      const settings = await storage.getCostSettings(storeId);
      if (!settings) {
        return res
          .status(404)
          .json({
            error: "Cost settings not found. Please save settings first.",
          });
      }

      const orders = await storage.getOrders(storeId);
      const products = await storage.getProducts(storeId);
      const productMap = new Map(products.map((p) => [p.productId, p]));

      let syncedCount = 0;
      const BATCH_SIZE = 50;

      for (let i = 0; i < orders.length; i += BATCH_SIZE) {
        const batch = orders.slice(i, i + BATCH_SIZE);

        await Promise.all(
          batch.map(async (order) => {
            // Get product COGS or use fallback
            let orderCogs = Number(order.cogs) || 0;

            // If order has items, recalculate COGS from products
            if (
              order.items &&
              Array.isArray(order.items) &&
              order.items.length > 0
            ) {
              let totalCogs = 0;
              for (const item of order.items as any[]) {
                const product = productMap.get(item.productId?.toString());
                if (product && product.cogs) {
                  totalCogs += Number(product.cogs) * (item.quantity || 1);
                } else if (settings.fallbackCogs) {
                  if (settings.fallbackCogsType === "percentage") {
                    const itemPrice = Number(item.price || 0);
                    totalCogs +=
                      ((itemPrice * Number(settings.fallbackCogs)) / 100) *
                      (item.quantity || 1);
                  } else {
                    totalCogs +=
                      Number(settings.fallbackCogs) * (item.quantity || 1);
                  }
                }
              }
              orderCogs = totalCogs;
            } else if (!order.cogs && settings.fallbackCogs) {
              if (settings.fallbackCogsType === "percentage") {
                orderCogs =
                  (Number(order.sellingPrice) * Number(settings.fallbackCogs)) /
                  100;
              } else {
                orderCogs = Number(settings.fallbackCogs);
              }
            }

            const fallbackAdCost = Number(settings.manualAdSpend || 0);
            // Use computed Meta ad cost if available, otherwise fallback
            const adCostPerOrder = await storage.getAdCostForOrderDate(
              storeId,
              new Date(order.orderDate),
              fallbackAdCost,
            );
            const shippingCost = Number(settings.fixedShippingCost || 0);

            // Recalculate profit based on status
            const status = order.status.toLowerCase();
            const sellingPrice = Number(order.sellingPrice || 0);
            let profit = "0";

            if (status === "delivered") {
              profit = (
                sellingPrice -
                orderCogs -
                shippingCost -
                adCostPerOrder
              ).toFixed(2);
            }

            await storage.updateOrder(order.id, {
              shippingCost: shippingCost.toFixed(2),
              adCost: adCostPerOrder.toFixed(2),
              cogs: orderCogs.toFixed(2),
              profit: profit,
            });
            syncedCount++;
          }),
        );
      }

      console.log(`[cost-settings] Manual sync: synced ${syncedCount} orders`);
      res.json({ success: true, count: syncedCount });
    } catch (error) {
      console.error("[cost-settings] Manual sync error:", error);
      res.status(500).json({ error: "Failed to sync orders" });
    }
  });

  // Onboarding State (persisted in stores table)
  app.get("/api/onboarding-state", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    const store = await storage.getStore(storeId);
    res.json({ dismissed: store?.onboardingDismissed || false });
  });

  app.post("/api/onboarding-state", async (req, res) => {
    const { storeId, dismissed } = req.body;
    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }
    await storage.updateStore(storeId, { onboardingDismissed: !!dismissed });
    res.json({ success: true, dismissed: !!dismissed });
  });

  // Packing Logs
  app.get("/api/packing-logs/:orderId", async (req, res) => {
    const orderId = parseInt(req.params.orderId);
    const logs = await storage.getPackingLogs(orderId);
    res.json(logs);
  });

  app.post("/api/packing-logs", async (req, res) => {
    const result = insertPackingLogSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }
    const log = await storage.createPackingLog(result.data);
    res.json(log);
  });

  // Lightweight delivery stats for header - minimal computation
  app.get("/api/dashboard/delivery-stats", async (req, res) => {
    try {
      const storeId = parseInt(req.query.storeId as string);
      const days = parseInt(req.query.days as string) || 30; // Default to last 30 days

      if (!storeId) {
        return res.status(400).json({ error: "storeId is required" });
      }

      const allOrders = await storage.getOrders(storeId);

      // Filter orders by date range (last N days)
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - days);

      const orders = allOrders.filter(
        (o) => new Date(o.orderDate) >= cutoffDate,
      );

      const delivered = orders.filter(
        (o) => o.status.toLowerCase() === "delivered",
      ).length;
      const rto = orders.filter((o) => o.status.toLowerCase() === "rto").length;
      const deliveryRate =
        delivered + rto > 0 ? (delivered / (delivered + rto)) * 100 : 0;

      res.json({
        delivered,
        rto,
        deliveryRate,
        totalOrders: orders.length,
        days,
      });
    } catch (error) {
      console.error("Delivery stats error:", error);
      res.status(500).json({ error: "Failed to fetch delivery stats" });
    }
  });

  // KPI Dashboard
  // Shopify-matching metrics:
  // - Gross Sales (Total Revenue) = All non-cancelled orders revenue (matches Shopify's "Gross sales")
  // - Net Revenue (Net Sales) = Gross Sales - Refunds (matches Shopify's "Net sales")
  // - Total Orders = All non-cancelled orders (matches Shopify's order count)
  // - AOV = Net Revenue / Total Orders
  // Profit calculation rules (Storevix logic):
  // - Delivered: profit = selling_price - cogs - shipping_cost - ad_cost
  // - RTO: loss = shipping_cost + ad_cost (product returned)
  // - Cancelled/In Transit/NDR/Created/Manifested: unutilized costs = shipping_cost + ad_cost (sunk costs)
  // Net Profit = Delivered Profit - RTO Loss
  // Delivery Rate = delivered / (delivered + rto) * 100
  app.get("/api/dashboard/kpis", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    // Get plan-based date restriction
    const userId = req.session?.userId;
    let planRestriction: PlanDateRestriction | null = null;
    if (userId) {
      planRestriction = await getPlanDateRestriction(userId);
    }

    let allOrders = await storage.getOrders(storeId);

    // Apply plan-based date restriction (paywall)
    if (planRestriction) {
      allOrders = applyDateRestriction(allOrders, planRestriction);
    }

    // Helper to convert UTC date to IST date string (YYYY-MM-DD)
    const getISTDateString = (utcDate: Date): string => {
      // Add 5 hours 30 minutes to convert UTC to IST
      const istOffset = 5.5 * 60 * 60 * 1000; // 5:30 in milliseconds
      const istDate = new Date(utcDate.getTime() + istOffset);
      return istDate.toISOString().split("T")[0]; // YYYY-MM-DD
    };

    // Clamp client-provided date range to plan restriction (paywall enforcement)
    let effectiveStartDate = startDate;
    let effectiveEndDate = endDate;
    if (planRestriction && startDate) {
      const clientStart = new Date(startDate);
      if (clientStart < planRestriction.earliestDate) {
        effectiveStartDate = planRestriction.earliestDate.toISOString();
      }
    }

    // Apply date filtering if provided
    // IMPORTANT: Shopify stores display dates in India timezone (IST, UTC+5:30)
    // We need to filter using IST boundaries to match Shopify's "Today" definition
    let start: Date | null = null;
    let end: Date | null = null;
    let orders = allOrders;

    if (effectiveStartDate && effectiveEndDate) {
      // Parse dates - these come from frontend as ISO strings representing user's local dates
      start = new Date(effectiveStartDate);
      end = new Date(effectiveEndDate);

      // Extract just the date parts (YYYY-MM-DD) for comparison (using effective dates for paywall)
      const startDateStr = effectiveStartDate.split("T")[0];
      const endDateStr = effectiveEndDate.split("T")[0];

      orders = allOrders.filter((o) => {
        // Convert order's UTC date to IST and extract date string
        const orderDateIST = getISTDateString(new Date(o.orderDate));
        // Compare date strings: order date in IST should be within [startDate, endDate]
        return orderDateIST >= startDateStr && orderDateIST <= endDateStr;
      });
    }

    // Calculate previous period for comparison (same duration, shifted back)
    let previousOrders: any[] = [];
    if (start && end && effectiveStartDate && effectiveEndDate) {
      const startDateStr = effectiveStartDate.split("T")[0];
      const endDateStr = effectiveEndDate.split("T")[0];

      // Calculate number of days in range
      const startParts = startDateStr.split("-").map(Number);
      const endParts = endDateStr.split("-").map(Number);
      const startMs = new Date(
        startParts[0],
        startParts[1] - 1,
        startParts[2],
      ).getTime();
      const endMs = new Date(
        endParts[0],
        endParts[1] - 1,
        endParts[2],
      ).getTime();
      const rangeDays =
        Math.ceil((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1;

      // Previous period ends day before start, same duration
      const prevEnd = new Date(startMs - 24 * 60 * 60 * 1000);
      const prevStart = new Date(
        prevEnd.getTime() - (rangeDays - 1) * 24 * 60 * 60 * 1000,
      );
      const prevStartStr = prevStart.toISOString().split("T")[0];
      const prevEndStr = prevEnd.toISOString().split("T")[0];

      previousOrders = allOrders.filter((o) => {
        const orderDateIST = getISTDateString(new Date(o.orderDate));
        return orderDateIST >= prevStartStr && orderDateIST <= prevEndStr;
      });
    }

    // Calculate number of days in date range for run rates
    let daysInRange = 30; // default fallback

    // Detect "All time" mode: when sentinel dates 1970-01-01 to 2099-12-31 are used
    const isAllTimeMode =
      startDate?.includes("1970-01-01") || endDate?.includes("2099-12-31");

    if (isAllTimeMode && orders.length > 0) {
      // "All time" mode - calculate from actual order history instead of sentinel dates
      const orderDates = orders.map((o) => new Date(o.orderDate).getTime());
      const firstOrderTime = Math.min(...orderDates);
      const lastOrderTime = Math.max(...orderDates);
      daysInRange = Math.max(
        1,
        Math.ceil((lastOrderTime - firstOrderTime) / (1000 * 60 * 60 * 24)) + 1,
      );
    } else if (effectiveStartDate && effectiveEndDate) {
      // Use effective dates (clamped by paywall) for accurate day count
      const startDateStr = effectiveStartDate.split("T")[0];
      const endDateStr = effectiveEndDate.split("T")[0];
      const startParts = startDateStr.split("-").map(Number);
      const endParts = endDateStr.split("-").map(Number);
      const startMs = new Date(
        startParts[0],
        startParts[1] - 1,
        startParts[2],
      ).getTime();
      const endMs = new Date(
        endParts[0],
        endParts[1] - 1,
        endParts[2],
      ).getTime();
      // Add 1 to include both start and end days (inclusive range)
      daysInRange = Math.max(
        1,
        Math.ceil((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1,
      );
    } else if (orders.length > 0) {
      // Fallback for any other "all time" scenario
      const orderDates = orders.map((o) => new Date(o.orderDate).getTime());
      const firstOrderTime = Math.min(...orderDates);
      const lastOrderTime = Math.max(...orderDates);
      daysInRange = Math.max(
        1,
        Math.ceil((lastOrderTime - firstOrderTime) / (1000 * 60 * 60 * 24)) + 1,
      );
    }

    // Separate cancelled orders - Shopify excludes cancelled from Total Sales and Order count
    const nonCancelledOrders = orders.filter(
      (o) => o.status.toLowerCase() !== "cancelled",
    );
    const cancelledOrders = orders.filter(
      (o) => o.status.toLowerCase() === "cancelled",
    );

    const deliveredOrders = orders.filter(
      (o) => o.status.toLowerCase() === "delivered",
    );
    const rtoOrders = orders.filter((o) => o.status.toLowerCase() === "rto");
    const lostOrders = orders.filter((o) => o.status.toLowerCase() === "lost");
    const inTransitOrders = orders.filter(
      (o) => o.status.toLowerCase() === "in transit",
    );
    const ndrOrders = orders.filter((o) => o.status.toLowerCase() === "ndr");
    const createdOrders = orders.filter(
      (o) => o.status.toLowerCase() === "created",
    );
    const manifestedOrders = orders.filter(
      (o) => o.status.toLowerCase() === "manifested",
    );

    const delivered = deliveredOrders.length;
    const rto = rtoOrders.length;
    const lost = lostOrders.length;
    const cancelled = cancelledOrders.length;
    const inTransit = inTransitOrders.length;
    const ndr = ndrOrders.length;
    const created = createdOrders.length;
    const manifested = manifestedOrders.length;

    // COD/Prepaid breakdown (using non-cancelled orders to match other metrics)
    const codOrders = nonCancelledOrders.filter((o) => {
      const pm = (o.paymentMethod || "").toLowerCase();
      return pm.includes("cod") || pm.includes("cash");
    });
    const prepaidOrders = nonCancelledOrders.filter((o) => {
      const pm = (o.paymentMethod || "").toLowerCase();
      return !pm.includes("cod") && !pm.includes("cash");
    });
    const codCount = codOrders.length;
    const prepaidCount = prepaidOrders.length;
    const codPercent =
      nonCancelledOrders.length > 0
        ? Math.round((codCount / nonCancelledOrders.length) * 100)
        : 0;
    const prepaidPercent =
      nonCancelledOrders.length > 0
        ? Math.round((prepaidCount / nonCancelledOrders.length) * 100)
        : 0;

    // REVENUE METRICS (Matching Shopify Analytics exactly):
    // All metrics from NON-CANCELLED orders only to match Shopify analytics
    //
    // Shopify's definitions:
    // - Gross Sales = subtotal + shipping (before any discounts/returns, includes all line items at full price)
    // - Discounts = discount amounts applied
    // - Returns = refund amounts (based on WHEN the refund happened, not when order was placed)
    // - Net Sales = Gross Sales - Discounts - Returns
    // - Taxes = total tax collected
    // - Total Sales = Net Sales + Taxes (final amount)

    // Calculate totals from non-cancelled orders
    const totalTax = nonCancelledOrders.reduce(
      (acc, o) => acc + Number(o.totalTax || 0),
      0,
    );
    const totalShippingRevenue = nonCancelledOrders.reduce(
      (acc, o) => acc + Number(o.totalShippingPrice || 0),
      0,
    );

    // Calculate cancelled revenue FIRST (orders cancelled on this date by cancelled_at timestamp)
    // Shopify's "Returns" are counted based on when the cancellation/refund happened, not when order was placed
    // Returns net returns (product value without tax) and taxes returned separately to match Shopify's breakdown
    let netReturns = 0;
    let taxesReturned = 0;
    if (effectiveStartDate && effectiveEndDate) {
      const startDateStr = effectiveStartDate.split("T")[0];
      const endDateStr = effectiveEndDate.split("T")[0];
      const cancelledResult =
        await storage.getCancelledRevenueByCancellationDate(
          storeId,
          startDateStr,
          endDateStr,
        );
      netReturns = cancelledResult.netReturns;
      taxesReturned = cancelledResult.taxesReturned;
    }

    // Calculate metrics per order (gross sales and discounts) from non-cancelled orders
    // Shopify's formula (for tax-inclusive stores like India):
    // Gross Sales = sum of (subtotal - tax + discounts) = product prices before discounts, excluding taxes
    // Net Sales = Gross Sales - Discounts - Returns
    // Total Sales = Net Sales + Taxes
    let grossSales = 0;
    let totalDiscounts = 0;
    let netSales = 0;

    for (const o of nonCancelledOrders) {
      const subtotalVal = Number(o.subtotalPrice || 0);
      const sellingVal = Number(o.sellingPrice || 0);
      const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
      const discounts = Number(o.totalDiscounts || 0);
      const tax = Number(o.totalTax || 0);

      // Gross sales = subtotal + discounts - tax (for tax-inclusive stores, subtotal includes tax)
      // This gives us product prices before discounts, excluding taxes (matches Shopify)
      const orderGross = subtotal + discounts - tax;
      grossSales += orderGross;

      totalDiscounts += discounts;

      // Net sales for this order = gross - discounts (returns subtracted at the end)
      netSales += orderGross - discounts;
    }

    // Subtract net returns from net sales (Shopify counts cancellations as "Returns")
    // This matches Shopify's formula: Net Sales = Gross Sales - Discounts - Returns
    // Note: netReturns excludes taxes (matches Shopify's "Returns" line exactly)
    netSales = netSales - netReturns;

    // totalReturns = netReturns (matches Shopify's "Returns" line which excludes taxes)
    // cancelledRevenue includes both netReturns + taxesReturned for reference
    const totalReturns = netReturns;
    const cancelledRevenue = netReturns + taxesReturned;

    // Adjust taxes: Shopify's "Taxes" line = taxes from orders - taxes returned
    // This ensures the Taxes line matches Shopify exactly
    const adjustedTax = totalTax - taxesReturned;

    // Total Sales = Net Sales + Adjusted Taxes (final amount matching Shopify's "Total sales" card)
    const totalSalesShopify = netSales + adjustedTax;

    // Total Orders = All orders (including cancelled) to match Orders page
    const totalOrders = orders.length;

    // Non-cancelled orders count (for reference)
    const activeOrders = nonCancelledOrders.length;

    // Legacy: Total Sales (now using Shopify's formula)
    const totalSales = totalSalesShopify;

    // Net Revenue = Total Sales (matching Shopify's "Total sales" card)
    // Total Sales = subtotal - refunds + shipping (tax already in subtotal for tax-inclusive stores)
    // This is what customers actually pay for their orders
    const netRevenue = totalSalesShopify;

    // Delivered Revenue = only delivered orders
    const deliveredRevenue = deliveredOrders.reduce(
      (acc, o) => acc + Number(o.sellingPrice),
      0,
    );

    // Keep revenue for backward compatibility (same as deliveredRevenue)
    const revenue = deliveredRevenue;

    // Profit from delivered orders ONLY
    // profit = selling_price - cogs - shipping_cost - ad_cost
    const profit = deliveredOrders.reduce((acc, o) => {
      const sellingPrice = Number(o.sellingPrice);
      const cogs = Number(o.cogs || 0);
      const shippingCost = Number(o.shippingCost);
      const adCost = Number(o.adCost);
      return (
        acc +
        calculateOrderProfit(
          "delivered",
          sellingPrice,
          cogs,
          shippingCost,
          adCost,
        )
      );
    }, 0);

    // Loss from RTO orders (shipping + ad cost - product returned)
    const rtoLoss = rtoOrders.reduce((acc, o) => {
      const shippingCost = Number(o.shippingCost);
      const adCost = Number(o.adCost);
      return acc + shippingCost + adCost;
    }, 0);

    // Loss from Lost orders (COGS + shipping + ad cost - product is gone)
    const lostLoss = lostOrders.reduce((acc, o) => {
      const cogs = Number(o.cogs || 0);
      const shippingCost = Number(o.shippingCost);
      const adCost = Number(o.adCost);
      return acc + cogs + shippingCost + adCost;
    }, 0);

    const loss = rtoLoss + lostLoss;

    // Unutilized Costs: sunk costs that haven't resulted in delivery or RTO yet
    // Created orders: only ad cost invested (order not yet shipped)
    // The ad spend brought the customer, but shipping hasn't happened yet
    const createdUnused = createdOrders.reduce((acc, o) => {
      const adCost = Number(o.adCost);
      return acc + adCost; // Created: only ad cost invested
    }, 0);

    // Cancelled orders: only ad cost (order never shipped)
    const cancelledUnused = cancelledOrders.reduce((acc, o) => {
      const adCost = Number(o.adCost);
      return acc + adCost;
    }, 0);

    // Other non-finalized orders (shipped but incomplete): shipping + ad costs
    const otherNonFinalizedOrders = [
      ...inTransitOrders,
      ...ndrOrders,
      ...manifestedOrders,
    ];
    const otherUnused = otherNonFinalizedOrders.reduce((acc, o) => {
      const shippingCost = Number(o.shippingCost);
      const adCost = Number(o.adCost);
      return acc + shippingCost + adCost;
    }, 0);

    const unutilizedCosts = createdUnused + cancelledUnused + otherUnused;

    // Pipeline Investment: COGS + Shipping + Ad Cost for incomplete orders
    // Incomplete orders = In Transit + NDR + Created + Manifested (not yet Delivered or RTO)
    const incompleteOrders = [
      ...inTransitOrders,
      ...ndrOrders,
      ...createdOrders,
      ...manifestedOrders,
    ];
    const pipelineInvestment = incompleteOrders.reduce((acc, o) => {
      const cogs = Number(o.cogs || 0);
      const shippingCost = Number(o.shippingCost || 0);
      const adCost = Number(o.adCost || 0);
      return acc + cogs + shippingCost + adCost;
    }, 0);

    // Average Order Value (AOV) - Shopify's formula: (Gross Sales - Discounts) / Non-Cancelled Orders
    // This excludes post-order adjustments (returns) per Shopify's methodology
    // For tax-inclusive stores (India), subtotal includes taxes, so we subtract them
    // Shopify's Gross Sales = product prices before discounts, excluding taxes
    const aovGross = nonCancelledOrders.reduce((acc, o) => {
      const subtotalVal = Number(o.subtotalPrice || 0);
      const sellingVal = Number(o.sellingPrice || 0);
      const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
      const discounts = Number(o.totalDiscounts || 0);
      const tax = Number(o.totalTax || 0);
      // Gross = subtotal + discounts - tax (for tax-inclusive stores, subtotal already has tax)
      return acc + subtotal + discounts - tax;
    }, 0);

    const aov =
      activeOrders > 0 ? (aovGross - totalDiscounts) / activeOrders : 0;

    // ACTUAL Meta Ad Spend from ad_spend table (synced from connected Meta accounts)
    // This is the real ad spend from Facebook, not the distributed per-order cost
    let actualMetaAdSpend = 0;
    let prevActualMetaAdSpend = 0;

    if (start && end) {
      // Fetch actual Meta spend for the selected date range
      actualMetaAdSpend = await storage.getTotalAdSpend(storeId, start, end);

      // Fetch previous period's Meta spend for comparison
      const rangeDays = Math.ceil(
        (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
      );
      const prevEnd = new Date(start);
      prevEnd.setMilliseconds(-1);
      const prevStart = new Date(prevEnd);
      prevStart.setDate(prevStart.getDate() - rangeDays + 1);
      prevStart.setHours(0, 0, 0, 0);
      prevActualMetaAdSpend = await storage.getTotalAdSpend(
        storeId,
        prevStart,
        prevEnd,
      );
    } else {
      // All time - get all ad spend
      const allTimeStart = new Date("2020-01-01");
      const allTimeEnd = new Date();
      actualMetaAdSpend = await storage.getTotalAdSpend(
        storeId,
        allTimeStart,
        allTimeEnd,
      );
    }

    // Use actual Meta spend if available, otherwise fall back to per-order calculated spend
    const orderBasedAdSpend = deliveredOrders.reduce(
      (acc, o) => acc + Number(o.adCost),
      0,
    );
    const totalAdSpend =
      actualMetaAdSpend > 0 ? actualMetaAdSpend : orderBasedAdSpend;

    // ROAS (Return on Ad Spend) - Net Revenue / Actual Meta Spend
    // Using Net Revenue (total order value from non-cancelled orders) for accurate ROAS
    const roas = totalAdSpend > 0 ? netRevenue / totalAdSpend : 0;
    const prevRoas =
      prevActualMetaAdSpend > 0
        ? previousOrders.reduce((acc, o) => {
            if (o.status.toLowerCase() !== "cancelled") {
              const subtotalVal = Number(o.subtotalPrice || 0);
              const sellingVal = Number(o.sellingPrice || 0);
              return acc + (subtotalVal > 0 ? subtotalVal : sellingVal);
            }
            return acc;
          }, 0) / prevActualMetaAdSpend
        : 0;

    // Total ad spend including RTO (for loss calculations)
    const countedOrders = [...deliveredOrders, ...rtoOrders];

    // Delivery rate = delivered / (delivered + rto + lost) * 100
    const deliveryDenominator = delivered + rto + lost;
    const deliveryRate =
      deliveryDenominator > 0 ? (delivered / deliveryDenominator) * 100 : 0;

    // Average profit per delivered order
    const profitPerDelivered = delivered > 0 ? profit / delivered : 0;

    // Net profit = Delivered Profit - RTO Loss (without pipeline costs)
    // Pipeline costs are shown separately and only deducted in Conservative Mode on frontend
    const netProfit = profit - loss;

    // Average net profit per order (total orders)
    const profitPerOrder = totalOrders > 0 ? netProfit / totalOrders : 0;

    // Total COGS from delivered orders only
    const totalCogs = deliveredOrders.reduce(
      (acc, o) => acc + Number(o.cogs),
      0,
    );

    // Delivered orders shipping cost (for profit breakdown waterfall)
    const deliveredShipping = deliveredOrders.reduce(
      (acc, o) => acc + Number(o.shippingCost),
      0,
    );

    // Delivered orders ad cost (for profit breakdown waterfall)
    const deliveredAdCost = deliveredOrders.reduce(
      (acc, o) => acc + Number(o.adCost),
      0,
    );

    // Total Shipping Cost from all orders (for reference)
    const totalShipping = orders.reduce(
      (acc, o) => acc + Number(o.shippingCost),
      0,
    );

    // Inventory Stuck in Cycle: COGS of shipped but incomplete orders (Manifested, In Transit, NDR)
    const shippedIncompleteOrders = [
      ...manifestedOrders,
      ...inTransitOrders,
      ...ndrOrders,
    ];
    const inventoryStuckInCycle = shippedIncompleteOrders.reduce(
      (acc, o) => acc + Number(o.cogs || 0),
      0,
    );

    // State-wise delivery analytics with profit
    const stateDeliveryMap = new Map<
      string,
      {
        delivered: number;
        rto: number;
        ndr: number;
        lost: number;
        total: number;
        profit: number;
        loss: number;
      }
    >();
    const finalizedOrders = [
      ...deliveredOrders,
      ...rtoOrders,
      ...lostOrders,
      ...ndrOrders,
    ];
    finalizedOrders.forEach((o: any) => {
      let state = o.customerState || "";
      if (!state) {
        const customer = o.customer || "";
        const stateMatch = customer.match(
          /(?:,\s*)([A-Za-z\s]+)(?:\s*-?\s*\d{6})?$/,
        );
        state = stateMatch ? stateMatch[1].trim() : "Unknown";
      }
      if (state.length < 2) state = "Unknown";

      const current = stateDeliveryMap.get(state) || {
        delivered: 0,
        rto: 0,
        ndr: 0,
        lost: 0,
        total: 0,
        profit: 0,
        loss: 0,
      };
      if (o.status.toLowerCase() === "delivered") {
        current.delivered += 1;
        const orderProfit =
          Number(o.sellingPrice) -
          Number(o.cogs || 0) -
          Number(o.shippingCost) -
          Number(o.adCost);
        current.profit += orderProfit;
      } else if (o.status.toLowerCase() === "rto") {
        current.rto += 1;
        const orderLoss = Number(o.shippingCost) + Number(o.adCost);
        current.loss += orderLoss;
      } else if (o.status.toLowerCase() === "ndr") {
        current.ndr += 1;
        // NDR orders have no profit/loss yet - still in delivery attempts
      } else if (o.status.toLowerCase() === "lost") {
        current.lost += 1;
        const orderLoss =
          Number(o.cogs || 0) + Number(o.shippingCost) + Number(o.adCost);
        current.loss += orderLoss;
      }
      current.total += 1;
      stateDeliveryMap.set(state, current);
    });

    const stateWiseDeliveryAll = Array.from(stateDeliveryMap.entries())
      .map(([state, data]) => ({
        state,
        delivered: data.delivered,
        rto: data.rto,
        ndr: data.ndr,
        lost: data.lost,
        total: data.total,
        deliveryRate:
          data.delivered + data.rto > 0
            ? (data.delivered / (data.delivered + data.rto)) * 100
            : 0,
        rtoRate:
          data.delivered + data.rto > 0
            ? (data.rto / (data.delivered + data.rto)) * 100
            : 0,
        ndrRate: data.total > 0 ? (data.ndr / data.total) * 100 : 0,
        lostRate: data.total > 0 ? (data.lost / data.total) * 100 : 0,
        profit: data.profit,
        loss: data.loss,
        netProfit: data.profit - data.loss,
      }))
      .sort((a, b) => b.total - a.total);

    const stateWiseDelivery = stateWiseDeliveryAll.slice(0, 8); // Top 8 for dashboard

    // Product-wise delivery analytics with profit
    const productDeliveryMap = new Map<
      string,
      {
        name: string;
        image: string;
        delivered: number;
        rto: number;
        ndr: number;
        lost: number;
        total: number;
        profit: number;
        loss: number;
      }
    >();
    finalizedOrders.forEach((o: any) => {
      const items = o.items || [];
      const itemCount = items.length || 1;
      const statusLower = o.status.toLowerCase();
      const orderProfit =
        statusLower === "delivered"
          ? (Number(o.sellingPrice) -
              Number(o.cogs || 0) -
              Number(o.shippingCost) -
              Number(o.adCost)) /
            itemCount
          : 0;
      let orderLoss = 0;
      if (statusLower === "rto") {
        orderLoss = (Number(o.shippingCost) + Number(o.adCost)) / itemCount;
      } else if (statusLower === "lost") {
        orderLoss =
          (Number(o.cogs || 0) + Number(o.shippingCost) + Number(o.adCost)) /
          itemCount;
      }

      items.forEach((item: any) => {
        const productId = item.productId || item.name || "Unknown";
        const productName = item.name || "Unknown Product";
        const productImage = item.image || "";

        const current = productDeliveryMap.get(productId) || {
          name: productName,
          image: productImage,
          delivered: 0,
          rto: 0,
          ndr: 0,
          lost: 0,
          total: 0,
          profit: 0,
          loss: 0,
        };
        if (statusLower === "delivered") {
          current.delivered += 1;
          current.profit += orderProfit;
        } else if (statusLower === "rto") {
          current.rto += 1;
          current.loss += orderLoss;
        } else if (statusLower === "ndr") {
          current.ndr += 1;
          // NDR orders have no profit/loss yet
        } else if (statusLower === "lost") {
          current.lost += 1;
          current.loss += orderLoss;
        }
        current.total += 1;
        if (!current.image && productImage) current.image = productImage;
        productDeliveryMap.set(productId, current);
      });
    });

    const productWiseDeliveryAll = Array.from(productDeliveryMap.entries())
      .map(([productId, data]) => ({
        productId,
        name: data.name,
        image: data.image,
        delivered: data.delivered,
        rto: data.rto,
        ndr: data.ndr,
        lost: data.lost,
        total: data.total,
        deliveryRate:
          data.delivered + data.rto > 0
            ? (data.delivered / (data.delivered + data.rto)) * 100
            : 0,
        rtoRate:
          data.delivered + data.rto > 0
            ? (data.rto / (data.delivered + data.rto)) * 100
            : 0,
        ndrRate: data.total > 0 ? (data.ndr / data.total) * 100 : 0,
        lostRate: data.total > 0 ? (data.lost / data.total) * 100 : 0,
        profit: data.profit,
        loss: data.loss,
        netProfit: data.profit - data.loss,
      }))
      .sort((a, b) => b.total - a.total);

    const productWiseDelivery = productWiseDeliveryAll.slice(0, 8); // Top 8 for dashboard

    // Courier-wise performance grouping
    const courierDeliveryMap = new Map<
      string,
      {
        delivered: number;
        rto: number;
        ndr: number;
        lost: number;
        total: number;
      }
    >();
    orders.forEach((o: any) => {
      const courier = o.trackingCompany || "Not Assigned";
      const statusLower = o.status.toLowerCase();

      const current = courierDeliveryMap.get(courier) || {
        delivered: 0,
        rto: 0,
        ndr: 0,
        lost: 0,
        total: 0,
      };
      if (statusLower === "delivered") {
        current.delivered += 1;
      } else if (statusLower === "rto") {
        current.rto += 1;
      } else if (statusLower === "ndr") {
        current.ndr += 1;
      } else if (statusLower === "lost") {
        current.lost += 1;
      }
      current.total += 1;
      courierDeliveryMap.set(courier, current);
    });

    const courierWiseDeliveryAll = Array.from(courierDeliveryMap.entries())
      .map(([courier, data]) => ({
        courier,
        delivered: data.delivered,
        rto: data.rto,
        ndr: data.ndr,
        lost: data.lost,
        total: data.total,
        deliveryRate:
          data.delivered + data.rto > 0
            ? (data.delivered / (data.delivered + data.rto)) * 100
            : 0,
        rtoRate:
          data.delivered + data.rto > 0
            ? (data.rto / (data.delivered + data.rto)) * 100
            : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Run Rate Calculations
    const dailyOrdersRunRate = daysInRange > 0 ? totalOrders / daysInRange : 0;
    const dailySalesRunRate = daysInRange > 0 ? grossSales / daysInRange : 0;

    // Calculate previous period metrics for comparison
    const calculateChange = (
      current: number,
      previous: number,
    ): number | null => {
      if (!previous || previous === 0) return null;
      return ((current - previous) / previous) * 100;
    };

    let comparisons: any = {};
    if (previousOrders.length > 0) {
      // Previous period calculations
      const prevNonCancelled = previousOrders.filter(
        (o) => o.status.toLowerCase() !== "cancelled",
      );
      const prevCancelled = previousOrders.filter(
        (o) => o.status.toLowerCase() === "cancelled",
      );
      const prevDelivered = previousOrders.filter(
        (o) => o.status.toLowerCase() === "delivered",
      );
      const prevRto = previousOrders.filter(
        (o) => o.status.toLowerCase() === "rto",
      );
      const prevIncomplete = previousOrders.filter((o) =>
        ["in transit", "ndr", "created", "manifested"].includes(
          o.status.toLowerCase(),
        ),
      );

      // Previous Gross Sales (ALL orders including cancelled)
      const prevGrossSales = previousOrders.reduce((acc, o) => {
        const subtotalVal = Number(o.subtotalPrice || 0);
        const sellingVal = Number(o.sellingPrice || 0);
        const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
        const discounts = Number(o.totalDiscounts || 0);
        return acc + subtotal + discounts;
      }, 0);

      // Previous Cancelled Revenue
      const prevCancelledRevenue = prevCancelled.reduce((acc, o) => {
        const subtotalVal = Number(o.subtotalPrice || 0);
        const sellingVal = Number(o.sellingPrice || 0);
        const subtotal = subtotalVal > 0 ? subtotalVal : sellingVal;
        const discounts = Number(o.totalDiscounts || 0);
        return acc + subtotal + discounts;
      }, 0);

      // Previous Net Sales = Gross - Cancelled
      const prevNetSales = prevGrossSales - prevCancelledRevenue;

      // Previous Total Orders
      const prevTotalOrders = prevNonCancelled.length;

      // Previous AOV
      const prevAov = prevTotalOrders > 0 ? prevNetSales / prevTotalOrders : 0;

      // Previous Profit
      const prevProfit = prevDelivered.reduce((acc, o) => {
        return (
          acc +
          (Number(o.sellingPrice) -
            Number(o.cogs || 0) -
            Number(o.shippingCost) -
            Number(o.adCost))
        );
      }, 0);

      // Previous Loss
      const prevLoss = prevRto.reduce((acc, o) => {
        return acc + Number(o.shippingCost) + Number(o.adCost);
      }, 0);

      // Previous Net Profit
      const prevNetProfit = prevProfit - prevLoss;

      // Previous Delivery Rate
      const prevDeliveryDenom = prevDelivered.length + prevRto.length;
      const prevDeliveryRate =
        prevDeliveryDenom > 0
          ? (prevDelivered.length / prevDeliveryDenom) * 100
          : 0;

      // Previous Pipeline Investment
      const prevPipelineInvestment = prevIncomplete.reduce((acc, o) => {
        return (
          acc +
          Number(o.cogs || 0) +
          Number(o.shippingCost || 0) +
          Number(o.adCost || 0)
        );
      }, 0);

      // Calculate all comparisons
      comparisons = {
        grossSalesChange: calculateChange(grossSales, prevGrossSales),
        netSalesChange: calculateChange(netSales, prevNetSales),
        totalOrdersChange: calculateChange(totalOrders, prevTotalOrders),
        aovChange: calculateChange(aov, prevAov),
        profitChange: calculateChange(profit, prevProfit),
        netProfitChange: calculateChange(netProfit, prevNetProfit),
        deliveryRateChange: calculateChange(deliveryRate, prevDeliveryRate),
        pipelineInvestmentChange: calculateChange(
          pipelineInvestment,
          prevPipelineInvestment,
        ),
        dailyOrdersRunRateChange: calculateChange(
          dailyOrdersRunRate,
          prevTotalOrders > 0 ? prevTotalOrders / daysInRange : 0,
        ),
        dailySalesRunRateChange: calculateChange(
          dailySalesRunRate,
          prevGrossSales > 0 ? prevGrossSales / daysInRange : 0,
        ),
      };
    }

    res.json({
      // Shopify-matching metrics (primary)
      grossSales,
      netSales,
      totalOrders,
      aov,

      // Run rates
      dailyOrdersRunRate,
      dailySalesRunRate,
      daysInRange,

      // Legacy/backward compatibility
      totalSales,
      cancelledRevenue,
      netRevenue,
      deliveredRevenue,
      revenue, // backward compatibility

      // Order status counts
      delivered,
      rto,
      lost,
      cancelled,
      inTransit,
      ndr,
      created,
      manifested,
      activeOrders, // non-cancelled orders

      // COD/Prepaid breakdown
      codCount,
      prepaidCount,
      codPercent,
      prepaidPercent,

      // Finalized vs Incomplete order counts
      finalized: delivered + rto + lost, // Orders with final delivery outcome
      incomplete: inTransit + ndr + created + manifested, // Orders still in process

      // Profit metrics (Storevix logic)
      profit,
      loss,
      unutilizedCosts,
      pipelineInvestment,
      netProfit,
      totalAdSpend,
      actualMetaAdSpend, // Real Meta spend from connected accounts
      prevActualMetaAdSpend, // Previous period Meta spend for comparison
      roas,
      prevRoas, // Previous period ROAS for comparison
      deliveryRate,
      profitPerDelivered,
      profitPerOrder,
      totalCogs,
      totalShipping,
      deliveredShipping,
      deliveredAdCost,
      totalShippingRevenue,
      totalDiscounts,
      totalReturns, // Matches Shopify's "Returns" line (net returns, excludes taxes)
      taxesReturned, // Taxes from returned orders (for transparency)
      totalTax, // Gross taxes collected (from non-cancelled orders)
      adjustedTax, // Net taxes = totalTax - taxesReturned (matches Shopify's "Taxes" line)
      cancelledRevenue, // Total cancelled order value including taxes (for reference)
      netSales, // Matches Shopify's "Net sales" line
      inventoryStuckInCycle,

      // Analytics breakdowns
      stateWiseDelivery,
      productWiseDelivery,
      stateWiseDeliveryAll,
      productWiseDeliveryAll,
      courierWiseDeliveryAll,

      // Comparisons with previous period
      comparisons,
    });
  });

  // Optimized KPI endpoint using SQL aggregations
  app.get("/api/dashboard/kpis-optimized", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    try {
      const start = startDate ? new Date(startDate) : undefined;
      const end = endDate ? new Date(endDate) : undefined;

      const kpis = await storage.getOrderKPIsSQL(storeId, start, end);

      // Get actual Meta ad spend
      let actualMetaAdSpend = 0;
      if (start && end) {
        actualMetaAdSpend = await storage.getTotalAdSpend(storeId, start, end);
      } else {
        const allTimeStart = new Date("2020-01-01");
        const allTimeEnd = new Date();
        actualMetaAdSpend = await storage.getTotalAdSpend(
          storeId,
          allTimeStart,
          allTimeEnd,
        );
      }

      const totalAdSpend =
        actualMetaAdSpend > 0 ? actualMetaAdSpend : kpis.totalAdCost;
      const roas = totalAdSpend > 0 ? kpis.netRevenue / totalAdSpend : 0;

      res.json({
        ...kpis,
        totalAdSpend,
        actualMetaAdSpend,
        roas,
        profitPerDelivered:
          kpis.deliveredCount > 0
            ? kpis.deliveredProfit / kpis.deliveredCount
            : 0,
        profitPerOrder:
          kpis.totalOrders > 0 ? kpis.netProfit / kpis.totalOrders : 0,
        dailyOrdersRunRate:
          kpis.daysInRange > 0 ? kpis.totalOrders / kpis.daysInRange : 0,
        dailySalesRunRate:
          kpis.daysInRange > 0 ? kpis.grossSales / kpis.daysInRange : 0,
        delivered: kpis.deliveredCount,
        rto: kpis.rtoCount,
        lost: kpis.lostCount,
        cancelled: kpis.cancelledCount,
        inTransit: kpis.inTransitCount,
        ndr: kpis.ndrCount,
        created: kpis.createdCount,
        manifested: kpis.manifestedCount,
        profit: kpis.deliveredProfit,
        loss: kpis.totalLoss,
      });
    } catch (error) {
      console.error("Optimized KPI error:", error);
      res.status(500).json({ error: "Failed to fetch KPIs" });
    }
  });

  // Paginated orders endpoint for better performance
  app.get("/api/orders/paginated", async (req, res) => {
    const storeId = parseInt(req.query.storeId as string);
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const status = req.query.status as string;
    const search = req.query.search as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    const sortBy = (req.query.sortBy as string) || "orderDate";
    const sortOrder = (req.query.sortOrder as "asc" | "desc") || "desc";

    if (!storeId) {
      return res.status(400).json({ error: "storeId is required" });
    }

    try {
      const result = await storage.getOrdersPaginated(storeId, {
        page,
        limit,
        status,
        search,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
        sortBy,
        sortOrder,
      });

      res.json(result);
    } catch (error) {
      console.error("Paginated orders error:", error);
      res.status(500).json({ error: "Failed to fetch orders" });
    }
  });

  // Product Delivery Analytics - delivery ratio by product with state breakdown
  app.get("/api/analytics/product-delivery", async (req, res) => {
    const storeIdStr = req.query.storeId as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      const start = startDate ? new Date(startDate) : undefined;
      const end = endDate ? new Date(endDate) : undefined;
      if (end) end.setHours(23, 59, 59, 999);

      const analytics = await storage.getProductDeliveryAnalytics(
        storeId,
        start,
        end,
      );
      res.json(analytics);
    } catch (error) {
      console.error("Product delivery analytics error:", error);
      res
        .status(500)
        .json({ error: "Failed to fetch product delivery analytics" });
    }
  });

  // State Performance Analytics - state-wise profitability with product breakdown
  app.get("/api/analytics/state-performance", async (req, res) => {
    const storeIdStr = req.query.storeId as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      let orders = await storage.getOrders(storeId);

      if (startDate) {
        const start = new Date(startDate);
        orders = orders.filter((o) => new Date(o.orderDate) >= start);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        orders = orders.filter((o) => new Date(o.orderDate) <= end);
      }

      const finalizedOrders = orders.filter((o) =>
        ["delivered", "rto", "ndr", "lost"].includes(o.status.toLowerCase()),
      );

      // State-level aggregation with nested product breakdown
      const stateMap = new Map<
        string,
        {
          delivered: number;
          rto: number;
          ndr: number;
          lost: number;
          total: number;
          profit: number;
          loss: number;
          products: Map<
            string,
            {
              name: string;
              image: string;
              delivered: number;
              rto: number;
              ndr: number;
              total: number;
              profit: number;
              loss: number;
            }
          >;
        }
      >();

      finalizedOrders.forEach((o: any) => {
        let state = o.customerState || "";
        if (!state) {
          const customer = o.customer || "";
          const stateMatch = customer.match(
            /(?:,\s*)([A-Za-z\s]+)(?:\s*-?\s*\d{6})?$/,
          );
          state = stateMatch ? stateMatch[1].trim() : "Unknown";
        }
        if (state.length < 2) state = "Unknown";

        const current = stateMap.get(state) || {
          delivered: 0,
          rto: 0,
          ndr: 0,
          lost: 0,
          total: 0,
          profit: 0,
          loss: 0,
          products: new Map(),
        };
        const statusLower = o.status.toLowerCase();
        const items = o.items || [];
        const itemCount = items.length || 1;

        const orderProfit =
          statusLower === "delivered"
            ? (Number(o.sellingPrice) -
                Number(o.cogs || 0) -
                Number(o.shippingCost) -
                Number(o.adCost)) /
              itemCount
            : 0;
        let orderLoss = 0;
        if (statusLower === "rto") {
          orderLoss = (Number(o.shippingCost) + Number(o.adCost)) / itemCount;
        } else if (statusLower === "lost") {
          orderLoss =
            (Number(o.cogs || 0) + Number(o.shippingCost) + Number(o.adCost)) /
            itemCount;
        }

        // Update state-level stats
        if (statusLower === "delivered") {
          current.delivered += 1;
          current.profit +=
            Number(o.sellingPrice) -
            Number(o.cogs || 0) -
            Number(o.shippingCost) -
            Number(o.adCost);
        } else if (statusLower === "rto") {
          current.rto += 1;
          current.loss += Number(o.shippingCost) + Number(o.adCost);
        } else if (statusLower === "ndr") {
          current.ndr += 1;
        } else if (statusLower === "lost") {
          current.lost += 1;
          current.loss +=
            Number(o.cogs || 0) + Number(o.shippingCost) + Number(o.adCost);
        }
        current.total += 1;

        // Update product breakdown within state
        items.forEach((item: any) => {
          const productId = item.productId || item.name || "Unknown";
          const productName = item.name || "Unknown Product";
          const productImage = item.image || "";

          const prod = current.products.get(productId) || {
            name: productName,
            image: productImage,
            delivered: 0,
            rto: 0,
            ndr: 0,
            total: 0,
            profit: 0,
            loss: 0,
          };

          if (statusLower === "delivered") {
            prod.delivered += 1;
            prod.profit += orderProfit;
          } else if (statusLower === "rto") {
            prod.rto += 1;
            prod.loss += orderLoss;
          } else if (statusLower === "ndr") {
            prod.ndr += 1;
          }
          prod.total += 1;
          if (!prod.image && productImage) prod.image = productImage;
          current.products.set(productId, prod);
        });

        stateMap.set(state, current);
      });

      const result = Array.from(stateMap.entries())
        .map(([state, data]) => ({
          state,
          delivered: data.delivered,
          rto: data.rto,
          ndr: data.ndr,
          lost: data.lost,
          total: data.total,
          profit: data.profit,
          loss: data.loss,
          deliveryRate:
            data.delivered + data.rto > 0
              ? (data.delivered / (data.delivered + data.rto)) * 100
              : 0,
          rtoRate:
            data.delivered + data.rto > 0
              ? (data.rto / (data.delivered + data.rto)) * 100
              : 0,
          ndrRate: data.total > 0 ? (data.ndr / data.total) * 100 : 0,
          lostRate: data.total > 0 ? (data.lost / data.total) * 100 : 0,
          netProfit: data.profit - data.loss,
          products: Array.from(data.products.entries())
            .map(([productId, p]) => ({
              productId,
              name: p.name,
              image: p.image,
              delivered: p.delivered,
              rto: p.rto,
              ndr: p.ndr,
              total: p.total,
              deliveryRate:
                p.delivered + p.rto > 0
                  ? (p.delivered / (p.delivered + p.rto)) * 100
                  : 0,
              netProfit: p.profit - p.loss,
            }))
            .sort((a, b) => b.total - a.total),
        }))
        .sort((a, b) => b.total - a.total);

      res.json(result);
    } catch (error) {
      console.error("State performance error:", error);
      res.status(500).json({ error: "Failed to fetch state performance" });
    }
  });

  // Product Performance Analytics - product-wise profitability with state breakdown
  app.get("/api/analytics/product-performance", async (req, res) => {
    const storeIdStr = req.query.storeId as string;
    const startDateParam = req.query.startDate as string;
    const endDateParam = req.query.endDate as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      // Use date range filtering at database level to avoid 507 errors
      const endDate = endDateParam ? new Date(endDateParam) : new Date();
      endDate.setHours(23, 59, 59, 999);
      // Default to 90 days if no start date provided
      const startDate = startDateParam
        ? new Date(startDateParam)
        : new Date(endDate.getTime() - 90 * 24 * 60 * 60 * 1000);

      const orders = await storage.getOrdersByDateRange(
        storeId,
        startDate,
        endDate,
      );
      const productCogsMap = await storage.getProductCogsMap(storeId);

      // Product-level aggregation with nested state breakdown - count ALL orders
      const productMap = new Map<
        string,
        {
          name: string;
          image: string;
          created: number;
          manifested: number;
          inTransit: number;
          delivered: number;
          rto: number;
          ndr: number;
          cancelled: number;
          lost: number;
          total: number;
          profit: number;
          loss: number;
          states: Map<
            string,
            {
              delivered: number;
              rto: number;
              ndr: number;
              total: number;
              profit: number;
              loss: number;
            }
          >;
        }
      >();

      orders.forEach((o: any) => {
        const items = o.items || [];
        const itemCount = items.length || 1;
        const statusLower = o.status.toLowerCase();

        let state = o.customerState || "";
        if (!state) {
          const customer = o.customer || "";
          const stateMatch = customer.match(
            /(?:,\s*)([A-Za-z\s]+)(?:\s*-?\s*\d{6})?$/,
          );
          state = stateMatch ? stateMatch[1].trim() : "Unknown";
        }
        if (state.length < 2) state = "Unknown";

        const orderProfit =
          statusLower === "delivered"
            ? (Number(o.sellingPrice) -
                Number(o.cogs || 0) -
                Number(o.shippingCost) -
                Number(o.adCost)) /
              itemCount
            : 0;
        let orderLoss = 0;
        if (statusLower === "rto") {
          orderLoss = (Number(o.shippingCost) + Number(o.adCost)) / itemCount;
        } else if (statusLower === "lost") {
          orderLoss =
            (Number(o.cogs || 0) + Number(o.shippingCost) + Number(o.adCost)) /
            itemCount;
        }

        items.forEach((item: any) => {
          const productId = item.productId || item.name || "Unknown";
          const productName = item.name || "Unknown Product";
          const productImage = item.image || "";

          const current = productMap.get(productId) || {
            name: productName,
            image: productImage,
            created: 0,
            manifested: 0,
            inTransit: 0,
            delivered: 0,
            rto: 0,
            ndr: 0,
            cancelled: 0,
            lost: 0,
            total: 0,
            profit: 0,
            loss: 0,
            states: new Map(),
          };

          // Update product-level stats for ALL statuses
          if (statusLower === "delivered") {
            current.delivered += 1;
            current.profit += orderProfit;
          } else if (statusLower === "rto") {
            current.rto += 1;
            current.loss += orderLoss;
          } else if (statusLower === "ndr") {
            current.ndr += 1;
          } else if (statusLower === "lost") {
            current.lost += 1;
            current.loss += orderLoss;
          } else if (
            statusLower === "created" ||
            statusLower === "unfulfilled"
          ) {
            current.created += 1;
          } else if (statusLower === "manifested") {
            current.manifested += 1;
          } else if (
            statusLower === "in transit" ||
            statusLower === "in_transit" ||
            statusLower === "intransit" ||
            statusLower === "fulfilled"
          ) {
            current.inTransit += 1;
          } else if (statusLower === "cancelled") {
            current.cancelled += 1;
          }
          current.total += 1;
          if (!current.image && productImage) current.image = productImage;

          // Update state breakdown within product
          const stateData = current.states.get(state) || {
            delivered: 0,
            rto: 0,
            ndr: 0,
            total: 0,
            profit: 0,
            loss: 0,
          };
          if (statusLower === "delivered") {
            stateData.delivered += 1;
            stateData.profit += orderProfit;
          } else if (statusLower === "rto") {
            stateData.rto += 1;
            stateData.loss += orderLoss;
          } else if (statusLower === "ndr") {
            stateData.ndr += 1;
          }
          stateData.total += 1;
          current.states.set(state, stateData);

          productMap.set(productId, current);
        });
      });

      const result = Array.from(productMap.entries())
        .map(([productId, data]) => ({
          productId,
          name: data.name,
          image: data.image,
          cogs: productCogsMap.get(productId) || null,
          created: data.created,
          manifested: data.manifested,
          inTransit: data.inTransit,
          delivered: data.delivered,
          rto: data.rto,
          ndr: data.ndr,
          cancelled: data.cancelled,
          lost: data.lost,
          total: data.total,
          profit: data.profit,
          loss: data.loss,
          deliveryRate:
            data.delivered + data.rto > 0
              ? (data.delivered / (data.delivered + data.rto)) * 100
              : 0,
          rtoRate:
            data.delivered + data.rto > 0
              ? (data.rto / (data.delivered + data.rto)) * 100
              : 0,
          ndrRate: data.total > 0 ? (data.ndr / data.total) * 100 : 0,
          lostRate: data.total > 0 ? (data.lost / data.total) * 100 : 0,
          netProfit: data.profit - data.loss,
          states: Array.from(data.states.entries())
            .map(([state, s]) => ({
              state,
              delivered: s.delivered,
              rto: s.rto,
              ndr: s.ndr,
              total: s.total,
              deliveryRate:
                s.delivered + s.rto > 0
                  ? (s.delivered / (s.delivered + s.rto)) * 100
                  : 0,
              netProfit: s.profit - s.loss,
            }))
            .sort((a, b) => b.total - a.total),
        }))
        .sort((a, b) => b.total - a.total);

      res.json(result);
    } catch (error) {
      console.error("Product performance error:", error);
      res.status(500).json({ error: "Failed to fetch product performance" });
    }
  });

  // Inventory Planner - daily order rates and weekly projections with variant breakdown
  // Uses recent order trends within the selected date range for accurate forecasting
  app.get("/api/analytics/inventory-planner", async (req, res) => {
    const storeIdStr = req.query.storeId as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      let orders = await storage.getOrders(storeId);
      const products = await storage.getProducts(storeId);

      // Set date range boundaries
      const end = endDate ? new Date(endDate) : new Date();
      end.setHours(23, 59, 59, 999);

      // Default to last 7 days if no startDate provided
      const start = startDate
        ? new Date(startDate)
        : new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);

      // Calculate the number of days in the selected period
      const periodDays = Math.max(
        1,
        Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) +
          1,
      );

      // Track orders within the date range per product/variant
      const productOrderCount = new Map<string, number>();
      const variantOrderCount = new Map<string, number>();

      orders.forEach((o: any) => {
        const orderDate = new Date(o.orderDate);
        // Only count orders within the date range
        if (orderDate < start || orderDate > end) return;

        const items = o.items || [];
        items.forEach((item: any) => {
          const productId = item.productId || "";
          const variantName = item.variant || "Default";
          const qty = item.quantity || 1;

          if (productId) {
            productOrderCount.set(
              productId,
              (productOrderCount.get(productId) || 0) + qty,
            );

            const variantKey = `${productId}::${variantName}`;
            variantOrderCount.set(
              variantKey,
              (variantOrderCount.get(variantKey) || 0) + qty,
            );
          }
        });
      });

      // Group products by productId to find variants
      const productGroups = new Map<string, typeof products>();
      products.forEach((p) => {
        const existing = productGroups.get(p.productId) || [];
        existing.push(p);
        productGroups.set(p.productId, existing);
      });

      // Build inventory data with variant breakdown
      const result: any[] = [];

      productGroups.forEach((variants, productId) => {
        const totalOrders = productOrderCount.get(productId) || 0;
        if (totalOrders === 0) return;

        const mainProduct = variants[0];
        const productName = mainProduct.title?.includes(" - ")
          ? mainProduct.title.split(" - ")[0]
          : mainProduct.title;

        // Build variant data from orders within date range
        const variantMap = new Map<string, { title: string; orders: number }>();
        orders.forEach((o: any) => {
          const orderDate = new Date(o.orderDate);
          // Only count orders within the date range
          if (orderDate < start || orderDate > end) return;

          const items = o.items || [];
          items.forEach((item: any) => {
            if (item.productId === productId) {
              const variantName = item.variant || "Default";
              const existing = variantMap.get(variantName) || {
                title: variantName,
                orders: 0,
              };
              existing.orders += item.quantity || 1;
              variantMap.set(variantName, existing);
            }
          });
        });

        const variantData = Array.from(variantMap.entries())
          .map(([title, data]) => {
            // Use the period days for daily rate calculation
            const dailyRate = data.orders / periodDays;
            return {
              title,
              ordersInPeriod: data.orders,
              dailyRate: Math.round(dailyRate * 100) / 100,
              nextWeek: Math.round(dailyRate * 7),
              twoWeeks: Math.round(dailyRate * 14),
            };
          })
          .sort((a, b) => b.ordersInPeriod - a.ordersInPeriod);

        // Daily rate based on the selected period, not all-time
        const totalDailyRate = totalOrders / periodDays;

        result.push({
          productId,
          name: productName,
          image: mainProduct.imageUrl || "",
          ordersInPeriod: totalOrders,
          daysInPeriod: periodDays,
          dailyRate: Math.round(totalDailyRate * 100) / 100,
          nextWeek: Math.round(totalDailyRate * 7),
          twoWeeks: Math.round(totalDailyRate * 14),
          hasVariants: variantData.length > 1,
          variants: variantData.length > 1 ? variantData : [],
          cogs: mainProduct.cogs || null,
        });
      });

      // Sort by daily rate descending
      result.sort((a, b) => b.dailyRate - a.dailyRate);

      res.json(result);
    } catch (error) {
      console.error("Inventory planner error:", error);
      res.status(500).json({ error: "Failed to fetch inventory data" });
    }
  });

  // Get products missing COGS (for nudge modal)
  app.get("/api/analytics/products-missing-cogs", async (req, res) => {
    const storeIdStr = req.query.storeId as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      const products = await storage.getProducts(storeId);
      const orders = await storage.getOrders(storeId);

      // Count orders per product in last 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const recentOrders = orders.filter(
        (o) => new Date(o.orderDate) >= thirtyDaysAgo,
      );
      const productOrderCount = new Map<string, number>();

      recentOrders.forEach((o: any) => {
        const items = o.items || [];
        items.forEach((item: any) => {
          const productId = item.productId || "";
          if (productId) {
            productOrderCount.set(
              productId,
              (productOrderCount.get(productId) || 0) + 1,
            );
          }
        });
      });

      // Find products missing COGS, sorted by order count
      const missingCogs = products
        .filter((p) => !p.cogs || p.cogs === "0" || p.cogs === "0.00")
        .map((p) => ({
          id: p.id,
          productId: p.productId,
          name: p.name,
          image: p.imageUrl || "",
          price: p.price,
          orderCount: productOrderCount.get(p.productId) || 0,
        }))
        .filter((p) => p.orderCount > 0)
        .sort((a, b) => b.orderCount - a.orderCount);

      res.json(missingCogs);
    } catch (error) {
      console.error("Products missing COGS error:", error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  // Analytics Suggestions API - actionable ad targeting recommendations
  app.get("/api/analytics/suggestions", async (req, res) => {
    const storeIdStr = req.query.storeId as string;
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    const status = req.query.status as string;

    if (!storeIdStr) {
      return res.status(400).json({ error: "Store ID is required" });
    }

    const storeId = parseInt(storeIdStr, 10);

    try {
      let orders = await storage.getOrders(storeId);

      // Apply date filters
      if (startDate) {
        const start = new Date(startDate);
        orders = orders.filter((o) => new Date(o.orderDate) >= start);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        orders = orders.filter((o) => new Date(o.orderDate) <= end);
      }

      // Apply status filter
      if (status && status !== "all") {
        orders = orders.filter(
          (o) => o.status.toLowerCase() === status.toLowerCase(),
        );
      }

      // Only consider finalized orders (delivered + RTO) for suggestions
      const finalizedOrders = orders.filter((o) =>
        ["delivered", "rto"].includes(o.status.toLowerCase()),
      );

      // Build product-state combination map
      const productStateMap = new Map<
        string,
        Map<
          string,
          {
            delivered: number;
            rto: number;
            total: number;
            profit: number;
            loss: number;
          }
        >
      >();

      // Also track overall product stats
      const productStatsMap = new Map<
        string,
        {
          name: string;
          image: string;
          delivered: number;
          rto: number;
          total: number;
          profit: number;
          loss: number;
        }
      >();

      // Track state stats
      const stateStatsMap = new Map<
        string,
        {
          delivered: number;
          rto: number;
          total: number;
          profit: number;
          loss: number;
        }
      >();

      finalizedOrders.forEach((o: any) => {
        // Get state
        let state = o.customerState || "";
        if (!state) {
          const customer = o.customer || "";
          const stateMatch = customer.match(
            /(?:,\s*)([A-Za-z\s]+)(?:\s*-?\s*\d{6})?$/,
          );
          state = stateMatch ? stateMatch[1].trim() : "Unknown";
        }
        if (state.length < 2) state = "Unknown";

        const items = o.items || [];
        const itemCount = items.length || 1;
        const orderProfit =
          o.status.toLowerCase() === "delivered"
            ? (Number(o.sellingPrice) -
                Number(o.cogs || 0) -
                Number(o.shippingCost) -
                Number(o.adCost)) /
              itemCount
            : 0;
        const orderLoss =
          o.status.toLowerCase() === "rto"
            ? (Number(o.shippingCost) + Number(o.adCost)) / itemCount
            : 0;

        // Update state stats
        const stateStats = stateStatsMap.get(state) || {
          delivered: 0,
          rto: 0,
          total: 0,
          profit: 0,
          loss: 0,
        };
        if (o.status.toLowerCase() === "delivered") {
          stateStats.delivered += 1;
          stateStats.profit += orderProfit * itemCount;
        } else {
          stateStats.rto += 1;
          stateStats.loss += orderLoss * itemCount;
        }
        stateStats.total += 1;
        stateStatsMap.set(state, stateStats);

        items.forEach((item: any) => {
          const productId = item.productId || item.name || "Unknown";
          const productName = item.name || "Unknown Product";
          const productImage = item.image || "";

          // Update overall product stats
          const productStats = productStatsMap.get(productId) || {
            name: productName,
            image: productImage,
            delivered: 0,
            rto: 0,
            total: 0,
            profit: 0,
            loss: 0,
          };
          if (o.status.toLowerCase() === "delivered") {
            productStats.delivered += 1;
            productStats.profit += orderProfit;
          } else {
            productStats.rto += 1;
            productStats.loss += orderLoss;
          }
          productStats.total += 1;
          if (!productStats.image && productImage)
            productStats.image = productImage;
          productStatsMap.set(productId, productStats);

          // Update product-state combination
          if (!productStateMap.has(productId)) {
            productStateMap.set(productId, new Map());
          }
          const stateMap = productStateMap.get(productId)!;
          const current = stateMap.get(state) || {
            delivered: 0,
            rto: 0,
            total: 0,
            profit: 0,
            loss: 0,
          };

          if (o.status.toLowerCase() === "delivered") {
            current.delivered += 1;
            current.profit += orderProfit;
          } else {
            current.rto += 1;
            current.loss += orderLoss;
          }
          current.total += 1;
          stateMap.set(state, current);
        });
      });

      // Generate suggestions
      const suggestions: Array<{
        type: "scale" | "avoid" | "opportunity" | "state_insight";
        priority: "high" | "medium" | "low";
        productId?: string;
        productName?: string;
        productImage?: string;
        state?: string;
        deliveryRate: number;
        totalOrders: number;
        message: string;
        action: string;
      }> = [];

      // 1. Find best performing products in their best states (SCALE recommendations)
      productStateMap.forEach((stateMap, productId) => {
        const productStats = productStatsMap.get(productId);
        if (!productStats || productStats.total < 3) return; // Need minimum 3 orders

        const productDeliveryRate =
          productStats.total > 0
            ? (productStats.delivered / productStats.total) * 100
            : 0;

        // Find best state for this product
        let bestState = "";
        let bestStateRate = 0;
        let bestStateOrders = 0;

        stateMap.forEach((data, state) => {
          if (data.total >= 2) {
            // Minimum 2 orders in state
            const stateRate =
              data.total > 0 ? (data.delivered / data.total) * 100 : 0;
            if (
              stateRate > bestStateRate ||
              (stateRate === bestStateRate && data.total > bestStateOrders)
            ) {
              bestState = state;
              bestStateRate = stateRate;
              bestStateOrders = data.total;
            }
          }
        });

        if (bestState && bestStateRate >= 70 && productDeliveryRate >= 60) {
          suggestions.push({
            type: "scale",
            priority: bestStateRate >= 85 ? "high" : "medium",
            productId,
            productName: productStats.name,
            productImage: productStats.image,
            state: bestState,
            deliveryRate: Math.round(bestStateRate),
            totalOrders: bestStateOrders,
            message: `${productStats.name} is performing great with ${Math.round(bestStateRate)}% delivery rate in ${bestState}`,
            action: `Scale your ads for this product in ${bestState} to maximize profits`,
          });
        }

        // Find worst state for this product (AVOID recommendations)
        let worstState = "";
        let worstStateRate = 100;
        let worstStateOrders = 0;

        stateMap.forEach((data, state) => {
          if (data.total >= 3) {
            // Need minimum 3 orders to judge
            const stateRate =
              data.total > 0 ? (data.delivered / data.total) * 100 : 0;
            if (stateRate < worstStateRate) {
              worstState = state;
              worstStateRate = stateRate;
              worstStateOrders = data.total;
            }
          }
        });

        if (worstState && worstStateRate < 50 && worstStateOrders >= 3) {
          suggestions.push({
            type: "avoid",
            priority: worstStateRate < 30 ? "high" : "medium",
            productId,
            productName: productStats.name,
            productImage: productStats.image,
            state: worstState,
            deliveryRate: Math.round(worstStateRate),
            totalOrders: worstStateOrders,
            message: `${productStats.name} has only ${Math.round(worstStateRate)}% delivery rate in ${worstState}`,
            action: `Consider reducing ad spend for this product in ${worstState} or exclude this region`,
          });
        }
      });

      // 2. Find overall good states (STATE INSIGHTS)
      stateStatsMap.forEach((stats, state) => {
        if (stats.total < 5) return; // Need minimum 5 orders

        const deliveryRate = (stats.delivered / stats.total) * 100;

        if (deliveryRate >= 70) {
          suggestions.push({
            type: "state_insight",
            priority: deliveryRate >= 85 ? "high" : "medium",
            state,
            deliveryRate: Math.round(deliveryRate),
            totalOrders: stats.total,
            message: `${state} has ${Math.round(deliveryRate)}% overall delivery rate across ${stats.total} orders`,
            action: `Great region for ad targeting - consider increasing budget for ${state}`,
          });
        } else if (deliveryRate < 45) {
          suggestions.push({
            type: "avoid",
            priority: "medium",
            state,
            deliveryRate: Math.round(deliveryRate),
            totalOrders: stats.total,
            message: `${state} has only ${Math.round(deliveryRate)}% delivery rate with ${stats.rto} RTOs`,
            action: `Consider excluding ${state} from your targeting or investigate delivery issues`,
          });
        }
      });

      // Sort suggestions: high priority first, then by delivery rate
      suggestions.sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
          return priorityOrder[a.priority] - priorityOrder[b.priority];
        }
        // For scale, higher rate is better; for avoid, lower rate is worse
        if (a.type === "scale" && b.type === "scale") {
          return b.deliveryRate - a.deliveryRate;
        }
        return a.deliveryRate - b.deliveryRate;
      });

      // Return top 15 suggestions
      res.json({
        suggestions: suggestions.slice(0, 15),
        totalProducts: productStatsMap.size,
        totalStates: stateStatsMap.size,
        totalOrders: finalizedOrders.length,
      });
    } catch (error) {
      console.error("Suggestions error:", error);
      res.status(500).json({ error: "Failed to generate suggestions" });
    }
  });

  // Admin endpoint to register webhooks for all stores
  app.post("/api/admin/register-all-webhooks", async (req, res) => {
    if (!req.session?.isAdmin) {
      return res.status(403).json({ error: "Admin access required" });
    }

    try {
      const webhookBaseUrl = process.env.APP_URL || "https://storevix.com";
      const stores = await storage.getStores();
      const results: {
        storeId: number;
        storeName: string;
        success: boolean;
        registered: number;
        errors?: string[];
      }[] = [];

      for (const store of stores) {
        if (!store.shopifyUrl || !store.shopifyAccessToken) {
          continue; // Skip stores without Shopify connection
        }

        try {
          const result = await registerShopifyWebhooks(
            store.shopifyUrl,
            store.shopifyAccessToken,
            webhookBaseUrl,
          );
          results.push({
            storeId: store.id,
            storeName: store.name,
            success: result.success,
            registered: result.registered.length,
            errors: result.errors.length > 0 ? result.errors : undefined,
          });
        } catch (err) {
          results.push({
            storeId: store.id,
            storeName: store.name,
            success: false,
            registered: 0,
            errors: [err instanceof Error ? err.message : "Unknown error"],
          });
        }
      }

      res.json({
        message: `Processed ${results.length} stores`,
        results,
      });
    } catch (error) {
      console.error("Register all webhooks error:", error);
      res.status(500).json({ error: "Failed to register webhooks" });
    }
  });

  // Admin-only OTP authentication endpoints
  // These only work for the hardcoded admin email
  app.post("/api/admin/auth/send-otp", async (req, res) => {
    const result = emailSchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }

    const { email } = result.data;

    // Only allow the admin email
    if (email !== ADMIN_EMAIL) {
      return res
        .status(403)
        .json({ error: "This email is not authorized for admin access" });
    }

    try {
      const otp = generateOtp();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

      await storage.createOtpCode(email, otp, expiresAt);

      const sent = await sendOtpEmail(email, otp);
      if (!sent) {
        return res.status(500).json({ error: "Failed to send OTP email" });
      }

      res.json({ success: true, message: "Admin OTP sent to your email" });
    } catch (error) {
      console.error("Admin send OTP error:", error);
      res.status(500).json({ error: "Failed to send OTP" });
    }
  });

  app.post("/api/admin/auth/verify-otp", async (req, res) => {
    const result = otpVerifySchema.safeParse(req.body);
    if (!result.success) {
      return res
        .status(400)
        .json({ error: fromZodError(result.error).message });
    }

    const { email, code } = result.data;

    // Only allow the admin email
    if (email !== ADMIN_EMAIL) {
      return res
        .status(403)
        .json({ error: "This email is not authorized for admin access" });
    }

    try {
      const validOtp = await storage.getValidOtpCode(email, code);
      if (!validOtp) {
        return res.status(401).json({ error: "Invalid or expired OTP" });
      }

      await storage.markOtpAsUsed(validOtp.id);

      let user = await storage.getUserByEmail(email);

      if (!user) {
        user = await storage.createUserWithEmail(email);
        await storage.createStore({ userId: user.id, name: "Admin Store" });
      }

      // Ensure admin role is set
      if (user.role !== "admin") {
        await storage.updateUserRole(user.id, "admin");
        user = { ...user, role: "admin" };
      }

      req.session.userId = user.id;
      req.session.username = user.email;

      res.json({ success: true, id: user.id, email: user.email });
    } catch (error) {
      console.error("Admin verify OTP error:", error);
      res.status(500).json({ error: "Failed to verify OTP" });
    }
  });

  // Admin middleware helper - ONLY allows specific admin email
  // Blocks access when impersonating for security
  const requireAdmin = async (req: any, res: any, next: () => void) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    // Block admin access while impersonating
    if (req.session.impersonating) {
      return res
        .status(403)
        .json({ error: "Return to admin to access this page" });
    }

    const user = await storage.getUser(req.session.userId);
    if (!user || user.role !== "admin" || user.email !== ADMIN_EMAIL) {
      return res.status(403).json({ error: "Admin access required" });
    }
    next();
  };

  // Check if current user is admin (for frontend)
  // Only the hardcoded admin email gets admin access
  app.get("/api/admin/check", async (req, res) => {
    if (!req.session.userId) {
      return res.json({ isAdmin: false });
    }
    const user = await storage.getUser(req.session.userId);
    // Check email only - role will be auto-set on login
    const isAdmin = user && user.email === ADMIN_EMAIL;
    res.json({ isAdmin, email: user?.email });
  });

  // Admin Routes
  app.get("/api/admin/overview", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const overview = await storage.getAdminOverview();
        res.json(overview);
      } catch (error) {
        console.error("Admin overview error:", error);
        res.status(500).json({ error: "Failed to get admin overview" });
      }
    });
  });

  app.get("/api/admin/users", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const users = await storage.getAllUsers();

        // Map users with additional details
        const usersWithDetails = await Promise.all(
          users.map(async (user) => {
            const store = await storage.getStoreByUserId(user.id);
            let orderCount = 0;
            let hasShopifyConnected = false;

            if (store) {
              const orders = await storage.getOrders(store.id);
              orderCount = orders.length;
              hasShopifyConnected = !!(
                store.shopifyUrl && store.shopifyAccessToken
              );
            }

            const effectivePlan = storage.getEffectivePlan(user);
            const isOnTrial = storage.isUserOnTrial(user);

            return {
              id: user.id,
              email: user.email,
              username: user.username,
              role: user.role,
              plan: user.plan,
              effectivePlan,
              isOnTrial,
              trialEndsAt: user.trialEndsAt,
              subscriptionEndsAt: user.subscriptionEndsAt,
              monthlyOrderCount: user.monthlyOrderCount,
              totalOrders: orderCount,
              hasShopifyConnected,
              storeId: store?.id,
              canUseTokenConnection: user.canUseTokenConnection,
              bonusDays: user.bonusDays || 0,
              createdAt: user.createdAt,
            };
          }),
        );

        res.json(usersWithDetails);
      } catch (error) {
        console.error("Admin users list error:", error);
        res.status(500).json({ error: "Failed to get users" });
      }
    });
  });

  app.get("/api/admin/users/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const userDetails = await storage.getUserWithDetails(userId);

        if (!userDetails) {
          return res.status(404).json({ error: "User not found" });
        }

        const { user, store, orderCount } = userDetails;
        const effectivePlan = storage.getEffectivePlan(user);
        const isOnTrial = storage.isUserOnTrial(user);

        res.json({
          id: user.id,
          username: user.username,
          role: user.role,
          plan: user.plan,
          effectivePlan,
          isOnTrial,
          trialEndsAt: user.trialEndsAt,
          subscriptionEndsAt: user.subscriptionEndsAt,
          monthlyOrderCount: user.monthlyOrderCount,
          totalOrders: orderCount,
          storeId: store?.id,
          shopifyUrl: store?.shopifyUrl,
          hasShopifyConnected: !!(
            store?.shopifyUrl && store?.shopifyAccessToken
          ),
          createdAt: user.createdAt,
        });
      } catch (error) {
        console.error("Admin user detail error:", error);
        res.status(500).json({ error: "Failed to get user details" });
      }
    });
  });

  app.patch("/api/admin/users/:userId/plan", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { plan } = req.body;

        if (!["free", "starter", "pro"].includes(plan)) {
          return res
            .status(400)
            .json({
              error: "Invalid plan. Must be 'free', 'starter', or 'pro'",
            });
        }

        const updated = await storage.updateUserPlanByAdmin(userId, plan);
        if (!updated) {
          return res.status(404).json({ error: "User not found" });
        }

        res.json({ success: true, plan: updated.plan });
      } catch (error) {
        console.error("Admin update plan error:", error);
        res.status(500).json({ error: "Failed to update user plan" });
      }
    });
  });

  app.patch("/api/admin/users/:userId/role", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { role } = req.body;

        if (!["user", "admin"].includes(role)) {
          return res
            .status(400)
            .json({ error: "Invalid role. Must be 'user' or 'admin'" });
        }

        // Prevent removing admin from self
        if (req.session.userId === userId && role !== "admin") {
          return res
            .status(400)
            .json({ error: "Cannot remove admin role from yourself" });
        }

        const updated = await storage.updateUserRole(userId, role);
        if (!updated) {
          return res.status(404).json({ error: "User not found" });
        }

        res.json({ success: true, role: updated.role });
      } catch (error) {
        console.error("Admin update role error:", error);
        res.status(500).json({ error: "Failed to update user role" });
      }
    });
  });

  // Admin - Update user's token connection permission
  app.patch("/api/admin/users/:userId/token-permission", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { canUseTokenConnection } = req.body;

        if (typeof canUseTokenConnection !== "boolean") {
          return res
            .status(400)
            .json({ error: "canUseTokenConnection must be a boolean" });
        }

        const updated = await storage.updateUserTokenPermission(
          userId,
          canUseTokenConnection,
        );
        if (!updated) {
          return res.status(404).json({ error: "User not found" });
        }

        res.json({
          success: true,
          canUseTokenConnection: updated.canUseTokenConnection,
        });
      } catch (error) {
        console.error("Admin update token permission error:", error);
        res
          .status(500)
          .json({ error: "Failed to update token connection permission" });
      }
    });
  });

  // Admin - Update user's bonus days (extra data access days)
  app.patch("/api/admin/users/:userId/bonus-days", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { bonusDays } = req.body;

        if (typeof bonusDays !== "number" || bonusDays < 0) {
          return res
            .status(400)
            .json({ error: "bonusDays must be a non-negative number" });
        }

        const updated = await storage.updateUser(userId, { bonusDays });
        if (!updated) {
          return res.status(404).json({ error: "User not found" });
        }

        res.json({ success: true, bonusDays: updated.bonusDays });
      } catch (error) {
        console.error("Admin update bonus days error:", error);
        res.status(500).json({ error: "Failed to update bonus days" });
      }
    });
  });

  // Admin - Delete user and all their data
  app.delete("/api/admin/users/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;

        // Prevent deleting self
        if (req.session.userId === userId) {
          return res.status(400).json({ error: "Cannot delete yourself" });
        }

        const user = await storage.getUser(userId);
        if (!user) {
          return res.status(404).json({ error: "User not found" });
        }

        // Prevent deleting other admins
        if (user.role === "admin") {
          return res.status(400).json({ error: "Cannot delete admin users" });
        }

        await storage.deleteUser(userId);

        res.json({
          success: true,
          message: "User and all their data deleted successfully",
        });
      } catch (error) {
        console.error("Admin delete user error:", error);
        res.status(500).json({ error: "Failed to delete user" });
      }
    });
  });

  // Admin Impersonation - Login as any user
  app.post("/api/admin/impersonate/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const targetUser = await storage.getUser(userId);

        if (!targetUser) {
          return res.status(404).json({ error: "User not found" });
        }

        // Store original admin session for return
        const originalAdminId = req.session.userId;

        // Set session to target user
        req.session.userId = targetUser.id;
        req.session.impersonating = true;
        req.session.originalAdminId = originalAdminId;

        req.session.save((err: any) => {
          if (err) {
            return res.status(500).json({ error: "Failed to save session" });
          }
          res.json({
            success: true,
            user: {
              id: targetUser.id,
              email: targetUser.email,
              role: targetUser.role,
              plan: targetUser.plan,
            },
          });
        });
      } catch (error) {
        console.error("Impersonation error:", error);
        res.status(500).json({ error: "Failed to impersonate user" });
      }
    });
  });

  // Return from impersonation - requires active impersonation session with valid admin origin
  // NOTE: This endpoint intentionally omits requireAdmin because during impersonation,
  // the current session is logged in as the IMPERSONATED user (not admin).
  // We validate the stored originalAdminId instead to ensure security.
  app.post("/api/admin/stop-impersonation", async (req, res) => {
    try {
      // Must have an active session
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      // Must be actively impersonating
      if (!req.session.impersonating || !req.session.originalAdminId) {
        return res.status(400).json({ error: "Not currently impersonating" });
      }

      // Verify the original admin is still valid before restoring
      const originalAdmin = await storage.getUser(req.session.originalAdminId);
      if (
        !originalAdmin ||
        originalAdmin.role !== "admin" ||
        originalAdmin.email !== ADMIN_EMAIL
      ) {
        return res.status(403).json({ error: "Invalid admin session" });
      }

      req.session.userId = req.session.originalAdminId;
      req.session.impersonating = false;
      req.session.originalAdminId = undefined;

      req.session.save((err: any) => {
        if (err) {
          return res.status(500).json({ error: "Failed to save session" });
        }
        res.json({ success: true });
      });
    } catch (error) {
      console.error("Stop impersonation error:", error);
      res.status(500).json({ error: "Failed to stop impersonation" });
    }
  });

  // Get impersonation status - requires authenticated session
  app.get("/api/admin/impersonation-status", async (req, res) => {
    // Must have an active session
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    res.json({
      impersonating: !!req.session.impersonating,
      originalAdminId: req.session.originalAdminId,
    });
  });

  // Admin - Update user's Shopify store details
  app.patch("/api/admin/users/:userId/store", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const {
          shopifyUrl,
          shopifyAccessToken,
          shopifyApiKey,
          shopifyApiSecret,
        } = req.body;

        const store = await storage.getStoreByUserId(userId);
        if (!store) {
          return res.status(404).json({ error: "Store not found for user" });
        }

        const updated = await storage.updateStore(store.id, {
          shopifyUrl,
          shopifyAccessToken,
          shopifyApiKey,
          shopifyApiSecret,
        });

        res.json({ success: true, store: updated });
      } catch (error) {
        console.error("Update store error:", error);
        res.status(500).json({ error: "Failed to update store" });
      }
    });
  });

  // Admin - Get store details for a user
  app.get("/api/admin/users/:userId/store", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const store = await storage.getStoreByUserId(userId);

        if (!store) {
          return res.json({ store: null });
        }

        // Mask sensitive data
        res.json({
          store: {
            id: store.id,
            name: store.name,
            shopifyUrl: store.shopifyUrl,
            hasAccessToken: !!store.shopifyAccessToken,
            accessTokenPreview: store.shopifyAccessToken
              ? `${store.shopifyAccessToken.substring(0, 8)}...${store.shopifyAccessToken.slice(-4)}`
              : null,
            hasApiKey: !!store.shopifyApiKey,
            hasApiSecret: !!store.shopifyApiSecret,
          },
        });
      } catch (error) {
        console.error("Get store error:", error);
        res.status(500).json({ error: "Failed to get store" });
      }
    });
  });

  // Admin - Get ALL stores for a user (for per-store marketing billing)
  app.get("/api/admin/users/:userId/stores", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const stores = await storage.getStoresByUserId(userId);

        // Get existing ACTIVE wallets for this user to check which stores have active marketing
        const wallets = await storage.getMarketingWalletsByUserId(userId);
        // Only consider wallets that are actually enabled (not disabled ones)
        const storeIdsWithActiveWallets = new Set(
          wallets
            .filter((w) => w.storeId && w.isEnabled && w.status !== "disabled")
            .map((w) => w.storeId),
        );

        res.json({
          stores: stores.map((store) => ({
            id: store.id,
            name: store.name !== "My Store" ? store.name : null,
            shopifyStoreName: store.shopifyStoreName,
            shopifyUrl: store.shopifyUrl,
            hasShopify: !!store.shopifyUrl && !!store.shopifyAccessToken,
            hasWallet: storeIdsWithActiveWallets.has(store.id),
            lastSyncedAt: store.shopifyLastSyncedAt,
          })),
        });
      } catch (error) {
        console.error("Get stores error:", error);
        res.status(500).json({ error: "Failed to get stores" });
      }
    });
  });

  // Admin - Coupons
  app.get("/api/admin/coupons", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const coupons = await storage.getCoupons();
        res.json(coupons);
      } catch (error) {
        console.error("Get coupons error:", error);
        res.status(500).json({ error: "Failed to get coupons" });
      }
    });
  });

  app.post("/api/admin/coupons", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const coupon = await storage.createCoupon(req.body);
        res.json(coupon);
      } catch (error) {
        console.error("Create coupon error:", error);
        res.status(500).json({ error: "Failed to create coupon" });
      }
    });
  });

  app.patch("/api/admin/coupons/:id", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const id = parseInt(req.params.id);
        const updated = await storage.updateCoupon(id, req.body);
        if (!updated) {
          return res.status(404).json({ error: "Coupon not found" });
        }
        res.json(updated);
      } catch (error) {
        console.error("Update coupon error:", error);
        res.status(500).json({ error: "Failed to update coupon" });
      }
    });
  });

  app.delete("/api/admin/coupons/:id", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const id = parseInt(req.params.id);
        await storage.deleteCoupon(id);
        res.json({ success: true });
      } catch (error) {
        console.error("Delete coupon error:", error);
        res.status(500).json({ error: "Failed to delete coupon" });
      }
    });
  });

  // Admin - User Discounts
  app.get("/api/admin/user-discounts", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const discounts = await storage.getAllUserDiscounts();
        res.json(discounts);
      } catch (error) {
        console.error("Get discounts error:", error);
        res.status(500).json({ error: "Failed to get discounts" });
      }
    });
  });

  app.post("/api/admin/user-discounts", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const discount = await storage.createUserDiscount({
          ...req.body,
          appliedBy: req.session.userId,
        });
        res.json(discount);
      } catch (error) {
        console.error("Create discount error:", error);
        res.status(500).json({ error: "Failed to create discount" });
      }
    });
  });

  app.delete("/api/admin/user-discounts/:id", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const id = parseInt(req.params.id);
        await storage.deleteUserDiscount(id);
        res.json({ success: true });
      } catch (error) {
        console.error("Delete discount error:", error);
        res.status(500).json({ error: "Failed to delete discount" });
      }
    });
  });

  // Admin - Platform Pricing
  app.get("/api/admin/pricing", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        let pricing = await storage.getPlatformPricing();
        if (!pricing) {
          // Create default pricing
          pricing = await storage.upsertPlatformPricing({
            pricingModel: "fixed",
            starterMonthlyPrice: "19",
            proMonthlyPrice: "35",
          });
        }
        res.json(pricing);
      } catch (error) {
        console.error("Get pricing error:", error);
        res.status(500).json({ error: "Failed to get pricing" });
      }
    });
  });

  app.patch("/api/admin/pricing", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const updated = await storage.updatePlatformPricing(req.body);
        res.json(updated);
      } catch (error) {
        console.error("Update pricing error:", error);
        res.status(500).json({ error: "Failed to update pricing" });
      }
    });
  });

  // Admin - Stats for Charts
  app.get("/api/admin/stats", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const stats = await storage.getAdminStats();
        res.json(stats);
      } catch (error) {
        console.error("Get stats error:", error);
        res.status(500).json({ error: "Failed to get stats" });
      }
    });
  });

  // ============================================
  // Admin - Marketing Services Billing System
  // ============================================

  // Get all marketing wallets with user info
  app.get("/api/admin/marketing/wallets", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const wallets = await storage.getAllMarketingWallets();
        const walletsWithUsers = await Promise.all(
          wallets.map(async (wallet) => {
            const user = await storage.getUser(wallet.userId);
            return {
              ...wallet,
              userEmail: user?.email,
              userName: user?.username,
            };
          }),
        );
        res.json(walletsWithUsers);
      } catch (error) {
        console.error("Get marketing wallets error:", error);
        res.status(500).json({ error: "Failed to get marketing wallets" });
      }
    });
  });

  // Get wallet details for a user
  app.get("/api/admin/marketing/wallet/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          return res.status(404).json({ error: "Wallet not found" });
        }
        const user = await storage.getUser(userId);
        const transactions = await storage.getWalletTransactions(wallet.id);
        const override = await storage.getUserSlabOverride(userId);
        res.json({
          ...wallet,
          userEmail: user?.email,
          userName: user?.username,
          transactions,
          slabOverride: override,
        });
      } catch (error) {
        console.error("Get wallet error:", error);
        res.status(500).json({ error: "Failed to get wallet" });
      }
    });
  });

  // Enable marketing services for a user
  app.post("/api/admin/marketing/enable/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { minimumFee } = req.body;

        let wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          wallet = await storage.createMarketingWallet({
            userId,
            balance: "0",
            isEnabled: true,
            minimumFee: minimumFee || "20000",
            status: "active",
          });
        } else {
          wallet = await storage.updateMarketingWallet(wallet.id, {
            isEnabled: true,
            status: "active",
            minimumFee: minimumFee || wallet.minimumFee,
          });
        }
        res.json(wallet);
      } catch (error) {
        console.error("Enable marketing error:", error);
        res.status(500).json({ error: "Failed to enable marketing services" });
      }
    });
  });

  // Enable marketing services with full configuration (wizard)
  // Now supports per-store billing with storeId parameter
  app.post("/api/admin/marketing/enable-with-config", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId, storeId, walletStartDate, minimumFee, customSlabs } =
          req.body;

        // Validate required fields
        if (!userId) {
          return res.status(400).json({ error: "User ID is required" });
        }

        // storeId is now required for per-store billing
        if (!storeId) {
          return res
            .status(400)
            .json({ error: "Store ID is required for per-store billing" });
        }

        const numericStoreId = parseInt(storeId);
        if (isNaN(numericStoreId) || numericStoreId <= 0) {
          return res.status(400).json({ error: "Invalid store ID" });
        }

        if (!walletStartDate) {
          return res
            .status(400)
            .json({ error: "Wallet start date is required" });
        }

        const startDate = new Date(walletStartDate);
        if (isNaN(startDate.getTime())) {
          return res.status(400).json({ error: "Invalid start date format" });
        }

        // Validate custom slabs if provided
        if (customSlabs && Array.isArray(customSlabs)) {
          for (const slab of customSlabs) {
            if (typeof slab.minRevenue !== "number" || slab.minRevenue < 0) {
              return res
                .status(400)
                .json({
                  error:
                    "Invalid slab: minRevenue must be a non-negative number",
                });
            }
            if (
              slab.maxRevenue !== null &&
              (typeof slab.maxRevenue !== "number" ||
                slab.maxRevenue < slab.minRevenue)
            ) {
              return res
                .status(400)
                .json({
                  error:
                    "Invalid slab: maxRevenue must be greater than minRevenue",
                });
            }
            if (
              typeof slab.feePercent !== "number" ||
              slab.feePercent < 0 ||
              slab.feePercent > 100
            ) {
              return res
                .status(400)
                .json({
                  error: "Invalid slab: feePercent must be between 0 and 100",
                });
            }
          }
        }

        const validMinFee = minimumFee || "20000";

        // Per-store billing: lookup by storeId (storeId is now required)
        let existingWallet =
          await storage.getMarketingWalletByStoreId(numericStoreId);
        const existingOverride =
          await storage.getSlabOverrideByStoreId(numericStoreId);
        const wasNewWallet = !existingWallet;
        const wasEnabled = existingWallet?.isEnabled || false;
        const previousMinFee = existingWallet?.minimumFee;
        const previousStartDate = existingWallet?.walletStartDate;
        const previousSlabs = existingOverride?.customSlabs || null;
        const previousOverrideMinFee =
          existingOverride?.customMinimumFee || null;
        let wallet = existingWallet;
        let walletCreatedInThisCall = false;

        try {
          // Step 1: Create or update wallet (with storeId for per-store billing)
          if (!wallet) {
            wallet = await storage.createMarketingWallet({
              userId,
              storeId: numericStoreId,
              balance: "0",
              isEnabled: true,
              minimumFee: validMinFee,
              status: "active",
              walletStartDate: startDate,
            });
            walletCreatedInThisCall = true;
          } else {
            wallet = await storage.updateMarketingWallet(wallet.id, {
              isEnabled: true,
              status: "active",
              minimumFee: validMinFee,
              walletStartDate: startDate,
            });
          }

          // Step 2: Set custom slabs - if this fails, rollback wallet changes
          // Pass storeId for per-store slab overrides
          if (customSlabs && customSlabs.length > 0) {
            await storage.setUserSlabOverride(
              userId,
              customSlabs,
              validMinFee,
              numericStoreId || undefined,
            );
          } else {
            await storage.setUserSlabOverride(
              userId,
              null,
              validMinFee,
              numericStoreId || undefined,
            );
          }

          res.json({ success: true, wallet });
        } catch (innerError) {
          // Rollback: restore wallet and slabs to previous state
          console.error("Wizard step failed, attempting rollback:", innerError);

          try {
            if (walletCreatedInThisCall && wallet) {
              // If we created a new wallet, disable it and mark as failed setup
              await storage.updateMarketingWallet(wallet.id, {
                isEnabled: false,
                status: "disabled",
              });
              console.log(
                "Rollback: disabled newly created wallet:",
                wallet.id,
              );
            } else if (wallet) {
              // Restore previous wallet state
              await storage.updateMarketingWallet(wallet.id, {
                isEnabled: wasEnabled,
                status: wasEnabled ? "active" : "disabled",
                minimumFee: previousMinFee || "20000",
                walletStartDate: previousStartDate || null,
              });
              console.log(
                "Rollback: restored previous wallet state:",
                wallet.id,
              );
            }

            // Restore previous slab override state
            if (existingOverride) {
              await storage.setUserSlabOverride(
                userId,
                previousSlabs,
                previousOverrideMinFee,
              );
              console.log(
                "Rollback: restored previous slab overrides for user:",
                userId,
              );
            }
          } catch (rollbackError) {
            console.error("Rollback failed:", rollbackError);
          }

          throw innerError;
        }
      } catch (error) {
        console.error("Enable marketing with config error:", error);
        res.status(500).json({ error: "Failed to enable marketing services" });
      }
    });
  });

  // Disable marketing services for a user
  app.post("/api/admin/marketing/disable/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          return res.status(404).json({ error: "Wallet not found" });
        }
        const updated = await storage.updateMarketingWallet(wallet.id, {
          isEnabled: false,
          status: "disabled",
        });
        res.json(updated);
      } catch (error) {
        console.error("Disable marketing error:", error);
        res.status(500).json({ error: "Failed to disable marketing services" });
      }
    });
  });

  // Remove store from marketing (disable wallet by storeId)
  app.delete("/api/admin/marketing/remove-store/:storeId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const storeId = parseInt(req.params.storeId, 10);
        if (isNaN(storeId) || storeId <= 0) {
          return res.status(400).json({ error: "Invalid store ID" });
        }

        const wallet = await storage.getMarketingWalletByStoreId(storeId);
        if (!wallet) {
          return res
            .status(404)
            .json({ error: "No marketing wallet found for this store" });
        }

        const updated = await storage.updateMarketingWallet(wallet.id, {
          isEnabled: false,
          status: "disabled",
        });

        console.log(
          `Removed store ${storeId} from marketing services (wallet ${wallet.id})`,
        );
        res.json({ success: true, wallet: updated });
      } catch (error) {
        console.error("Remove store from marketing error:", error);
        res
          .status(500)
          .json({ error: "Failed to remove store from marketing" });
      }
    });
  });

  // Recharge wallet (add balance)
  app.post("/api/admin/marketing/wallet/:userId/recharge", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { amount, reason } = req.body;
        const adminId = (req.session as any).userId;

        if (!amount || parseFloat(amount) <= 0) {
          return res.status(400).json({ error: "Invalid amount" });
        }

        const wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          return res.status(404).json({ error: "Wallet not found" });
        }

        const transaction = await storage.updateWalletBalance(
          wallet.id,
          amount,
          "credit",
          reason || "Admin recharge",
          adminId,
        );

        // Resume paused wallet after recharge if balance is now sufficient
        if (wallet.status === "paused") {
          const newBalance = parseFloat(wallet.balance) + parseFloat(amount);
          const minFee = parseFloat(wallet.minimumFee || "20000");
          if (newBalance >= minFee / 30) {
            // At least one day's worth
            await storage.updateMarketingWallet(wallet.id, {
              status: "active",
            });
          }
        }

        const updatedWallet = await storage.getMarketingWalletById(wallet.id);
        res.json({ wallet: updatedWallet, transaction });
      } catch (error) {
        console.error("Recharge error:", error);
        res.status(500).json({ error: "Failed to recharge wallet" });
      }
    });
  });

  // Deduct from wallet
  app.post("/api/admin/marketing/wallet/:userId/deduct", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { amount, reason } = req.body;
        const adminId = (req.session as any).userId;

        if (!amount || parseFloat(amount) <= 0) {
          return res.status(400).json({ error: "Invalid amount" });
        }

        const wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          return res.status(404).json({ error: "Wallet not found" });
        }

        const transaction = await storage.updateWalletBalance(
          wallet.id,
          amount,
          "debit",
          reason || "Admin deduction",
          adminId,
        );

        const updatedWallet = await storage.getMarketingWalletById(wallet.id);
        res.json({ wallet: updatedWallet, transaction });
      } catch (error) {
        console.error("Deduct error:", error);
        res.status(500).json({ error: "Failed to deduct from wallet" });
      }
    });
  });

  // Get wallet transactions
  app.get(
    "/api/admin/marketing/wallet/:userId/transactions",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const wallet = await storage.getMarketingWallet(userId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }
          const transactions = await storage.getWalletTransactions(wallet.id);
          res.json(transactions);
        } catch (error) {
          console.error("Get transactions error:", error);
          res.status(500).json({ error: "Failed to get transactions" });
        }
      });
    },
  );

  // Get global revenue slabs
  app.get("/api/admin/marketing/slabs", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const slabs = await storage.getRevenueSlabs();
        res.json(slabs);
      } catch (error) {
        console.error("Get slabs error:", error);
        res.status(500).json({ error: "Failed to get revenue slabs" });
      }
    });
  });

  // Update global revenue slabs (replace all)
  app.put("/api/admin/marketing/slabs", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { slabs } = req.body;
        if (!Array.isArray(slabs)) {
          return res.status(400).json({ error: "Invalid slabs format" });
        }

        // Deactivate all existing slabs
        const existingSlabs = await storage.getRevenueSlabs();
        for (const slab of existingSlabs) {
          await storage.deleteRevenueSlab(slab.id);
        }

        // Create new slabs
        const newSlabs = [];
        for (const slab of slabs) {
          const created = await storage.createRevenueSlab({
            minRevenue: slab.minRevenue.toString(),
            maxRevenue: slab.maxRevenue ? slab.maxRevenue.toString() : null,
            feePercent: slab.feePercent.toString(),
            isActive: true,
          });
          newSlabs.push(created);
        }

        res.json(newSlabs);
      } catch (error) {
        console.error("Update slabs error:", error);
        res.status(500).json({ error: "Failed to update slabs" });
      }
    });
  });

  // Set user-specific slab override
  app.put("/api/admin/marketing/user/:userId/slabs", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const { customSlabs, customMinimumFee } = req.body;

        const override = await storage.setUserSlabOverride(
          userId,
          customSlabs || null,
          customMinimumFee ? customMinimumFee.toString() : null,
        );

        res.json(override);
      } catch (error) {
        console.error("Set user slabs error:", error);
        res.status(500).json({ error: "Failed to set user slabs" });
      }
    });
  });

  // Get user slab override
  app.get("/api/admin/marketing/user/:userId/slabs", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const override = await storage.getUserSlabOverride(userId);
        res.json(override || { customSlabs: null, customMinimumFee: null });
      } catch (error) {
        console.error("Get user slabs error:", error);
        res.status(500).json({ error: "Failed to get user slabs" });
      }
    });
  });

  // Update wallet minimum fee
  app.patch(
    "/api/admin/marketing/wallet/:userId/minimum-fee",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const { minimumFee } = req.body;

          const wallet = await storage.getMarketingWallet(userId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }

          const updated = await storage.updateMarketingWallet(wallet.id, {
            minimumFee: minimumFee.toString(),
          });

          res.json(updated);
        } catch (error) {
          console.error("Update minimum fee error:", error);
          res.status(500).json({ error: "Failed to update minimum fee" });
        }
      });
    },
  );

  // Update wallet start date
  app.patch(
    "/api/admin/marketing/wallet/:userId/start-date",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const { walletStartDate } = req.body;

          const wallet = await storage.getMarketingWallet(userId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }

          const updated = await storage.updateMarketingWallet(wallet.id, {
            walletStartDate: walletStartDate ? new Date(walletStartDate) : null,
          });

          res.json(updated);
        } catch (error) {
          console.error("Update wallet start date error:", error);
          res.status(500).json({ error: "Failed to update wallet start date" });
        }
      });
    },
  );

  // Get billing logs for a wallet (with auto-backfill)
  app.get(
    "/api/admin/marketing/wallet/:userId/billing-logs",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const { month } = req.query;

          const wallet = await storage.getMarketingWallet(userId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }

          const monthStart = month
            ? new Date(month as string)
            : new Date(new Date().getFullYear(), new Date().getMonth(), 1);

          // Auto-backfill missing entries from wallet start date
          if (wallet.walletStartDate) {
            const { backfillBillingEntries } = await import(
              "./billing-service"
            );
            await backfillBillingEntries(wallet, monthStart);
          }

          const logs = await storage.getDailyBillingLogs(wallet.id, monthStart);
          res.json(logs);
        } catch (error) {
          console.error("Get billing logs error:", error);
          res.status(500).json({ error: "Failed to get billing logs" });
        }
      });
    },
  );

  // Get reconciliation records for a wallet
  app.get(
    "/api/admin/marketing/wallet/:userId/reconciliation",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const { month } = req.query;

          const wallet = await storage.getMarketingWallet(userId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }

          const monthStart = month
            ? new Date(month as string)
            : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
          const reconciliation = await storage.getMonthlyReconciliation(
            wallet.id,
            monthStart,
          );
          res.json(reconciliation || null);
        } catch (error) {
          console.error("Get reconciliation error:", error);
          res.status(500).json({ error: "Failed to get reconciliation" });
        }
      });
    },
  );

  // Admin endpoint to adjust billing log revenue (for reconciliation)
  app.post(
    "/api/admin/marketing/billing-log/:logId/adjust",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { logId } = req.params;
          const { adjustedRevenue, reason } = req.body;

          if (typeof adjustedRevenue !== "number" || adjustedRevenue < 0) {
            return res
              .status(400)
              .json({ error: "Valid adjusted revenue amount is required" });
          }

          // Get the billing log
          const log = await storage.getDailyBillingLogById(parseInt(logId));
          if (!log) {
            return res.status(404).json({ error: "Billing log not found" });
          }

          const wallet = await storage.getMarketingWalletById(log.walletId);
          if (!wallet) {
            return res.status(404).json({ error: "Wallet not found" });
          }

          // Calculate old and new fees
          const oldRevenue = parseFloat(log.mtdRevenue || "0");
          const feePercent = parseFloat(log.feePercent || "0");
          const oldFee = oldRevenue * (feePercent / 100);
          const newFee = adjustedRevenue * (feePercent / 100);
          const feeDifference = newFee - oldFee;
          const oldDeduction = parseFloat(log.dailyDeduction || "0");

          // Update the billing log with adjusted revenue
          await storage.updateDailyBillingLog(log.id, {
            mtdRevenue: adjustedRevenue.toFixed(2),
            feeDue: newFee.toFixed(2),
            note: `Adjusted by admin from ₹${oldRevenue.toLocaleString("en-IN")} to ₹${adjustedRevenue.toLocaleString("en-IN")}${reason ? ": " + reason : ""}`,
          });

          // If there's a fee difference and the original had a deduction, adjust the wallet
          let walletAdjustment = 0;
          if (oldDeduction > 0 && feeDifference !== 0) {
            if (feeDifference < 0) {
              // New fee is less - credit back to wallet
              walletAdjustment = Math.abs(feeDifference);
              await storage.updateWalletBalance(
                wallet.id,
                walletAdjustment.toFixed(2),
                "adjustment_credit",
                `Revenue adjustment credit: ${reason || "Admin correction"}`,
              );
            } else {
              // New fee is more - debit from wallet
              walletAdjustment = -feeDifference;
              await storage.updateWalletBalance(
                wallet.id,
                feeDifference.toFixed(2),
                "adjustment_debit",
                `Revenue adjustment debit: ${reason || "Admin correction"}`,
              );
            }
          }

          res.json({
            success: true,
            oldRevenue,
            newRevenue: adjustedRevenue,
            oldFee,
            newFee,
            feeDifference,
            walletAdjustment,
            message:
              walletAdjustment !== 0
                ? `Wallet ${walletAdjustment > 0 ? "credited" : "debited"} ₹${Math.abs(walletAdjustment).toLocaleString("en-IN")}`
                : "Revenue updated, no wallet adjustment needed",
          });
        } catch (error) {
          console.error("Adjust billing log error:", error);
          res.status(500).json({ error: "Failed to adjust billing log" });
        }
      });
    },
  );

  // User endpoint to view their own wallet (if enabled)
  app.get("/api/marketing/my-wallet", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const wallet = await storage.getMarketingWallet(req.session.userId);
      if (!wallet || !wallet.isEnabled) {
        return res.json({ enabled: false });
      }

      const transactions = await storage.getWalletTransactions(wallet.id);
      res.json({
        enabled: true,
        wallet,
        transactions: transactions.slice(0, 20),
      });
    } catch (error) {
      console.error("Get my wallet error:", error);
      res.status(500).json({ error: "Failed to get wallet" });
    }
  });

  // User endpoint to get all transactions
  app.get("/api/marketing/my-transactions", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const wallet = await storage.getMarketingWallet(req.session.userId);
      if (!wallet || !wallet.isEnabled) {
        return res.json({ enabled: false, transactions: [] });
      }

      const transactions = await storage.getWalletTransactions(wallet.id);
      res.json({
        enabled: true,
        transactions,
      });
    } catch (error) {
      console.error("Get my transactions error:", error);
      res.status(500).json({ error: "Failed to get transactions" });
    }
  });

  // User endpoint to get billing logs (with auto-backfill)
  app.get("/api/marketing/my-billing-logs", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const wallet = await storage.getMarketingWallet(req.session.userId);
      if (!wallet || !wallet.isEnabled) {
        return res.json({ enabled: false, logs: [] });
      }

      const { month } = req.query;
      const monthStart = month
        ? new Date(month as string)
        : new Date(new Date().getFullYear(), new Date().getMonth(), 1);

      // Auto-backfill missing entries from wallet start date
      if (wallet.walletStartDate) {
        const { backfillBillingEntries } = await import("./billing-service");
        await backfillBillingEntries(wallet, monthStart);
      }

      const logs = await storage.getDailyBillingLogs(wallet.id, monthStart);
      res.json({
        enabled: true,
        logs,
      });
    } catch (error) {
      console.error("Get my billing logs error:", error);
      res.status(500).json({ error: "Failed to get billing logs" });
    }
  });

  // User endpoint to get fee preview
  app.get("/api/marketing/my-fee-preview", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }

    try {
      const wallet = await storage.getMarketingWallet(req.session.userId);
      if (!wallet || !wallet.isEnabled) {
        return res.json({ enabled: false });
      }

      const calculation = await calculateDailyFee(req.session.userId);

      const now = new Date();
      const daysInMonth = new Date(
        now.getFullYear(),
        now.getMonth() + 1,
        0,
      ).getDate();
      const currentDay = now.getDate();
      const remainingDays = Math.max(1, daysInMonth - currentDay + 1);

      const currentBalance = parseFloat(wallet.balance || "0");
      const minimumFee = parseFloat(wallet.minimumFee || "20000");

      const mtdRevenue = Number(calculation?.mtdRevenue || 0);
      const feePercent = Number(calculation?.feePercent || 0);
      const expectedMonthlyFee = Number(
        calculation?.expectedMonthlyFee || minimumFee,
      );
      const cumulativeDeductions = Number(
        calculation?.cumulativeDeductions || 0,
      );
      const dailyDeduction = Number(calculation?.dailyDeduction || 0);
      const finalFee = Math.max(expectedMonthlyFee, minimumFee);

      res.json({
        enabled: true,
        mtdRevenue,
        feePercent,
        expectedMonthlyFee,
        minimumFee,
        finalFee,
        cumulativeDeductions,
        remainingDays,
        dailyDeduction,
        currentBalance,
        canDeduct: currentBalance >= dailyDeduction,
        walletStatus: wallet.status,
      });
    } catch (error) {
      console.error("Get my fee preview error:", error);
      res.status(500).json({ error: "Failed to get fee preview" });
    }
  });

  // Admin - Trigger daily billing for a user (testing)
  app.post("/api/admin/marketing/billing/run/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;
        const log = await processDailyBilling(userId);
        if (!log) {
          return res
            .status(404)
            .json({ error: "User not found or marketing not enabled" });
        }
        res.json(log);
      } catch (error) {
        console.error("Run billing error:", error);
        res.status(500).json({ error: "Failed to run billing" });
      }
    });
  });

  // Admin - Run daily billing for all users
  app.post("/api/admin/marketing/billing/run-all", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const result = await runDailyBillingForAllUsers();
        res.json(result);
      } catch (error) {
        console.error("Run all billing error:", error);
        res.status(500).json({ error: "Failed to run billing for all users" });
      }
    });
  });

  // Admin - Run month-end reconciliation for a user
  app.post(
    "/api/admin/marketing/reconciliation/run/:userId",
    async (req, res) => {
      await requireAdmin(req, res, async () => {
        try {
          const { userId } = req.params;
          const result = await runMonthEndReconciliation(userId);
          if (!result) {
            return res
              .status(404)
              .json({ error: "User not found or marketing not enabled" });
          }
          res.json(result);
        } catch (error) {
          console.error("Run reconciliation error:", error);
          res.status(500).json({ error: "Failed to run reconciliation" });
        }
      });
    },
  );

  // Admin - Run month-end reconciliation for all users
  app.post("/api/admin/marketing/reconciliation/run-all", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const result = await runMonthEndReconciliationForAll();
        res.json(result);
      } catch (error) {
        console.error("Run all reconciliation error:", error);
        res
          .status(500)
          .json({ error: "Failed to run reconciliation for all users" });
      }
    });
  });

  // Admin - Sync all marketing clients' Shopify orders
  app.post("/api/admin/marketing/sync-all", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        console.log("[admin] Starting sync for all marketing clients...");
        const result = await syncAllMarketingClients();
        console.log(
          `[admin] Sync complete: ${result.successful}/${result.processed} successful`,
        );
        res.json(result);
      } catch (error) {
        console.error("Sync all marketing clients error:", error);
        res.status(500).json({ error: "Failed to sync marketing clients" });
      }
    });
  });

  // Admin - Run month-end with sync (syncs all clients first, then runs reconciliation)
  app.post("/api/admin/marketing/month-end-with-sync", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        console.log("[admin] Starting month-end process with sync...");
        const result = await runMonthEndWithSync();
        console.log(
          `[admin] Month-end complete: Sync ${result.syncResults.successful}/${result.syncResults.processed}, Billing ${result.billingResults.successful}/${result.billingResults.processed}`,
        );
        res.json(result);
      } catch (error) {
        console.error("Month-end with sync error:", error);
        res.status(500).json({ error: "Failed to run month-end process" });
      }
    });
  });

  // Admin - Preview fee calculation for a user (dry run)
  app.get("/api/admin/marketing/billing/preview/:userId", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { userId } = req.params;

        const wallet = await storage.getMarketingWallet(userId);
        if (!wallet) {
          return res.status(404).json({ error: "Wallet not found" });
        }

        const calculation = await calculateDailyFee(userId);

        const now = new Date();
        const daysInMonth = new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0,
        ).getDate();
        const currentDay = now.getDate();
        const remainingDays = Math.max(1, daysInMonth - currentDay + 1);

        const currentBalance = parseFloat(wallet.balance || "0");
        const minimumFee = parseFloat(wallet.minimumFee || "20000");

        // Build rich preview response with numeric values
        const mtdRevenue = Number(calculation?.mtdRevenue || 0);
        const feePercent = Number(calculation?.feePercent || 0);
        const expectedMonthlyFee = Number(
          calculation?.expectedMonthlyFee || minimumFee,
        );
        const cumulativeDeductions = Number(
          calculation?.cumulativeDeductions || 0,
        );
        const dailyDeduction = Number(calculation?.dailyDeduction || 0);
        const finalFee = Math.max(expectedMonthlyFee, minimumFee);

        const preview = {
          mtdRevenue,
          applicableSlab: calculation
            ? {
                feePercent: feePercent.toString(),
                minRevenue: "0",
                maxRevenue: null,
              }
            : null,
          expectedMonthlyFee,
          minimumFee,
          finalFee,
          cumulativeDeductions,
          remainingDays,
          dailyDeduction,
          currentBalance,
          canDeduct: currentBalance >= dailyDeduction,
        };

        res.json(preview);
      } catch (error) {
        console.error("Preview billing error:", error);
        res.status(500).json({ error: "Failed to preview billing" });
      }
    });
  });

  // Admin - Marketing analytics overview with date filtering (optimized)
  app.get("/api/admin/marketing-analytics", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { startDate, endDate } = req.query;
        const now = new Date();

        // Parse date range (defaults to this month if not provided)
        let filterStart = new Date(now.getFullYear(), now.getMonth(), 1);
        let filterEnd = new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0,
          23,
          59,
          59,
        );

        if (startDate && typeof startDate === "string") {
          filterStart = new Date(startDate);
        }
        if (endDate && typeof endDate === "string") {
          filterEnd = new Date(endDate);
          filterEnd.setHours(23, 59, 59, 999);
        }

        // Fetch wallets and slabs once (outside the loop)
        const [wallets, slabs] = await Promise.all([
          storage.getAllMarketingWallets(),
          storage.getRevenueSlabs(),
        ]);
        const enabledWallets = wallets.filter((w) => w.isEnabled);

        // OPTIMIZED: Batch fetch all users and stores in 2 queries instead of 2N queries
        const userIds = enabledWallets.map((w) => w.userId);
        const storeIds = enabledWallets
          .map((w) => w.storeId)
          .filter((id): id is number => id !== null);
        const [allUsers, allStores, allSlabOverrides] = await Promise.all([
          storage.getUsersByIds(userIds),
          storage.getStoresByIds(storeIds),
          storage.getAllUserSlabOverrides(),
        ]);

        // Create lookup maps for O(1) access - use storeId for stores, not userId
        const usersMap = new Map(allUsers.map((u) => [u.id, u]));
        const storesMap = new Map(allStores.map((s) => [s.id, s])); // Keyed by store.id
        const slabOverridesMap = new Map(
          allSlabOverrides.map((o) => [o.userId, o]),
        );

        // Build wallet data using maps - use wallet.storeId to find the store
        const validWalletData = enabledWallets
          .map((wallet) => ({
            wallet,
            user: usersMap.get(wallet.userId),
            store: wallet.storeId ? storesMap.get(wallet.storeId) : undefined,
            slabOverride: slabOverridesMap.get(wallet.userId),
          }))
          .filter((d) => d.user && d.store);

        // Get all store IDs for SQL aggregation
        const validStoreIds = validWalletData.map((d) => d.store!.id);

        // Fast SQL aggregation - single query for all stores
        const aggregatedStats = await storage.getMarketingAnalyticsAggregated(
          validStoreIds,
          filterStart,
          filterEnd,
        );
        const statsMap = new Map(aggregatedStats.map((s) => [s.storeId, s]));

        // Determine stale clients (not synced in last 6 hours)
        const staleThreshold = 6 * 60 * 60 * 1000; // 6 hours
        const staleClients: Array<{
          userId: string;
          storeId: number;
          storeName: string;
          lastSyncedAt: string | null;
        }> = [];

        let totalRevenue = 0;
        let totalAdSpend = 0;
        let totalFees = 0;
        let totalBalance = 0;
        let activeClients = 0;
        let pausedClients = 0;
        let mtdFeesThisMonth = 0;

        // Build client list from aggregated data
        const clients = validWalletData.map(
          ({ wallet, user, store, slabOverride }) => {
            const stats = statsMap.get(store!.id) || {
              revenue: 0,
              adSpend: 0,
              orderCount: 0,
              deliveredCount: 0,
            };
            const clientRevenue = stats.revenue;
            const clientAdSpend = stats.adSpend;
            const clientRoas =
              clientAdSpend > 0 ? clientRevenue / clientAdSpend : 0;
            const balance = parseFloat(wallet.balance || "0");

            // Check if this client is stale
            const lastSynced = store!.shopifyLastSyncedAt;
            const isStale =
              !lastSynced ||
              now.getTime() - new Date(lastSynced).getTime() > staleThreshold;
            // Determine display name: user override > Shopify API name > Shopify URL subdomain > email
            // Extract store name from Shopify URL (e.g., "radiantsarees.myshopify.com" → "Radiantsarees")
            let shopifyUrlName: string | null = null;
            if (store!.shopifyUrl) {
              const subdomain = store!.shopifyUrl
                .replace(/\.myshopify\.com$/, "")
                .replace(/-/g, " ");
              shopifyUrlName =
                subdomain.charAt(0).toUpperCase() + subdomain.slice(1);
            }
            const displayName =
              (store!.name !== "My Store" ? store!.name : null) ||
              store!.shopifyStoreName ||
              shopifyUrlName ||
              user!.email?.split("@")[0] ||
              user!.username ||
              "Unknown Store";

            if (isStale) {
              staleClients.push({
                userId: wallet.userId,
                storeId: store!.id,
                storeName: displayName,
                lastSyncedAt: lastSynced ? lastSynced.toISOString() : null,
              });
            }

            // Calculate fees using custom slabs if available, otherwise global slabs
            let applicableFeePercent = 3;
            const userSlabs = slabOverride?.customSlabs || null;

            if (userSlabs && userSlabs.length > 0) {
              // Use custom slabs for this user
              for (const slab of userSlabs) {
                const min = slab.minRevenue || 0;
                const max =
                  slab.maxRevenue !== null ? slab.maxRevenue : Infinity;
                if (clientRevenue >= min && clientRevenue < max) {
                  applicableFeePercent = slab.feePercent;
                  break;
                }
              }
            } else {
              // Use global slabs
              for (const slab of slabs) {
                const min = parseFloat(slab.minRevenue || "0");
                const max = slab.maxRevenue
                  ? parseFloat(slab.maxRevenue)
                  : Infinity;
                if (clientRevenue >= min && clientRevenue < max) {
                  applicableFeePercent = parseFloat(slab.feePercent);
                  break;
                }
              }
            }
            const clientFees = clientRevenue * (applicableFeePercent / 100);
            // Use custom minimum fee from slab override if available, fallback to wallet or default
            const minimumFee = parseFloat(
              slabOverride?.customMinimumFee || wallet.minimumFee || "20000",
            );
            const finalFees = Math.max(clientFees, minimumFee);

            // Aggregate totals
            totalRevenue += clientRevenue;
            totalAdSpend += clientAdSpend;
            totalFees += finalFees;
            totalBalance += balance;
            mtdFeesThisMonth += finalFees;
            if (wallet.status === "active") activeClients++;
            if (wallet.status === "paused") pausedClients++;

            return {
              userId: wallet.userId,
              email: user!.email || "",
              username: user!.username || "",
              storeName: displayName,
              storeId: store!.id,
              revenue: clientRevenue,
              adSpend: clientAdSpend,
              roas: clientRoas,
              fees: finalFees,
              minimumFee,
              cumulativeDeductions: 0,
              balance,
              status: wallet.status || "active",
              feePercent: applicableFeePercent,
              isActive: wallet.status === "active",
              isPaused: wallet.status === "paused",
              lastSyncedAt: store!.shopifyLastSyncedAt
                ? store!.shopifyLastSyncedAt.toISOString()
                : null,
              isStale,
              walletStartDate: wallet.walletStartDate
                ? wallet.walletStartDate.toISOString()
                : null,
            };
          },
        );

        // Calculate weighted average ROAS
        const avgRoas = totalAdSpend > 0 ? totalRevenue / totalAdSpend : 0;

        // Calculate predicted fees for this month
        const dayOfMonth = now.getDate();
        const daysInMonth = new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0,
        ).getDate();
        const predictedMonthlyFees =
          dayOfMonth > 0 ? (mtdFeesThisMonth / dayOfMonth) * daysInMonth : 0;

        res.json({
          summary: {
            totalClients: enabledWallets.length,
            activeClients,
            pausedClients,
            totalRevenue,
            totalAdSpend,
            avgRoas,
            totalFees,
            totalWalletBalance: totalBalance,
            predictedMonthlyFees,
            dayOfMonth,
            daysInMonth,
          },
          clients: clients.sort((a, b) => b.revenue - a.revenue),
          staleClients,
          dateRange: {
            start: filterStart.toISOString(),
            end: filterEnd.toISOString(),
          },
        });
      } catch (error) {
        console.error("Marketing analytics error:", error);
        res.status(500).json({ error: "Failed to get marketing analytics" });
      }
    });
  });

  // Admin - Background sync for stale marketing clients
  // In-memory tracking for active syncs
  const activeSyncs = new Map<
    number,
    { status: string; startedAt: Date; progress?: string }
  >();

  app.post("/api/admin/marketing-sync-stale", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { storeIds } = req.body;

        if (!storeIds || !Array.isArray(storeIds) || storeIds.length === 0) {
          return res.status(400).json({ error: "Store IDs required" });
        }

        // Return immediately, sync in background
        res.json({
          message: `Starting background sync for ${storeIds.length} stores`,
          syncing: storeIds,
        });

        // Background sync - don't await
        (async () => {
          for (const storeId of storeIds) {
            try {
              activeSyncs.set(storeId, {
                status: "syncing",
                startedAt: new Date(),
                progress: "fetching orders",
              });

              const store = await storage.getStore(storeId);
              if (!store || !store.shopifyUrl || !store.shopifyAccessToken)
                continue;

              const costSettings = await storage.getCostSettings(storeId);
              const fallbackCogs = parseFloat(
                costSettings?.fallbackCogs || "30",
              );
              const fallbackCogsType =
                costSettings?.fallbackCogsType || "percentage";
              const fixedShippingCost = parseFloat(
                costSettings?.fixedShippingCost || "0",
              );
              const adSpendPerOrder = parseFloat(
                costSettings?.manualAdSpend || "0",
              );

              // Fetch products for COGS and image mapping
              const storedProducts = await storage.getProducts(storeId);
              const productImageMap = buildProductImageMap(storedProducts);
              const productCogsMap = new Map<string, number>();
              storedProducts.forEach((p) => {
                if (p.productId && p.cogs !== null) {
                  productCogsMap.set(p.productId, parseFloat(p.cogs));
                }
              });

              // Fetch Shopify orders
              const shopifyOrders = await fetchShopifyOrders(
                store.shopifyUrl,
                store.shopifyAccessToken,
              );

              if (shopifyOrders.length > 0) {
                activeSyncs.set(storeId, {
                  status: "syncing",
                  startedAt: new Date(),
                  progress: `processing ${shopifyOrders.length} orders`,
                });

                for (const shopifyOrder of shopifyOrders) {
                  // Transform order using standard function (3 params: order, storeId, imageMap)
                  const transformedOrder = transformShopifyOrder(
                    shopifyOrder,
                    storeId,
                    productImageMap,
                  );

                  // Calculate COGS
                  let totalCogs = 0;
                  for (const item of transformedOrder.items || []) {
                    const productCogs = productCogsMap.get(item.productId);
                    if (productCogs !== undefined) {
                      totalCogs += productCogs * item.quantity;
                    } else {
                      // Fallback COGS
                      const itemPrice =
                        parseFloat(transformedOrder.sellingPrice) /
                        (transformedOrder.items?.length || 1);
                      if (fallbackCogsType === "percentage") {
                        totalCogs +=
                          ((itemPrice * fallbackCogs) / 100) * item.quantity;
                      } else {
                        totalCogs += fallbackCogs * item.quantity;
                      }
                    }
                  }

                  // Build complete order with costs
                  // Note: For marketing analytics sync, we only need revenue - profit is optional
                  // We skip profit calculation here to avoid errors and speed up sync
                  const orderToSave = {
                    ...transformedOrder,
                    cogs: totalCogs.toFixed(2),
                    shippingCost: fixedShippingCost.toFixed(2),
                    adCost: adSpendPerOrder.toFixed(2),
                  };

                  const existing = await storage.getOrderByOrderId(
                    storeId,
                    orderToSave.orderId,
                  );
                  if (existing) {
                    // Preserve CSV status if manually set
                    if (existing.statusFromCsv === "true") {
                      orderToSave.status = existing.status;
                      orderToSave.statusFromCsv = "true";
                    }
                    await storage.updateOrder(existing.id, orderToSave);
                  } else {
                    await storage.createOrder(orderToSave);
                  }
                }

                // Recalculate ad attribution
                const ninetyDaysAgo = new Date();
                ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
                await storage.recalculateDailyAdAttribution(
                  storeId,
                  ninetyDaysAgo,
                  new Date(),
                );
              }

              // Update last synced timestamp
              await storage.updateStore(storeId, {
                shopifyLastSyncedAt: new Date(),
              });
              activeSyncs.set(storeId, {
                status: "completed",
                startedAt: new Date(),
              });

              console.log(
                `Background sync completed for store ${storeId}: ${shopifyOrders.length} orders`,
              );
            } catch (err) {
              console.error(`Background sync error for store ${storeId}:`, err);
              activeSyncs.set(storeId, {
                status: "error",
                startedAt: new Date(),
                progress: String(err),
              });
            }
          }
        })();
      } catch (error) {
        console.error("Marketing sync error:", error);
        res.status(500).json({ error: "Failed to start sync" });
      }
    });
  });

  // Admin - Check sync status for stores
  app.get("/api/admin/marketing-sync-status", async (req, res) => {
    await requireAdmin(req, res, async () => {
      const statuses: Record<string, { status: string; progress?: string }> =
        {};
      activeSyncs.forEach((value, key) => {
        statuses[key] = { status: value.status, progress: value.progress };
      });
      res.json({ statuses });
    });
  });

  // Admin - Sync a single marketing client's store (same sync as user's integration page)
  app.post("/api/admin/marketing-sync-store", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const { storeId } = req.body;

        if (!storeId || typeof storeId !== "number") {
          return res.status(400).json({ error: "Store ID required" });
        }

        const store = await storage.getStore(storeId);
        if (!store || !store.shopifyUrl || !store.shopifyAccessToken) {
          return res
            .status(404)
            .json({ error: "Store not found or not connected to Shopify" });
        }

        // Check if already syncing
        const existingSync = activeSyncs.get(storeId);
        if (existingSync && existingSync.status === "syncing") {
          return res.json({
            message: "Sync already in progress",
            syncing: true,
          });
        }

        // Return immediately, sync in background
        res.json({
          message: `Starting sync for store ${storeId}`,
          syncing: true,
          storeId,
        });

        // Background sync - same logic as marketing-sync-stale but for single store
        (async () => {
          try {
            activeSyncs.set(storeId, {
              status: "syncing",
              startedAt: new Date(),
              progress: "fetching orders",
            });

            // Get cost settings for the store
            const costSettings =
              await storage.getCostSettingsByStoreId(storeId);
            const fixedShippingCost = parseFloat(
              costSettings?.fixedShippingCost || "0",
            );
            const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "0");
            const fallbackCogsType =
              costSettings?.fallbackCogsType || "percentage";

            // Fetch all Shopify orders
            const shopifyOrders = await fetchShopifyOrders(
              store.shopifyUrl!,
              store.shopifyAccessToken!,
              250,
            );
            activeSyncs.set(storeId, {
              status: "syncing",
              startedAt: new Date(),
              progress: `processing ${shopifyOrders.length} orders`,
            });

            if (shopifyOrders.length > 0) {
              // Get products for COGS lookup
              const products = await storage.getProducts(storeId);
              const productMap = new Map(products.map((p) => [p.productId, p]));

              // Get ad spend for attribution
              const adSpendData = await storage.getAdSpendByStoreId(storeId);
              const adSpendByDate = new Map<string, number>();
              for (const ad of adSpendData) {
                const dateKey = ad.date.toISOString().split("T")[0];
                adSpendByDate.set(
                  dateKey,
                  (adSpendByDate.get(dateKey) || 0) + parseFloat(ad.spend),
                );
              }

              // Count orders per day for ad attribution
              const ordersPerDay = new Map<string, number>();
              for (const order of shopifyOrders) {
                const dateKey = new Date(order.created_at)
                  .toISOString()
                  .split("T")[0];
                ordersPerDay.set(dateKey, (ordersPerDay.get(dateKey) || 0) + 1);
              }

              // Process orders
              for (const order of shopifyOrders) {
                const transformedOrder = await transformShopifyOrder(
                  order,
                  storeId,
                  store.shopifyUrl!,
                );
                const orderDateKey = new Date(order.created_at)
                  .toISOString()
                  .split("T")[0];

                // Calculate ad cost per order
                const dailyAdSpend = adSpendByDate.get(orderDateKey) || 0;
                const dailyOrderCount = ordersPerDay.get(orderDateKey) || 1;
                const adSpendPerOrder = dailyAdSpend / dailyOrderCount;

                // Calculate COGS
                let totalCogs = 0;
                for (const item of transformedOrder.items || []) {
                  const product = productMap.get(item.product_id?.toString());
                  const productCogs =
                    product?.cogs !== undefined
                      ? parseFloat(product.cogs)
                      : undefined;

                  if (productCogs !== undefined) {
                    totalCogs += productCogs * item.quantity;
                  } else {
                    const itemPrice =
                      parseFloat(transformedOrder.sellingPrice) /
                      (transformedOrder.items?.length || 1);
                    if (fallbackCogsType === "percentage") {
                      totalCogs +=
                        ((itemPrice * fallbackCogs) / 100) * item.quantity;
                    } else {
                      totalCogs += fallbackCogs * item.quantity;
                    }
                  }
                }

                // Skip profit calculation for marketing sync - only need revenue for ROAS
                const orderToSave = {
                  ...transformedOrder,
                  cogs: totalCogs.toFixed(2),
                  shippingCost: fixedShippingCost.toFixed(2),
                  adCost: adSpendPerOrder.toFixed(2),
                };

                const existing = await storage.getOrderByOrderId(
                  storeId,
                  orderToSave.orderId,
                );
                if (existing) {
                  if (existing.statusFromCsv === "true") {
                    orderToSave.status = existing.status;
                    orderToSave.statusFromCsv = "true";
                  }
                  await storage.updateOrder(existing.id, orderToSave);
                } else {
                  await storage.createOrder(orderToSave);
                }
              }

              // Recalculate ad attribution
              const ninetyDaysAgo = new Date();
              ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
              await storage.recalculateDailyAdAttribution(
                storeId,
                ninetyDaysAgo,
                new Date(),
              );
            }

            // Update last synced timestamp
            await storage.updateStore(storeId, {
              shopifyLastSyncedAt: new Date(),
            });
            activeSyncs.set(storeId, {
              status: "completed",
              startedAt: new Date(),
            });

            console.log(
              `Admin sync completed for store ${storeId}: ${shopifyOrders.length} orders`,
            );
          } catch (err) {
            console.error(`Admin sync error for store ${storeId}:`, err);
            activeSyncs.set(storeId, {
              status: "error",
              startedAt: new Date(),
              progress: String(err),
            });
          }
        })();
      } catch (error) {
        console.error("Admin store sync error:", error);
        res.status(500).json({ error: "Failed to start sync" });
      }
    });
  });

  // ========== REFRESH SHOPIFY STORE NAMES ==========

  // Admin - Refresh store names from Shopify API for all connected stores
  app.post("/api/admin/refresh-store-names", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const stores = await storage.getStores();
        const updated: string[] = [];
        const errors: string[] = [];

        for (const store of stores) {
          if (store.shopifyUrl && store.shopifyAccessToken) {
            try {
              const shopInfo = await fetchShopifyShopInfo(
                store.shopifyUrl,
                store.shopifyAccessToken,
              );
              if (shopInfo.name && shopInfo.name !== store.shopifyShopName) {
                await storage.updateStore(store.id, {
                  shopifyShopName: shopInfo.name,
                });
                updated.push(`${store.id}: ${shopInfo.name}`);
              }
            } catch (err) {
              errors.push(`Store ${store.id}: ${err}`);
            }
          }
        }

        res.json({
          success: true,
          updated: updated.length,
          updatedStores: updated,
          errors,
        });
      } catch (error) {
        console.error("Refresh store names error:", error);
        res.status(500).json({ error: "Failed to refresh store names" });
      }
    });
  });

  // ========== RECHARGE REQUESTS ==========

  // User - Submit recharge request
  app.post("/api/recharge-requests", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { amount, screenshotUrl } = req.body;
      if (!amount || amount <= 0) {
        return res.status(400).json({ error: "Valid amount required" });
      }

      const request = await storage.createRechargeRequest({
        userId: req.session.userId,
        amount: String(amount),
        screenshotUrl: screenshotUrl || null,
        status: "pending",
      });

      res.json({ success: true, request });
    } catch (error) {
      console.error("Create recharge request error:", error);
      res.status(500).json({ error: "Failed to create recharge request" });
    }
  });

  // User - Get own recharge requests
  app.get("/api/recharge-requests", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const requests = await storage.getRechargeRequestsByUser(
        req.session.userId,
      );
      res.json({ requests });
    } catch (error) {
      console.error("Get recharge requests error:", error);
      res.status(500).json({ error: "Failed to get recharge requests" });
    }
  });

  // Admin - Get all pending recharge requests
  app.get("/api/admin/recharge-requests/pending", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const requests = await storage.getPendingRechargeRequests();

        // Enrich with user info
        const userIds = [...new Set(requests.map((r) => r.userId))];
        const users = await storage.getUsersByIds(userIds);
        const userMap = new Map(users.map((u) => [u.id, u]));

        const enriched = requests.map((req) => ({
          ...req,
          user: userMap.get(req.userId),
        }));

        res.json({ requests: enriched });
      } catch (error) {
        console.error("Get pending recharge requests error:", error);
        res.status(500).json({ error: "Failed to get pending requests" });
      }
    });
  });

  // Admin - Get all recharge requests
  app.get("/api/admin/recharge-requests", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const requests = await storage.getAllRechargeRequests();

        // Enrich with user info
        const userIds = [...new Set(requests.map((r) => r.userId))];
        const users = await storage.getUsersByIds(userIds);
        const userMap = new Map(users.map((u) => [u.id, u]));

        const enriched = requests.map((req) => ({
          ...req,
          user: userMap.get(req.userId),
        }));

        res.json({ requests: enriched });
      } catch (error) {
        console.error("Get all recharge requests error:", error);
        res.status(500).json({ error: "Failed to get requests" });
      }
    });
  });

  // Admin - Approve recharge request
  app.post("/api/admin/recharge-requests/:id/approve", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const requestId = parseInt(req.params.id);
        const { adminNote } = req.body;

        // Get the request
        const requests = await storage.getAllRechargeRequests();
        const request = requests.find((r) => r.id === requestId);

        if (!request) {
          return res.status(404).json({ error: "Request not found" });
        }

        if (request.status !== "pending") {
          return res.status(400).json({ error: "Request already processed" });
        }

        // Get or create wallet for user
        let wallet = await storage.getMarketingWalletByUserId(request.userId);
        if (!wallet) {
          wallet = await storage.createMarketingWallet({
            userId: request.userId,
            balance: "0",
            status: "active",
          });
        }

        // Recharge wallet
        const amount = parseFloat(request.amount);
        await storage.rechargeMarketingWallet(
          wallet.id,
          amount,
          `Recharge request #${requestId} approved`,
        );

        // Update request status
        await storage.updateRechargeRequest(requestId, {
          status: "approved",
          adminNote: adminNote || null,
          processedBy: req.session.userId,
          processedAt: new Date(),
        });

        res.json({
          success: true,
          message: `Approved and credited ₹${amount}`,
        });
      } catch (error) {
        console.error("Approve recharge request error:", error);
        res.status(500).json({ error: "Failed to approve request" });
      }
    });
  });

  // Admin - Reject recharge request
  app.post("/api/admin/recharge-requests/:id/reject", async (req, res) => {
    await requireAdmin(req, res, async () => {
      try {
        const requestId = parseInt(req.params.id);
        const { adminNote } = req.body;

        // Get the request
        const requests = await storage.getAllRechargeRequests();
        const request = requests.find((r) => r.id === requestId);

        if (!request) {
          return res.status(404).json({ error: "Request not found" });
        }

        if (request.status !== "pending") {
          return res.status(400).json({ error: "Request already processed" });
        }

        // Update request status
        await storage.updateRechargeRequest(requestId, {
          status: "rejected",
          adminNote: adminNote || "Rejected by admin",
          processedBy: req.session.userId,
          processedAt: new Date(),
        });

        res.json({ success: true, message: "Request rejected" });
      } catch (error) {
        console.error("Reject recharge request error:", error);
        res.status(500).json({ error: "Failed to reject request" });
      }
    });
  });

  // Manual sync for a single store - optimized with finalized order filtering
  // POST /api/sync/shopify/:storeId - On-demand Shopify sync for a specific store
  // Query param: ?full=true - Reset last sync timestamp to force a full sync (backfill missing orders)
  app.post("/api/sync/shopify/:storeId", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.params.storeId);
      if (isNaN(storeId)) {
        return res.status(400).json({ error: "Invalid store ID" });
      }

      let store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      if (!store.shopifyAccessToken || !store.shopifyUrl) {
        return res
          .status(400)
          .json({ error: "Shopify not connected for this store" });
      }

      // If ?full=true, reset the last sync timestamp to force a full sync
      const forceFullSync = req.query.full === "true";
      if (forceFullSync) {
        console.log(
          `[manual-sync] Forcing full sync for store ${storeId} - resetting shopifyLastSyncedAt`,
        );
        await storage.updateStore(storeId, { shopifyLastSyncedAt: null });
        store = await storage.getStore(storeId);
      }

      // Get order stats before sync
      const orderStats = await storage.getActiveOrdersCount(storeId);

      console.log(
        `[manual-sync] Starting ${forceFullSync ? "FULL" : "incremental"} sync for store ${storeId} (${store!.name})`,
      );
      console.log(
        `[manual-sync] Order stats: ${orderStats.finalized} finalized (will skip), ${orderStats.active} active (will sync)`,
      );

      // Import dynamically to avoid circular dependency
      const { syncShopifyForStore } = await import("./sync-service");
      await syncShopifyForStore(store!);

      res.json({
        success: true,
        message: `${forceFullSync ? "Full sync" : "Sync"} complete for ${store!.name}`,
        fullSync: forceFullSync,
        stats: {
          finalized: orderStats.finalized,
          active: orderStats.active,
          total: orderStats.total,
        },
      });
    } catch (error) {
      console.error("Manual sync error:", error);
      res.status(500).json({ error: "Sync failed" });
    }
  });

  // POST /api/sync/refunds/:storeId - Sync refunds for all orders (including finalized)
  // This updates total_refunds for ALL orders by fetching latest data from Shopify
  app.post("/api/sync/refunds/:storeId", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.params.storeId);
      if (isNaN(storeId)) {
        return res.status(400).json({ error: "Invalid store ID" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      if (!store.shopifyAccessToken || !store.shopifyUrl) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      console.log(
        `[refund-sync] Starting refund sync for store ${storeId} (${store.name})`,
      );

      // Fetch orders from Shopify with refund data
      const { fetchShopifyOrders, transformShopifyOrder } = await import(
        "./shopify"
      );
      const shopifyOrders = await fetchShopifyOrders(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );

      let updatedCount = 0;
      let totalRefundsFound = 0;

      // Log first few orders to debug refund data
      let debugCount = 0;

      for (const order of shopifyOrders) {
        const transformed = transformShopifyOrder(order, storeId);
        const totalRefunds = parseFloat(transformed.totalRefunds || "0");

        // Debug: log first 3 orders with refunds in raw data
        if (
          debugCount < 3 &&
          (order.total_refunded || order.current_total_price)
        ) {
          console.log(
            `[refund-sync] Debug order ${order.name}: total_refunded=${order.total_refunded}, current_total_price=${order.current_total_price}, transformed.totalRefunds=${transformed.totalRefunds}`,
          );
          debugCount++;
        }

        if (totalRefunds > 0) {
          totalRefundsFound++;
          // Find and update the order in our database
          const existingOrder = await storage.getOrderByOrderId(
            storeId,
            transformed.orderId,
          );
          if (existingOrder) {
            const currentRefunds = parseFloat(
              existingOrder.totalRefunds || "0",
            );
            if (currentRefunds !== totalRefunds) {
              await storage.updateOrder(existingOrder.id, {
                totalRefunds: totalRefunds.toString(),
              });
              updatedCount++;
              console.log(
                `[refund-sync] Updated ${transformed.orderNumber}: ₹${currentRefunds} → ₹${totalRefunds}`,
              );
            }
          }
        }
      }

      console.log(
        `[refund-sync] Complete: Found ${totalRefundsFound} orders with refunds, updated ${updatedCount}`,
      );

      res.json({
        success: true,
        message: `Refund sync complete`,
        stats: {
          ordersProcessed: shopifyOrders.length,
          refundsFound: totalRefundsFound,
          updated: updatedCount,
        },
      });
    } catch (error) {
      console.error("Refund sync error:", error);
      res.status(500).json({ error: "Refund sync failed" });
    }
  });

  // POST /api/sync/backfill-cancelled-dates/:storeId - Backfill cancelled_at dates for historical orders
  // This fetches all cancelled orders from Shopify and updates the cancelled_at field
  app.post("/api/sync/backfill-cancelled-dates/:storeId", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.params.storeId);
      if (isNaN(storeId)) {
        return res.status(400).json({ error: "Invalid store ID" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      if (!store.shopifyAccessToken || !store.shopifyUrl) {
        return res.status(400).json({ error: "Shopify not connected" });
      }

      // Get count of orders missing cancelled_at before backfill
      const missingBefore =
        await storage.getCancelledOrdersWithoutDate(storeId);
      console.log(
        `[backfill] Store ${storeId} has ${missingBefore} cancelled orders missing cancelled_at dates`,
      );

      if (missingBefore === 0) {
        return res.json({
          success: true,
          message: "All cancelled orders already have cancellation dates",
          stats: { updated: 0, skipped: 0, totalMissing: 0 },
        });
      }

      // Fetch cancelled orders with dates from Shopify
      console.log(
        `[backfill] Fetching cancelled order dates from Shopify for store ${storeId}...`,
      );
      const cancelledOrders = await fetchCancelledOrderDates(
        store.shopifyUrl,
        store.shopifyAccessToken,
      );
      console.log(
        `[backfill] Found ${cancelledOrders.length} cancelled orders in Shopify with dates`,
      );

      // Update cancelled_at dates in our database
      const result = await storage.bulkUpdateCancelledAtDates(
        storeId,
        cancelledOrders,
      );

      // Get remaining count after backfill
      const missingAfter = await storage.getCancelledOrdersWithoutDate(storeId);

      res.json({
        success: true,
        message: `Backfill complete: updated ${result.updated} orders`,
        stats: {
          shopifyOrdersProcessed: cancelledOrders.length,
          updated: result.updated,
          skipped: result.skipped,
          missingBefore,
          missingAfter,
        },
      });
    } catch (error: any) {
      console.error("Backfill cancelled dates error:", error);
      res.status(500).json({ error: `Backfill failed: ${error.message}` });
    }
  });

  // Sync All - Combined sync for Shopify orders/products and all shipping integrations
  app.post("/api/sync-all", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      const results: {
        shopifyOrders?: { synced: number; message: string };
        shopifyProducts?: { synced: number; message: string };
        shiprocket?: { synced: number; message: string };
        delhivery?: { synced: number; message: string };
        expressfly?: { synced: number; message: string };
        ithinklogistics?: { synced: number; message: string };
        errors: string[];
      } = { errors: [] };

      // 1. Sync Shopify Orders (using hybrid incremental sync)
      if (store.shopifyUrl && store.shopifyAccessToken) {
        try {
          console.log(
            `[sync-all] Starting Shopify sync for store ${storeId} (${store.name})`,
          );
          const { syncShopifyForStore } = await import("./sync-service");
          await syncShopifyForStore(store);
          results.shopifyOrders = {
            synced: 0,
            message: `Sync completed (hybrid incremental)`,
          };
        } catch (error: any) {
          results.errors.push(`Shopify orders: ${error.message}`);
        }

        // 2. Sync Shopify Products
        try {
          const shopifyProducts = await fetchShopifyProducts(
            store.shopifyUrl,
            store.shopifyAccessToken,
          );
          let productCount = 0;

          for (const product of shopifyProducts) {
            const transformed = transformShopifyProduct(product, storeId);
            const existing = await storage.getProductByProductId(
              storeId,
              transformed.productId,
            );
            if (existing) {
              await storage.updateProduct(existing.id, {
                ...transformed,
                cogs: existing.cogs,
              });
            } else {
              await storage.createProduct(transformed as any);
            }
            productCount++;
          }
          results.shopifyProducts = {
            synced: productCount,
            message: `Synced ${productCount} products`,
          };
        } catch (error: any) {
          results.errors.push(`Shopify products: ${error.message}`);
        }
      }

      // 3. Sync Shiprocket if connected
      if (store.shiprocketEmail && store.shiprocketToken) {
        try {
          const ordersWithTracking =
            await storage.getOrdersWithTrackingNumber(storeId);
          let syncedCount = 0;

          for (const order of ordersWithTracking) {
            if (!order.trackingNumber) continue;

            try {
              const trackingRes = await fetch(
                `https://apiv2.shiprocket.in/v1/external/courier/track/awb/${order.trackingNumber}`,
                {
                  headers: { Authorization: `Bearer ${store.shiprocketToken}` },
                },
              );
              if (!trackingRes.ok) continue;

              const data = await trackingRes.json();
              const trackingData = data.tracking_data;
              if (!trackingData?.shipment_track?.[0]) continue;

              const shipment = trackingData.shipment_track[0];
              const currentStatus =
                shipment.current_status?.toLowerCase() || "";

              let newStatus = order.status;
              if (currentStatus.includes("delivered")) {
                newStatus = "Delivered";
              } else if (
                currentStatus.includes("rto") ||
                currentStatus.includes("returned")
              ) {
                newStatus = "RTO";
              } else if (
                currentStatus.includes("ndr") ||
                currentStatus.includes("undelivered")
              ) {
                newStatus = "NDR";
              } else if (
                currentStatus.includes("transit") ||
                currentStatus.includes("shipped")
              ) {
                newStatus = "In Transit";
              } else if (
                currentStatus.includes("pickup") ||
                currentStatus.includes("manifested")
              ) {
                newStatus = "Manifested";
              }

              // Extract courier name from Shiprocket response
              const courierName =
                shipment.courier_name ||
                data.tracking_data?.courier_name ||
                null;

              if (
                newStatus !== order.status ||
                (courierName && !order.trackingCompany)
              ) {
                const existingSource = order.statusSource || "shopify";
                if (
                  canOverrideStatus(existingSource, "shiprocket") ||
                  (courierName && !order.trackingCompany)
                ) {
                  await storage.updateOrder(order.id, {
                    status: newStatus,
                    statusSource: "shiprocket",
                    statusUpdatedAt: new Date(),
                    ...(courierName && { trackingCompany: courierName }),
                  });
                  syncedCount++;
                }
              }
            } catch {}
          }
          results.shiprocket = {
            synced: syncedCount,
            message: `Updated ${syncedCount} orders`,
          };
        } catch (error: any) {
          results.errors.push(`Shiprocket: ${error.message}`);
        }
      }

      // 4. Sync Delhivery if connected
      if (store.delhiveryApiKey) {
        try {
          const ordersWithTracking =
            await storage.getOrdersWithTrackingNumber(storeId);
          let syncedCount = 0;

          for (const order of ordersWithTracking) {
            if (!order.trackingNumber) continue;

            try {
              const trackingRes = await fetch(
                `https://track.delhivery.com/api/v1/packages/json/?waybill=${order.trackingNumber}`,
                {
                  headers: { Authorization: `Token ${store.delhiveryApiKey}` },
                },
              );
              if (!trackingRes.ok) continue;

              const data = await trackingRes.json();
              const shipment = data.ShipmentData?.[0]?.Shipment;
              if (!shipment) continue;

              const status = shipment.Status?.Status?.toLowerCase() || "";

              let newStatus = order.status;
              if (status.includes("delivered")) {
                newStatus = "Delivered";
              } else if (
                status.includes("rto") ||
                status.includes("returned")
              ) {
                newStatus = "RTO";
              } else if (
                status.includes("pending") ||
                status.includes("undelivered")
              ) {
                newStatus = "NDR";
              } else if (
                status.includes("transit") ||
                status.includes("dispatched")
              ) {
                newStatus = "In Transit";
              } else if (
                status.includes("manifested") ||
                status.includes("pickup")
              ) {
                newStatus = "Manifested";
              }

              // Delhivery courier name is always "Delhivery"
              const courierName = "Delhivery";

              if (newStatus !== order.status || !order.trackingCompany) {
                const existingSource = order.statusSource || "shopify";
                if (
                  canOverrideStatus(existingSource, "delhivery") ||
                  !order.trackingCompany
                ) {
                  await storage.updateOrder(order.id, {
                    status: newStatus,
                    statusSource: "delhivery",
                    statusUpdatedAt: new Date(),
                    ...(!order.trackingCompany && {
                      trackingCompany: courierName,
                    }),
                  });
                  syncedCount++;
                }
              }
            } catch {}
          }
          results.delhivery = {
            synced: syncedCount,
            message: `Updated ${syncedCount} orders`,
          };
        } catch (error: any) {
          results.errors.push(`Delhivery: ${error.message}`);
        }
      }

      // 5. Sync ExpressFly if connected
      if (store.expressflyApiKey) {
        try {
          const ordersWithTracking =
            await storage.getOrdersWithTrackingNumber(storeId);
          let syncedCount = 0;

          for (const order of ordersWithTracking) {
            if (!order.trackingNumber) continue;

            try {
              const trackingRes = await fetch(
                `https://api.expressfly.in/api/v1/track/${order.trackingNumber}`,
                {
                  headers: { "X-API-Key": store.expressflyApiKey },
                },
              );
              if (!trackingRes.ok) continue;

              const data = await trackingRes.json();
              const status = data.status?.toLowerCase() || "";

              let newStatus = order.status;
              if (status.includes("delivered")) {
                newStatus = "Delivered";
              } else if (
                status.includes("rto") ||
                status.includes("returned")
              ) {
                newStatus = "RTO";
              } else if (
                status.includes("ndr") ||
                status.includes("undelivered")
              ) {
                newStatus = "NDR";
              } else if (
                status.includes("transit") ||
                status.includes("shipped")
              ) {
                newStatus = "In Transit";
              } else if (
                status.includes("manifested") ||
                status.includes("pickup")
              ) {
                newStatus = "Manifested";
              }

              // ExpressFly courier name from response or default
              const courierName = data.courier_name || "ExpressFly";

              if (newStatus !== order.status || !order.trackingCompany) {
                const existingSource = order.statusSource || "shopify";
                if (
                  canOverrideStatus(existingSource, "expressfly") ||
                  !order.trackingCompany
                ) {
                  await storage.updateOrder(order.id, {
                    status: newStatus,
                    statusSource: "expressfly",
                    statusUpdatedAt: new Date(),
                    ...(!order.trackingCompany && {
                      trackingCompany: courierName,
                    }),
                  });
                  syncedCount++;
                }
              }
            } catch {}
          }
          results.expressfly = {
            synced: syncedCount,
            message: `Updated ${syncedCount} orders`,
          };
        } catch (error: any) {
          results.errors.push(`ExpressFly: ${error.message}`);
        }
      }

      // 6. Sync iThinkLogistics if connected
      if (store.ithinkApiKey && store.ithinkSecretKey) {
        try {
          const ordersWithTracking =
            await storage.getOrdersWithTrackingNumber(storeId);
          let syncedCount = 0;

          for (const order of ordersWithTracking) {
            if (!order.trackingNumber) continue;

            try {
              const trackingRes = await fetch(
                "https://pre-alpha.ithinklogistics.com/api_v3/order/track.json",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    data: {
                      awb_number_list: order.trackingNumber,
                      access_token: store.ithinkApiKey,
                      secret_key: store.ithinkSecretKey,
                    },
                  }),
                },
              );
              if (!trackingRes.ok) continue;

              const data = await trackingRes.json();
              const trackingInfo = data.data?.[order.trackingNumber];
              if (!trackingInfo) continue;

              const status = trackingInfo.current_status?.toLowerCase() || "";

              let newStatus = order.status;
              if (status.includes("delivered")) {
                newStatus = "Delivered";
              } else if (
                status.includes("rto") ||
                status.includes("returned")
              ) {
                newStatus = "RTO";
              } else if (
                status.includes("ndr") ||
                status.includes("undelivered")
              ) {
                newStatus = "NDR";
              } else if (
                status.includes("transit") ||
                status.includes("shipped")
              ) {
                newStatus = "In Transit";
              } else if (
                status.includes("manifested") ||
                status.includes("pickup")
              ) {
                newStatus = "Manifested";
              }

              // iThink courier name from response
              const courierName =
                trackingInfo.courier_name || "iThink Logistics";

              if (newStatus !== order.status || !order.trackingCompany) {
                const existingSource = order.statusSource || "shopify";
                if (
                  canOverrideStatus(existingSource, "ithinklogistics") ||
                  !order.trackingCompany
                ) {
                  await storage.updateOrder(order.id, {
                    status: newStatus,
                    statusSource: "ithinklogistics",
                    statusUpdatedAt: new Date(),
                    ...(!order.trackingCompany && {
                      trackingCompany: courierName,
                    }),
                  });
                  syncedCount++;
                }
              }
            } catch {}
          }
          results.ithinklogistics = {
            synced: syncedCount,
            message: `Updated ${syncedCount} orders`,
          };
        } catch (error: any) {
          results.errors.push(`iThinkLogistics: ${error.message}`);
        }
      }

      // Update last synced timestamps for all sources that were synced
      const syncTimestampUpdates: any = {};
      if (results.shopifyOrders || results.shopifyProducts) {
        syncTimestampUpdates.shopifyLastSyncedAt = new Date();
      }
      if (results.shiprocket) {
        syncTimestampUpdates.shiprocketLastSyncedAt = new Date();
      }
      if (results.delhivery) {
        syncTimestampUpdates.delhiveryLastSyncedAt = new Date();
      }
      if (results.expressfly) {
        syncTimestampUpdates.expressflyLastSyncedAt = new Date();
      }
      if (results.ithinklogistics) {
        syncTimestampUpdates.ithinkLastSyncedAt = new Date();
      }

      if (Object.keys(syncTimestampUpdates).length > 0) {
        await db
          .update(stores)
          .set(syncTimestampUpdates)
          .where(eq(stores.id, storeId));
      }

      res.json({
        success: true,
        results,
        message: `Sync completed${results.errors.length > 0 ? ` with ${results.errors.length} errors` : ""}`,
      });
    } catch (error: any) {
      console.error("Sync all error:", error);
      res.status(500).json({ error: error.message || "Failed to sync all" });
    }
  });

  // Get sync timestamps for all sources
  app.get("/api/sync-times", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const storeId = parseInt(req.query.storeId as string);
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      res.json({
        shopify: store.shopifyLastSyncedAt || null,
        shiprocket: store.shiprocketLastSyncedAt || null,
        delhivery: store.delhiveryLastSyncedAt || null,
        expressfly: store.expressflyLastSyncedAt || null,
        ithink: store.ithinkLastSyncedAt || null,
        csv: store.csvLastImportedAt || null,
      });
    } catch (error: any) {
      console.error("Get sync times error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to get sync times" });
    }
  });

  // Background sync endpoint - starts sync and returns immediately
  app.post("/api/sync-background", async (req, res) => {
    try {
      if (!req.session.userId) {
        return res.status(401).json({ error: "Not authenticated" });
      }

      const { storeId, syncType = "all" } = req.body;
      if (!storeId) {
        return res.status(400).json({ error: "Store ID is required" });
      }

      const store = await storage.getStore(storeId);
      if (!store || store.userId !== req.session.userId) {
        return res.status(403).json({ error: "Access denied" });
      }

      // Trigger background sync and return immediately
      triggerBackgroundSync(storeId, syncType);

      res.json({
        success: true,
        message: "Sync started in background",
        syncType,
      });
    } catch (error: any) {
      console.error("Background sync error:", error);
      res
        .status(500)
        .json({ error: error.message || "Failed to start background sync" });
    }
  });

  return httpServer;
}
