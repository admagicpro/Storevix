import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, desc, and, like, or, gte, lte, lt, sql as drizzleSql, inArray } from "drizzle-orm";
import * as schema from "@shared/schema";
import * as bcrypt from "bcryptjs";
import type {
  User,
  InsertUser,
  Store,
  InsertStore,
  Product,
  InsertProduct,
  Order,
  InsertOrder,
  UpdateOrder,
  CostSettings,
  InsertCostSettings,
  UpdateCostSettings,
  PackingLog,
  InsertPackingLog,
  CsvMapping,
  InsertCsvMapping,
  AdSpend,
  InsertAdSpend,
  MetaConnection,
  InsertMetaConnection,
  UpdateMetaConnection,
  AdSpendMonthly,
  InsertAdSpendMonthly,
  OtpCode,
  InsertOtpCode,
  Coupon,
  InsertCoupon,
  PlatformPricing,
  InsertPlatformPricing,
  UpdatePlatformPricing,
  UserDiscount,
  InsertUserDiscount,
  MarketingWallet,
  InsertMarketingWallet,
  WalletTransaction,
  InsertWalletTransaction,
  RevenueSlab,
  InsertRevenueSlab,
  UserSlabOverride,
  InsertUserSlabOverride,
  DailyBillingLog,
  InsertDailyBillingLog,
  MonthlyBillingReconciliation,
  InsertMonthlyReconciliation,
} from "@shared/schema";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql, { schema });

export interface OrderKPIs {
  totalOrders: number;
  deliveredCount: number;
  rtoCount: number;
  lostCount: number;
  cancelledCount: number;
  inTransitCount: number;
  ndrCount: number;
  createdCount: number;
  manifestedCount: number;
  grossSales: number;
  netRevenue: number;
  deliveredRevenue: number;
  deliveredProfit: number;
  rtoLoss: number;
  lostLoss: number;
  totalLoss: number;
  netProfit: number;
  totalCogs: number;
  totalShipping: number;
  totalAdCost: number;
  pipelineInvestment: number;
  unutilizedCosts: number;
  inventoryStuckInCycle: number;
  deliveryRate: number;
  aov: number;
  daysInRange: number;
  cancelledRevenue: number;
  totalDiscounts: number;
  totalRefunds: number;
  totalTax: number;
}

export interface PaginationOptions {
  page: number;
  limit: number;
  status?: string;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedOrders {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  getUsersByIds(ids: string[]): Promise<User[]>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser, password?: string): Promise<User>;
  createUserWithEmail(email: string): Promise<User>;
  completeTour(userId: string): Promise<void>;
  updateUserPlan(userId: string, plan: string, trialEndsAt?: Date): Promise<void>;
  activateTrial(userId: string, trialEndsAt: Date): Promise<boolean>;
  incrementOrderCount(userId: string): Promise<number>;
  incrementOrderCountBy(userId: string, count: number): Promise<number>;
  resetMonthlyOrderCount(userId: string): Promise<void>;
  getUserOrderLimit(plan: string): number | null;
  isUserOnTrial(user: User): boolean;
  getEffectivePlan(user: User): string;
  canCreateOrder(user: User, currentOrderCount: number): { allowed: boolean; reason?: string; warning?: string };
  getUsageStatus(user: User): { plan: string; orderCount: number; orderLimit: number | null; usagePercent: number; status: 'normal' | 'warning' | 'soft_limit' | 'hard_limit'; resetDate: Date; needsReset: boolean };
  checkAndResetMonthlyCount(userId: string): Promise<void>;
  updateUserPassword(userId: string, hashedPassword: string): Promise<void>;
  updateUserTokenPermission(userId: string, canUseTokenConnection: boolean): Promise<User | undefined>;
  deleteUser(userId: string): Promise<void>;

  // OTP Codes
  createOtpCode(email: string, code: string, expiresAt: Date): Promise<OtpCode>;
  getValidOtpCode(email: string, code: string): Promise<OtpCode | undefined>;
  markOtpAsUsed(id: number): Promise<void>;
  deleteExpiredOtpCodes(): Promise<void>;

  // Stores
  getStore(id: number): Promise<Store | undefined>;
  getStoreByUserId(userId: string): Promise<Store | undefined>;
  getStoresByUserIds(userIds: string[]): Promise<Store[]>;
  getStoresByUserId(userId: string): Promise<Store[]>;
  getStoresByIds(storeIds: number[]): Promise<Store[]>;
  getStores(): Promise<Store[]>;
  createStore(store: InsertStore): Promise<Store>;
  getDefaultStore(): Promise<Store | undefined>;
  setActiveStore(userId: string, storeId: number): Promise<void>;
  getActiveStoreId(userId: string): Promise<number | null>;

  // Products
  getProducts(storeId: number): Promise<Product[]>;
  getProductCogsMap(storeId: number): Promise<Map<string, string>>;
  getProduct(id: number): Promise<Product | undefined>;
  getProductByProductId(storeId: number, productId: string): Promise<Product | undefined>;
  getProductsWithoutCogs(storeId: number): Promise<Product[]>;
  getProductOrderCounts(storeId: number, days?: number): Promise<Map<string, number>>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product | undefined>;
  bulkCreateProducts(products: InsertProduct[]): Promise<Product[]>;

  // Orders
  getOrders(storeId: number): Promise<Order[]>;
  getOrdersByDateRange(storeId: number, startDate: Date, endDate: Date): Promise<Order[]>;
  getOrdersWithTrackingNumber(storeId: number): Promise<Order[]>;
  getOrder(id: number): Promise<Order | undefined>;
  getOrderByOrderId(storeId: number, orderId: string): Promise<Order | undefined>;
  getOrderByOrderNumberOrTracking(storeId: number, searchTerm: string): Promise<Order | undefined>;
  getOrdersByPattern(orderNumberPattern: string): Promise<Order[]>;
  getOrdersByAWB(awb: string): Promise<Order[]>;
  getFinalizedOrderIds(storeId: number): Promise<Set<string>>;
  getActiveOrdersCount(storeId: number): Promise<{ active: number; finalized: number; total: number }>;
  getLatestOrderTimestamp(storeId: number): Promise<Date | null>;
  getEarliestOrderTimestamp(storeId: number): Promise<Date | null>;
  getOrderSequenceStats(storeId: number): Promise<{ minOrderNum: number; maxOrderNum: number; actualCount: number } | null>;
  getMissingOrderNumbers(storeId: number, limit?: number): Promise<number[]>;
  createOrder(order: InsertOrder): Promise<Order>;
  updateOrder(id: number, order: UpdateOrder): Promise<Order | undefined>;
  bulkUpdateOrderStatus(updates: Array<{ orderId: string; status: string; storeId: number }>): Promise<void>;
  autoFinalizeOldOrders(ageDays?: number): Promise<{ finalized: number; byStatus: Record<string, number> }>;
  deleteDemoOrders(storeId: number): Promise<number>;
  deleteDemoProducts(storeId: number): Promise<number>;
  getOrderKPIsSQL(storeId: number, startDate?: Date, endDate?: Date): Promise<OrderKPIs>;
  getOrdersPaginated(storeId: number, options: PaginationOptions): Promise<PaginatedOrders>;
  getRefundsByCancellationRange(storeId: number, startDateStr: string, endDateStr: string): Promise<{ totalRefunds: number; count: number; orderIds: string[] }>;
  getCancelledRevenueByCancellationDate(storeId: number, startDateStr: string, endDateStr: string): Promise<{ netReturns: number; taxesReturned: number; totalReturns: number }>;

  // Cost Settings
  getCostSettings(storeId: number): Promise<CostSettings | undefined>;
  createCostSettings(settings: InsertCostSettings): Promise<CostSettings>;
  updateCostSettings(storeId: number, settings: UpdateCostSettings): Promise<CostSettings | undefined>;

  // Packing Logs
  getPackingLogs(orderId: number): Promise<PackingLog[]>;
  createPackingLog(log: InsertPackingLog): Promise<PackingLog>;

  // CSV Mappings
  getCsvMappings(storeId: number): Promise<CsvMapping[]>;
  createCsvMapping(mapping: InsertCsvMapping): Promise<CsvMapping>;

  // Ad Spend
  getAdSpend(storeId: number, startDate: Date, endDate: Date): Promise<AdSpend[]>;
  getTotalAdSpend(storeId: number, startDate: Date, endDate: Date): Promise<number>;
  createAdSpend(adSpend: InsertAdSpend): Promise<AdSpend>;
  upsertAdSpend(adSpend: InsertAdSpend): Promise<AdSpend>;
  deleteAdSpendByDateRange(storeId: number, startDate: Date, endDate: Date): Promise<void>;
  deleteAdSpendBySource(storeId: number, source: string): Promise<void>;
  deleteAdSpendByAccountId(storeId: number, adAccountId: string): Promise<void>;
  
  // Daily Ad Attribution
  recalculateDailyAdAttribution(storeId: number, startDate: Date, endDate: Date): Promise<{ ordersUpdated: number; datesProcessed: number }>;
  getDailyMetaSpend(storeId: number, date: Date): Promise<number>;

  // Meta Connections (supports multiple ad accounts per store)
  getMetaConnection(storeId: number): Promise<MetaConnection | undefined>;
  getMetaConnections(storeId: number): Promise<MetaConnection[]>;
  getMetaConnectionByAdAccount(storeId: number, adAccountId: string): Promise<MetaConnection | undefined>;
  createMetaConnection(connection: InsertMetaConnection): Promise<MetaConnection>;
  updateMetaConnection(storeId: number, connection: UpdateMetaConnection): Promise<MetaConnection | undefined>;
  updateMetaConnectionByAdAccount(storeId: number, adAccountId: string, connection: UpdateMetaConnection): Promise<MetaConnection | undefined>;
  deleteMetaConnection(storeId: number): Promise<void>;
  deleteMetaConnectionByAdAccount(storeId: number, adAccountId: string): Promise<void>;

  // Monthly Ad Spend Aggregation
  getAdSpendMonthly(storeId: number, monthStart: Date): Promise<AdSpendMonthly | undefined>;
  upsertAdSpendMonthly(data: InsertAdSpendMonthly): Promise<AdSpendMonthly>;
  getAdCostForOrderDate(storeId: number, orderDate: Date, fallbackAdCost: number): Promise<number>;
  computeMonthlyAdSpend(storeId: number): Promise<void>;

  // Admin - Coupons
  getCoupons(): Promise<Coupon[]>;
  getCoupon(id: number): Promise<Coupon | undefined>;
  getCouponByCode(code: string): Promise<Coupon | undefined>;
  createCoupon(coupon: InsertCoupon): Promise<Coupon>;
  updateCoupon(id: number, updates: Partial<InsertCoupon>): Promise<Coupon | undefined>;
  deleteCoupon(id: number): Promise<void>;
  incrementCouponUsage(id: number): Promise<void>;

  // Admin - Platform Pricing
  getPlatformPricing(): Promise<PlatformPricing | undefined>;
  upsertPlatformPricing(pricing: InsertPlatformPricing): Promise<PlatformPricing>;
  updatePlatformPricing(updates: UpdatePlatformPricing): Promise<PlatformPricing | undefined>;

  // Admin - User Discounts
  getUserDiscounts(userId: string): Promise<UserDiscount[]>;
  getAllUserDiscounts(): Promise<UserDiscount[]>;
  createUserDiscount(discount: InsertUserDiscount): Promise<UserDiscount>;
  updateUserDiscount(id: number, updates: Partial<InsertUserDiscount>): Promise<UserDiscount | undefined>;
  deleteUserDiscount(id: number): Promise<void>;

  // Admin - Store Management
  updateStore(id: number, updates: Partial<Store>): Promise<Store | undefined>;
  getAdminStats(): Promise<{
    dailySignups: Array<{ date: string; count: number }>;
    dailyOrders: Array<{ date: string; count: number }>;
    monthlyRevenue: Array<{ month: string; revenue: number }>;
  }>;

  // Marketing Wallets (per-store billing)
  getMarketingWallet(userId: string): Promise<MarketingWallet | undefined>;
  getMarketingWalletByStoreId(storeId: number): Promise<MarketingWallet | undefined>;
  getMarketingWalletById(walletId: number): Promise<MarketingWallet | undefined>;
  getMarketingWalletsByUserId(userId: string): Promise<MarketingWallet[]>;
  getAllMarketingWallets(): Promise<MarketingWallet[]>;
  createMarketingWallet(data: InsertMarketingWallet): Promise<MarketingWallet>;
  updateMarketingWallet(walletId: number, updates: Partial<InsertMarketingWallet>): Promise<MarketingWallet | undefined>;
  updateWalletBalance(walletId: number, amount: string, type: string, reason: string, performedBy?: string, relatedMonth?: Date): Promise<WalletTransaction>;

  // Wallet Transactions
  getWalletTransactions(walletId: number): Promise<WalletTransaction[]>;
  getWalletTransactionsByMonth(walletId: number, monthStart: Date): Promise<WalletTransaction[]>;

  // Revenue Slabs
  getRevenueSlabs(): Promise<RevenueSlab[]>;
  createRevenueSlab(slab: InsertRevenueSlab): Promise<RevenueSlab>;
  updateRevenueSlab(id: number, updates: Partial<InsertRevenueSlab>): Promise<RevenueSlab | undefined>;
  deleteRevenueSlab(id: number): Promise<void>;

  // User Slab Overrides (per-store)
  getUserSlabOverride(userId: string): Promise<UserSlabOverride | undefined>;
  getSlabOverrideByStoreId(storeId: number): Promise<UserSlabOverride | undefined>;
  getAllUserSlabOverrides(): Promise<UserSlabOverride[]>;
  setUserSlabOverride(userId: string, customSlabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }> | null, customMinimumFee: string | null, storeId?: number): Promise<UserSlabOverride>;

  // Daily Billing Logs
  createDailyBillingLog(log: InsertDailyBillingLog): Promise<DailyBillingLog>;
  getDailyBillingLogs(walletId: number, monthStart: Date): Promise<DailyBillingLog[]>;
  getDailyBillingLogById(logId: number): Promise<DailyBillingLog | undefined>;
  updateDailyBillingLog(logId: number, updates: Partial<InsertDailyBillingLog>): Promise<DailyBillingLog | undefined>;
  getLatestDailyBillingLog(walletId: number): Promise<DailyBillingLog | undefined>;

  // Monthly Reconciliation
  createMonthlyReconciliation(data: InsertMonthlyReconciliation): Promise<MonthlyBillingReconciliation>;
  getMonthlyReconciliation(walletId: number, billingMonth: Date): Promise<MonthlyBillingReconciliation | undefined>;

  // Billing Helpers
  getUserMtdRevenue(userId: string, monthStart: Date, monthEnd: Date): Promise<number>;
  getStoreMtdRevenue(storeId: number, monthStart: Date, monthEnd: Date): Promise<number>;
  getApplicableSlab(userId: string, revenue: number, storeId?: number): Promise<{ minRevenue: number; maxRevenue: number | null; feePercent: number } | null>;

  // Marketing Analytics - Fast SQL Aggregation
  getMarketingAnalyticsAggregated(storeIds: number[], startDate: Date, endDate: Date): Promise<Array<{
    storeId: number;
    revenue: number;
    adSpend: number;
    orderCount: number;
    deliveredCount: number;
  }>>;

  // Meta Optimization
  getMetaOptimizationRule(storeId: number, adAccountId: string): Promise<schema.MetaOptimizationRule | undefined>;
  getMetaOptimizationRules(storeId: number): Promise<schema.MetaOptimizationRule[]>;
  createMetaOptimizationRule(rule: schema.InsertMetaOptimizationRule): Promise<schema.MetaOptimizationRule>;
  updateMetaOptimizationRule(ruleId: number, updates: Partial<schema.InsertMetaOptimizationRule>): Promise<schema.MetaOptimizationRule | undefined>;
  deleteMetaOptimizationRule(ruleId: number): Promise<void>;

  // Meta Momentum Tracking
  getMetaRoasMomentum(ruleId: number, campaignId: string): Promise<schema.MetaRoasMomentum | undefined>;
  upsertMetaRoasMomentum(data: schema.InsertMetaRoasMomentum): Promise<schema.MetaRoasMomentum>;

  // Meta Optimization Logs
  createMetaOptimizationLog(log: schema.InsertMetaOptimizationLog): Promise<schema.MetaOptimizationLog>;
  getMetaOptimizationLogs(ruleId: number, limit?: number): Promise<schema.MetaOptimizationLog[]>;

  // Marketing Wallet helpers
  getMarketingWalletByUserId(userId: string): Promise<MarketingWallet | undefined>;
  rechargeMarketingWallet(walletId: number, amount: number, description: string): Promise<WalletTransaction>;

  // Recharge Requests
  createRechargeRequest(request: schema.InsertRechargeRequest): Promise<schema.RechargeRequest>;
  getRechargeRequestsByUser(userId: string): Promise<schema.RechargeRequest[]>;
  getPendingRechargeRequests(): Promise<schema.RechargeRequest[]>;
  getAllRechargeRequests(): Promise<schema.RechargeRequest[]>;
  updateRechargeRequest(id: number, updates: Partial<schema.RechargeRequest>): Promise<schema.RechargeRequest | undefined>;

  // User updates
  updateUser(userId: string, updates: Partial<User>): Promise<User | undefined>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    return user;
  }

  async getUsersByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) return [];
    return db.select().from(schema.users).where(inArray(schema.users.id, ids));
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    return user;
  }

  async createUser(insertUser: InsertUser, password?: string): Promise<User> {
    const [user] = await db.insert(schema.users).values({
      ...insertUser,
      password: password || null,
    }).returning();
    return user;
  }

  async createUserWithEmail(email: string): Promise<User> {
    const [user] = await db.insert(schema.users).values({
      email,
    }).returning();
    return user;
  }

  async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(password, hashedPassword);
  }

  // OTP Codes
  async createOtpCode(email: string, code: string, expiresAt: Date): Promise<OtpCode> {
    const [otp] = await db.insert(schema.otpCodes).values({
      email,
      code,
      expiresAt,
    }).returning();
    return otp;
  }

  async getValidOtpCode(email: string, code: string): Promise<OtpCode | undefined> {
    const [otp] = await db.select()
      .from(schema.otpCodes)
      .where(and(
        eq(schema.otpCodes.email, email),
        eq(schema.otpCodes.code, code),
        eq(schema.otpCodes.used, false),
        gte(schema.otpCodes.expiresAt, new Date())
      ));
    return otp;
  }

  async markOtpAsUsed(id: number): Promise<void> {
    await db.update(schema.otpCodes)
      .set({ used: true })
      .where(eq(schema.otpCodes.id, id));
  }

  async deleteExpiredOtpCodes(): Promise<void> {
    await db.delete(schema.otpCodes)
      .where(lte(schema.otpCodes.expiresAt, new Date()));
  }

  async completeTour(userId: string): Promise<void> {
    await db.update(schema.users)
      .set({ tourCompleted: true })
      .where(eq(schema.users.id, userId));
  }

  async updateUserPlan(userId: string, plan: string, trialEndsAt?: Date): Promise<void> {
    const updateData: any = { plan };
    if (trialEndsAt) {
      updateData.trialEndsAt = trialEndsAt;
    }
    await db.update(schema.users)
      .set(updateData)
      .where(eq(schema.users.id, userId));
  }

  async activateTrial(userId: string, trialEndsAt: Date): Promise<boolean> {
    // Only allow trial activation if user never had a trial before
    const user = await this.getUser(userId);
    if (!user) return false;
    
    // If trialEndsAt is already set (even if expired), deny new trial
    if (user.trialEndsAt) {
      return false;
    }
    
    // Keep plan as 'free' but set trial end date
    await db.update(schema.users)
      .set({ trialEndsAt })
      .where(eq(schema.users.id, userId));
    return true;
  }

  canCreateOrder(user: User, currentOrderCount: number): { allowed: boolean; reason?: string; warning?: string } {
    const effectivePlan = this.getEffectivePlan(user);
    const limit = this.getUserOrderLimit(effectivePlan);
    
    // null = unlimited (custom plan)
    if (limit === null) {
      return { allowed: true };
    }
    
    const usagePercent = (currentOrderCount / limit) * 100;
    
    // Hard limit: >110% - block new orders
    if (usagePercent > 110) {
      return { 
        allowed: false, 
        reason: `Order limit exceeded (${currentOrderCount}/${limit}). Please upgrade to continue syncing orders.`
      };
    }
    
    // Soft limit: 100-110% - allow but warn strongly
    if (usagePercent > 100) {
      return { 
        allowed: true, 
        warning: `You've exceeded your ${effectivePlan} plan limit (${currentOrderCount}/${limit}). Upgrade now to avoid sync pause.`
      };
    }
    
    // Warning: 80-100% - approaching limit
    if (usagePercent >= 80) {
      return { 
        allowed: true, 
        warning: `You're at ${Math.round(usagePercent)}% of your monthly order limit (${currentOrderCount}/${limit}).`
      };
    }
    
    return { allowed: true };
  }

  getUsageStatus(user: User): { 
    plan: string;
    orderCount: number;
    orderLimit: number | null;
    usagePercent: number;
    status: 'normal' | 'warning' | 'soft_limit' | 'hard_limit';
    resetDate: Date;
    needsReset: boolean;
  } {
    const effectivePlan = this.getEffectivePlan(user);
    const limit = this.getUserOrderLimit(effectivePlan);
    const now = new Date();
    
    // Check if we need to reset (new month)
    const lastResetDate = user.orderCountResetAt ? new Date(user.orderCountResetAt) : null;
    const needsReset = !lastResetDate || 
      isNaN(lastResetDate.getTime()) || 
      now.getMonth() !== lastResetDate.getMonth() || 
      now.getFullYear() !== lastResetDate.getFullYear();
    
    // If new month, count should be 0
    const orderCount = needsReset ? 0 : (user.monthlyOrderCount || 0);
    
    // Calculate next reset date (1st of next month)
    const resetDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    
    if (limit === null) {
      return {
        plan: effectivePlan,
        orderCount,
        orderLimit: null,
        usagePercent: 0,
        status: 'normal',
        resetDate,
        needsReset,
      };
    }
    
    const usagePercent = Math.round((orderCount / limit) * 100);
    let status: 'normal' | 'warning' | 'soft_limit' | 'hard_limit' = 'normal';
    
    if (usagePercent > 110) {
      status = 'hard_limit';
    } else if (usagePercent > 100) {
      status = 'soft_limit';
    } else if (usagePercent >= 80) {
      status = 'warning';
    }
    
    return {
      plan: effectivePlan,
      orderCount,
      orderLimit: limit,
      usagePercent,
      status,
      resetDate,
      needsReset,
    };
  }

  async checkAndResetMonthlyCount(userId: string): Promise<void> {
    const user = await this.getUser(userId);
    if (!user) return;
    
    const now = new Date();
    const lastResetDate = user.orderCountResetAt ? new Date(user.orderCountResetAt) : null;
    
    // Check if new month
    const needsReset = !lastResetDate || 
      isNaN(lastResetDate.getTime()) || 
      now.getMonth() !== lastResetDate.getMonth() || 
      now.getFullYear() !== lastResetDate.getFullYear();
    
    if (needsReset) {
      await db.update(schema.users)
        .set({ monthlyOrderCount: 0, orderCountResetAt: now })
        .where(eq(schema.users.id, userId));
    }
  }

  async incrementOrderCount(userId: string): Promise<number> {
    const user = await this.getUser(userId);
    if (!user) return 0;

    const now = new Date();
    
    // Handle missing orderCountResetAt - initialize it
    if (!user.orderCountResetAt) {
      await db.update(schema.users)
        .set({ monthlyOrderCount: 1, orderCountResetAt: now })
        .where(eq(schema.users.id, userId));
      return 1;
    }

    // Check if we need to reset the monthly count (new month)
    const resetDate = new Date(user.orderCountResetAt);
    if (isNaN(resetDate.getTime()) || now.getMonth() !== resetDate.getMonth() || now.getFullYear() !== resetDate.getFullYear()) {
      // New month or invalid date, reset count
      await db.update(schema.users)
        .set({ monthlyOrderCount: 1, orderCountResetAt: now })
        .where(eq(schema.users.id, userId));
      return 1;
    }

    // Same month, increment count
    const newCount = (user.monthlyOrderCount || 0) + 1;
    await db.update(schema.users)
      .set({ monthlyOrderCount: newCount })
      .where(eq(schema.users.id, userId));
    return newCount;
  }

  async incrementOrderCountBy(userId: string, count: number): Promise<number> {
    const user = await this.getUser(userId);
    if (!user) return 0;

    const now = new Date();
    
    // Handle missing orderCountResetAt - initialize it
    if (!user.orderCountResetAt) {
      await db.update(schema.users)
        .set({ monthlyOrderCount: count, orderCountResetAt: now })
        .where(eq(schema.users.id, userId));
      return count;
    }

    // Check if we need to reset the monthly count (new month)
    const resetDate = new Date(user.orderCountResetAt);
    if (isNaN(resetDate.getTime()) || now.getMonth() !== resetDate.getMonth() || now.getFullYear() !== resetDate.getFullYear()) {
      // New month or invalid date, reset count
      await db.update(schema.users)
        .set({ monthlyOrderCount: count, orderCountResetAt: now })
        .where(eq(schema.users.id, userId));
      return count;
    }

    // Same month, increment count by the specified amount
    const newCount = (user.monthlyOrderCount || 0) + count;
    await db.update(schema.users)
      .set({ monthlyOrderCount: newCount })
      .where(eq(schema.users.id, userId));
    return newCount;
  }

  async resetMonthlyOrderCount(userId: string): Promise<void> {
    await db.update(schema.users)
      .set({ monthlyOrderCount: 0, orderCountResetAt: new Date() })
      .where(eq(schema.users.id, userId));
  }

  getUserOrderLimit(plan: string): number | null {
    switch (plan) {
      case 'free': return 100;
      case 'basic': return 400;
      case 'growth': return 1500;
      case 'pro': return 5000;
      case 'custom': return null;
      case 'starter': return 400;
      default: return 100;
    }
  }

  isUserOnTrial(user: User): boolean {
    if (!user.trialEndsAt) return false;
    return new Date() < new Date(user.trialEndsAt);
  }

  getEffectivePlan(user: User): string {
    // If on active trial, treat as the trial plan level
    if (this.isUserOnTrial(user)) {
      return 'growth'; // Trial gives Growth benefits
    }
    // Map legacy plans to new plans
    const plan = user.plan || 'free';
    if (plan === 'starter') return 'basic';
    return plan;
  }

  // Stores
  async getStore(id: number): Promise<Store | undefined> {
    const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, id));
    return store;
  }

  async getStoreByUserId(userId: string): Promise<Store | undefined> {
    const [store] = await db.select().from(schema.stores).where(eq(schema.stores.userId, userId));
    return store;
  }

  async getStoresByUserIds(userIds: string[]): Promise<Store[]> {
    if (userIds.length === 0) return [];
    return db.select().from(schema.stores).where(inArray(schema.stores.userId, userIds));
  }

  async getStoresByUserId(userId: string): Promise<Store[]> {
    return db.select().from(schema.stores).where(eq(schema.stores.userId, userId));
  }

  async getStoresByIds(storeIds: number[]): Promise<Store[]> {
    if (storeIds.length === 0) return [];
    return db.select().from(schema.stores).where(inArray(schema.stores.id, storeIds));
  }

  async getStores(): Promise<Store[]> {
    return db.select().from(schema.stores);
  }

  async setActiveStore(userId: string, storeId: number): Promise<void> {
    await db.update(schema.users)
      .set({ activeStoreId: storeId })
      .where(eq(schema.users.id, userId));
  }

  async getActiveStoreId(userId: string): Promise<number | null> {
    const [user] = await db.select({ activeStoreId: schema.users.activeStoreId })
      .from(schema.users)
      .where(eq(schema.users.id, userId));
    return user?.activeStoreId || null;
  }

  async createStore(store: InsertStore): Promise<Store> {
    const [newStore] = await db.insert(schema.stores).values(store).returning();
    return newStore;
  }

  async updateStore(id: number, store: Partial<InsertStore>): Promise<Store | undefined> {
    const [updated] = await db.update(schema.stores).set(store).where(eq(schema.stores.id, id)).returning();
    return updated;
  }

  async getDefaultStore(): Promise<Store | undefined> {
    const [store] = await db.select().from(schema.stores).limit(1);
    return store;
  }

  // Products
  async getProducts(storeId: number): Promise<Product[]> {
    return db.select().from(schema.products)
      .where(eq(schema.products.storeId, storeId))
      .orderBy(desc(schema.products.createdAt));
  }

  async getProductCogsMap(storeId: number): Promise<Map<string, string>> {
    const rows = await db.select({
      productId: schema.products.productId,
      cogs: schema.products.cogs,
    }).from(schema.products)
      .where(eq(schema.products.storeId, storeId));
    
    const map = new Map<string, string>();
    for (const row of rows) {
      if (row.cogs) {
        map.set(row.productId, row.cogs);
      }
    }
    return map;
  }

  async getProduct(id: number): Promise<Product | undefined> {
    const [product] = await db.select().from(schema.products).where(eq(schema.products.id, id));
    return product;
  }

  async getProductByProductId(storeId: number, productId: string): Promise<Product | undefined> {
    const [product] = await db.select().from(schema.products)
      .where(and(
        eq(schema.products.storeId, storeId),
        eq(schema.products.productId, productId)
      ));
    return product;
  }

  async getProductsWithoutCogs(storeId: number): Promise<Product[]> {
    return db.select().from(schema.products)
      .where(and(
        eq(schema.products.storeId, storeId),
        eq(schema.products.cogs, null as any)
      ));
  }

  async getProductOrderCounts(storeId: number, days: number = 90): Promise<Map<string, number>> {
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const startDateStr = startDate.toISOString().split('T')[0];
    
    const result = await db.execute(drizzleSql`
      WITH order_items AS (
        SELECT 
          jsonb_array_elements(items::jsonb) as item
        FROM orders
        WHERE store_id = ${storeId}
          AND order_date >= ${startDateStr}::date
      )
      SELECT 
        item->>'productId' as product_id,
        SUM(COALESCE((item->>'quantity')::int, 1)) as order_count
      FROM order_items
      WHERE item->>'productId' IS NOT NULL
      GROUP BY item->>'productId'
    `);
    
    const map = new Map<string, number>();
    for (const row of result.rows as any[]) {
      if (row.product_id) {
        map.set(row.product_id, parseInt(row.order_count || '0'));
      }
    }
    return map;
  }

  async createProduct(product: InsertProduct): Promise<Product> {
    const [newProduct] = await db.insert(schema.products).values(product).returning();
    return newProduct;
  }

  async updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product | undefined> {
    const [updated] = await db.update(schema.products)
      .set({ ...product, updatedAt: new Date() })
      .where(eq(schema.products.id, id))
      .returning();
    return updated;
  }

  async bulkCreateProducts(products: InsertProduct[]): Promise<Product[]> {
    if (products.length === 0) return [];
    return db.insert(schema.products).values(products).returning();
  }

  // Orders
  async getOrders(storeId: number): Promise<Order[]> {
    return db.select().from(schema.orders)
      .where(eq(schema.orders.storeId, storeId))
      .orderBy(desc(schema.orders.orderDate));
  }

  async getOrdersByDateRange(storeId: number, startDate: Date, endDate: Date): Promise<Order[]> {
    return db.select().from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        gte(schema.orders.orderDate, startDate),
        lte(schema.orders.orderDate, endDate)
      ))
      .orderBy(desc(schema.orders.orderDate));
  }

  async getOrdersWithTrackingNumber(storeId: number): Promise<Order[]> {
    return db.select().from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        drizzleSql`${schema.orders.trackingNumber} IS NOT NULL`
      ))
      .orderBy(desc(schema.orders.orderDate));
  }

  async getOrder(id: number): Promise<Order | undefined> {
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id));
    return order;
  }

  async getOrderByOrderId(storeId: number, orderId: string): Promise<Order | undefined> {
    const [order] = await db.select().from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        eq(schema.orders.orderId, orderId)
      ));
    return order;
  }

  async getOrderByOrderNumberOrTracking(storeId: number, searchTerm: string): Promise<Order | undefined> {
    // Universal search: find by orderNumber, trackingNumber (AWB), or orderId
    // Case-insensitive and handles various formats
    const cleanSearch = searchTerm.trim();
    const searchWithHash = cleanSearch.startsWith('#') ? cleanSearch : `#${cleanSearch}`;
    const searchWithoutHash = cleanSearch.startsWith('#') ? cleanSearch.slice(1) : cleanSearch;
    
    const [order] = await db.select().from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        or(
          // Exact match on orderNumber (case-insensitive via SQL)
          drizzleSql`LOWER(${schema.orders.orderNumber}) = LOWER(${cleanSearch})`,
          drizzleSql`LOWER(${schema.orders.orderNumber}) = LOWER(${searchWithHash})`,
          drizzleSql`LOWER(${schema.orders.orderNumber}) = LOWER(${searchWithoutHash})`,
          // Exact match on trackingNumber (AWB) - case-insensitive
          drizzleSql`LOWER(${schema.orders.trackingNumber}) = LOWER(${cleanSearch})`,
          // Match by orderId (Shopify internal ID)
          eq(schema.orders.orderId, cleanSearch)
        )
      ));
    return order;
  }

  async getOrdersByPattern(orderNumberPattern: string): Promise<Order[]> {
    // Search by orderNumber (display name like "#SH1458") not orderId (internal Shopify ID)
    return db.select().from(schema.orders)
      .where(like(schema.orders.orderNumber, `%${orderNumberPattern}%`));
  }

  async getOrdersByAWB(awb: string): Promise<Order[]> {
    // Find orders by tracking number (AWB) - case-insensitive exact match
    const cleanAWB = awb.trim();
    if (!cleanAWB) return [];
    return db.select().from(schema.orders)
      .where(drizzleSql`LOWER(${schema.orders.trackingNumber}) = LOWER(${cleanAWB})`);
  }

  async getFinalizedOrderIds(storeId: number): Promise<Set<string>> {
    // Get all finalized order IDs for efficient lookup during sync
    // Finalized orders (is_final=true) should not be updated during sync
    const rows = await db.select({ orderId: schema.orders.orderId })
      .from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        eq(schema.orders.isFinal, true)
      ));
    return new Set(rows.map(r => r.orderId));
  }

  async getActiveOrdersCount(storeId: number): Promise<{ active: number; finalized: number; total: number }> {
    // Get count of active vs finalized orders for sync optimization stats
    const result = await db.execute(drizzleSql`
      SELECT 
        COUNT(*) FILTER (WHERE is_final = false OR is_final IS NULL) as active,
        COUNT(*) FILTER (WHERE is_final = true) as finalized,
        COUNT(*) as total
      FROM orders 
      WHERE store_id = ${storeId}
    `);
    const row = result.rows[0] as any;
    return {
      active: parseInt(row?.active || '0', 10),
      finalized: parseInt(row?.finalized || '0', 10),
      total: parseInt(row?.total || '0', 10)
    };
  }

  async getLatestOrderTimestamp(storeId: number): Promise<Date | null> {
    // Get the most recent order's orderDate for hybrid sync approach
    // This ensures we never miss orders that were created before last sync time
    const result = await db.execute(drizzleSql`
      SELECT MAX(order_date) as latest_order_date
      FROM orders 
      WHERE store_id = ${storeId}
    `);
    const row = result.rows[0] as any;
    if (!row?.latest_order_date) return null;
    return new Date(row.latest_order_date);
  }

  async getEarliestOrderTimestamp(storeId: number): Promise<Date | null> {
    // Get the earliest order's orderDate to detect gaps in sync history
    const result = await db.execute(drizzleSql`
      SELECT MIN(order_date) as earliest_order_date
      FROM orders 
      WHERE store_id = ${storeId}
    `);
    const row = result.rows[0] as any;
    if (!row?.earliest_order_date) return null;
    return new Date(row.earliest_order_date);
  }

  async getOrderSequenceStats(storeId: number): Promise<{ minOrderNum: number; maxOrderNum: number; actualCount: number } | null> {
    // Get order number range to detect gaps in order sequence
    // Order numbers like #1001, #1002 are stored as strings, extract numeric part
    // Use BIGINT to handle very large Shopify order IDs that exceed 32-bit integer limit
    const result = await db.execute(drizzleSql`
      SELECT 
        MIN(CAST(REGEXP_REPLACE(order_number, '[^0-9]', '', 'g') AS BIGINT)) as min_order_num,
        MAX(CAST(REGEXP_REPLACE(order_number, '[^0-9]', '', 'g') AS BIGINT)) as max_order_num,
        COUNT(*) as actual_count
      FROM orders 
      WHERE store_id = ${storeId}
        AND order_number IS NOT NULL
        AND order_number ~ '[0-9]+'
        AND LENGTH(REGEXP_REPLACE(order_number, '[^0-9]', '', 'g')) <= 15
    `);
    const row = result.rows[0] as any;
    if (!row?.min_order_num || !row?.max_order_num) return null;
    
    // For very large order numbers, use Number.MAX_SAFE_INTEGER bounds
    const minNum = BigInt(row.min_order_num);
    const maxNum = BigInt(row.max_order_num);
    
    // Skip sequence analysis if order numbers are too large (Shopify IDs vs order numbers)
    if (maxNum > BigInt(Number.MAX_SAFE_INTEGER) || maxNum - minNum > BigInt(100000)) {
      return null;
    }
    
    return {
      minOrderNum: Number(minNum),
      maxOrderNum: Number(maxNum),
      actualCount: parseInt(row.actual_count, 10)
    };
  }

  async getMissingOrderNumbers(storeId: number, limit: number = 100): Promise<number[]> {
    // Find gaps in order number sequence
    // Generate a series of expected order numbers and find which ones are missing
    const stats = await this.getOrderSequenceStats(storeId);
    if (!stats || stats.actualCount === 0) return [];
    
    // Only check for gaps if there's a reasonable range
    const expectedCount = stats.maxOrderNum - stats.minOrderNum + 1;
    const missingCount = expectedCount - stats.actualCount;
    
    // If no gaps or too many gaps (>50%), skip - full sync would be more efficient
    if (missingCount <= 0 || missingCount > expectedCount * 0.5) return [];
    
    // Find specific missing order numbers using generate_series
    // Use BIGINT for compatibility with large Shopify order IDs
    const result = await db.execute(drizzleSql`
      WITH existing_nums AS (
        SELECT DISTINCT CAST(REGEXP_REPLACE(order_number, '[^0-9]', '', 'g') AS BIGINT) as order_num
        FROM orders 
        WHERE store_id = ${storeId}
          AND order_number IS NOT NULL
          AND order_number ~ '[0-9]+'
          AND LENGTH(REGEXP_REPLACE(order_number, '[^0-9]', '', 'g')) <= 15
      ),
      expected_nums AS (
        SELECT generate_series(${stats.minOrderNum}::BIGINT, ${stats.maxOrderNum}::BIGINT) as order_num
      )
      SELECT e.order_num
      FROM expected_nums e
      LEFT JOIN existing_nums x ON x.order_num = e.order_num
      WHERE x.order_num IS NULL
      ORDER BY e.order_num DESC
      LIMIT ${limit}
    `);
    
    return result.rows.map((row: any) => parseInt(row.order_num, 10));
  }

  async createOrder(order: InsertOrder): Promise<Order> {
    const [newOrder] = await db.insert(schema.orders)
      .values(order as any)
      .onConflictDoUpdate({
        target: [schema.orders.storeId, schema.orders.orderId],
        set: {
          orderNumber: order.orderNumber,
          items: order.items as any,
          status: order.status,
          sellingPrice: order.sellingPrice,
          cogs: order.cogs,
          shippingCost: order.shippingCost,
          adCost: order.adCost,
          profit: order.profit,
          statusFromCsv: order.statusFromCsv,
          // Shopify financial fields for accurate analytics
          subtotalPrice: (order as any).subtotalPrice,
          totalDiscounts: (order as any).totalDiscounts,
          totalTax: (order as any).totalTax,
          totalShippingPrice: (order as any).totalShippingPrice,
          totalRefunds: (order as any).totalRefunds,
          // Cancellation timestamp for returns calculation (Shopify-matching)
          cancelledAt: (order as any).cancelledAt,
          // Tracking/AWB fields from fulfillment data
          trackingNumber: (order as any).trackingNumber,
          trackingCompany: (order as any).trackingCompany,
          trackingUrl: (order as any).trackingUrl,
          updatedAt: new Date(),
        }
      })
      .returning();
    return newOrder;
  }

  async updateOrder(id: number, order: UpdateOrder): Promise<Order | undefined> {
    const updateData: any = { ...order, updatedAt: new Date() };
    const [updated] = await db.update(schema.orders)
      .set(updateData)
      .where(eq(schema.orders.id, id))
      .returning();
    return updated;
  }

  async bulkUpdateOrderStatus(updates: Array<{ orderId: string; status: string; storeId: number }>): Promise<void> {
    for (const update of updates) {
      const order = await this.getOrderByOrderId(update.storeId, update.orderId);
      if (order) {
        // Recalculate profit based on new status (includes COGS deduction)
        const sellingPrice = Number(order.sellingPrice);
        const cogs = Number(order.cogs || 0);
        const shippingCost = Number(order.shippingCost);
        const adCost = Number(order.adCost);
        const statusLower = update.status.toLowerCase();
        
        let profit = 0;
        if (statusLower === "delivered") {
          // Profit = Selling Price - COGS - Shipping - Ad Cost
          profit = sellingPrice - cogs - shippingCost - adCost;
        }
        // RTO and other statuses have profit = 0
        
        await this.updateOrder(order.id, { 
          status: update.status,
          profit: profit.toFixed(2)
        });
      }
    }
  }

  async bulkUpdateCancelledAtDates(
    storeId: number,
    updates: Array<{ shopifyOrderId: string; cancelledAt: string }>
  ): Promise<{ updated: number; skipped: number }> {
    let updated = 0;
    let skipped = 0;
    
    console.log(`[storage] Backfilling cancelled_at for ${updates.length} orders in store ${storeId}...`);
    
    // Process in batches of 100 to avoid memory issues
    const batchSize = 100;
    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);
      
      for (const update of batch) {
        try {
          // Find order by orderId (Shopify order ID) and storeId
          const [order] = await db.select()
            .from(schema.orders)
            .where(
              and(
                eq(schema.orders.storeId, storeId),
                eq(schema.orders.orderId, update.shopifyOrderId)
              )
            )
            .limit(1);
          
          if (order) {
            // Only update if cancelled_at is currently null
            if (!order.cancelledAt) {
              await db.update(schema.orders)
                .set({ cancelledAt: new Date(update.cancelledAt) })
                .where(eq(schema.orders.id, order.id));
              updated++;
            } else {
              skipped++;
            }
          }
        } catch (error) {
          console.error(`[storage] Error updating order ${update.shopifyOrderId}:`, error);
        }
      }
      
      if ((i + batchSize) % 500 === 0) {
        console.log(`[storage] Processed ${i + batchSize}/${updates.length} orders, updated: ${updated}, skipped: ${skipped}`);
      }
    }
    
    console.log(`[storage] Backfill complete: updated ${updated}, skipped ${skipped} (already had dates)`);
    return { updated, skipped };
  }

  async getCancelledOrdersWithoutDate(storeId: number): Promise<number> {
    const result = await db.select({
      count: drizzleSql<number>`count(*)::int`
    })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.storeId, storeId),
          eq(drizzleSql`LOWER(${schema.orders.status})`, 'cancelled'),
          drizzleSql`${schema.orders.cancelledAt} IS NULL`
        )
      );
    return result[0]?.count || 0;
  }

  async autoFinalizeOldOrders(ageDays: number = 60): Promise<{ finalized: number; byStatus: Record<string, number> }> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - ageDays);
    
    // First, get status breakdown for reporting
    const oldOrders = await db.select({
      status: schema.orders.status,
      count: drizzleSql<number>`count(*)::int`,
    })
      .from(schema.orders)
      .where(
        and(
          eq(schema.orders.isFinal, false),
          lt(schema.orders.orderDate, cutoffDate)
        )
      )
      .groupBy(schema.orders.status);
    
    const byStatus: Record<string, number> = {};
    let totalToFinalize = 0;
    for (const row of oldOrders) {
      const status = row.status || "In Transit";
      byStatus[status] = row.count;
      totalToFinalize += row.count;
    }
    
    if (totalToFinalize === 0) {
      console.log(`[storage] No orders older than ${ageDays} days to auto-finalize`);
      return { finalized: 0, byStatus };
    }
    
    // Batch update all old orders at once (much faster than one-by-one)
    console.log(`[storage] Auto-finalizing ${totalToFinalize} orders older than ${ageDays} days...`);
    
    await db.update(schema.orders)
      .set({
        isFinal: true,
        finalStatusSource: "auto_aged",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.orders.isFinal, false),
          lt(schema.orders.orderDate, cutoffDate)
        )
      );
    
    console.log(`[storage] Auto-finalized ${totalToFinalize} orders older than ${ageDays} days`);
    return { finalized: totalToFinalize, byStatus };
  }

  async deleteDemoOrders(storeId: number): Promise<number> {
    const orders = await this.getOrders(storeId);
    let deletedCount = 0;
    
    for (const order of orders) {
      const isDemoOrder = 
        order.orderId.startsWith("ord_") ||
        order.items.some((item: any) => 
          item.image?.includes("placehold") || 
          item.productId?.startsWith("prod_") ||
          item.name?.includes("Premium T-Shirt")
        );
      
      if (isDemoOrder) {
        await db.delete(schema.orders).where(eq(schema.orders.id, order.id));
        deletedCount++;
      }
    }
    
    return deletedCount;
  }

  async deleteDemoProducts(storeId: number): Promise<number> {
    const products = await this.getProducts(storeId);
    let deletedCount = 0;
    
    for (const product of products) {
      const isDemoProduct = 
        product.productId?.startsWith("prod_") ||
        product.imageUrl?.includes("placehold") ||
        product.title?.includes("Premium T-Shirt");
      
      if (isDemoProduct) {
        await db.delete(schema.products).where(eq(schema.products.id, product.id));
        deletedCount++;
      }
    }
    
    return deletedCount;
  }

  // GDPR: Delete single order
  async deleteOrder(orderId: number): Promise<void> {
    await db.delete(schema.orders).where(eq(schema.orders.id, orderId));
  }

  // GDPR: Delete single product
  async deleteProduct(productId: number): Promise<void> {
    await db.delete(schema.products).where(eq(schema.products.id, productId));
  }

  // GDPR: Delete all orders for a store (for shop/redact webhook)
  async deleteAllOrdersForStore(storeId: number): Promise<number> {
    const result = await db.delete(schema.orders).where(eq(schema.orders.storeId, storeId));
    return result.rowCount || 0;
  }

  // GDPR: Delete all products for a store (for shop/redact webhook)
  async deleteAllProductsForStore(storeId: number): Promise<number> {
    const result = await db.delete(schema.products).where(eq(schema.products.storeId, storeId));
    return result.rowCount || 0;
  }

  async getOrderKPIsSQL(storeId: number, startDate?: Date, endDate?: Date): Promise<OrderKPIs> {
    let startDateStr = startDate ? startDate.toISOString().split('T')[0] : null;
    let endDateStr = endDate ? endDate.toISOString().split('T')[0] : null;

    const isAllTime = !startDate || !endDate || 
      startDateStr?.includes('1970') || endDateStr?.includes('2099');

    const kpiQuery = drizzleSql`
      SELECT
        COUNT(*) as all_orders,
        COUNT(*) FILTER (WHERE LOWER(status) != 'cancelled') as non_cancelled_orders,
        COUNT(*) FILTER (WHERE LOWER(status) = 'delivered') as delivered_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'rto') as rto_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'lost') as lost_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'cancelled') as cancelled_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'in transit') as in_transit_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'ndr') as ndr_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'created') as created_count,
        COUNT(*) FILTER (WHERE LOWER(status) = 'manifested') as manifested_count,
        
        -- Gross Sales (Shopify's Gross Sales): subtotal + discounts for ALL orders
        -- This matches Shopify's "Gross Sales" = line items before discounts
        COALESCE(SUM(
          CASE WHEN COALESCE(subtotal_price::numeric, 0) > 0 
            THEN COALESCE(subtotal_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
            ELSE COALESCE(selling_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
          END
        ), 0) as gross_sales,
        
        -- Total Discounts
        COALESCE(SUM(COALESCE(total_discounts::numeric, 0)), 0) as total_discounts_sum,
        
        -- Total Refunds
        COALESCE(SUM(COALESCE(total_refunds::numeric, 0)), 0) as total_refunds_sum,
        
        -- Total Tax
        COALESCE(SUM(COALESCE(total_tax::numeric, 0)), 0) as total_tax_sum,
        
        -- Cancelled Revenue: sum from cancelled orders only
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'cancelled' THEN
            CASE WHEN COALESCE(subtotal_price::numeric, 0) > 0 
              THEN COALESCE(subtotal_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
              ELSE COALESCE(selling_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
            END
          ELSE 0 END
        ), 0) as cancelled_revenue,
        
        -- Net Revenue (Shopify's Total Sales): subtotal - refunds + taxes for ALL orders
        -- This matches Shopify's "Total Sales" = Net Sales + Taxes
        COALESCE(SUM(
          CASE WHEN COALESCE(subtotal_price::numeric, 0) > 0 
            THEN COALESCE(subtotal_price::numeric, 0) - COALESCE(total_refunds::numeric, 0) + COALESCE(total_tax::numeric, 0)
            ELSE COALESCE(selling_price::numeric, 0) - COALESCE(total_refunds::numeric, 0) + COALESCE(total_tax::numeric, 0)
          END
        ), 0) as net_revenue,
        
        -- Delivered Revenue
        COALESCE(SUM(CASE WHEN LOWER(status) = 'delivered' THEN COALESCE(selling_price::numeric, 0) ELSE 0 END), 0) as delivered_revenue,
        
        -- Delivered Profit: selling_price - cogs - shipping_cost - ad_cost
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'delivered' THEN
            COALESCE(selling_price::numeric, 0) - COALESCE(cogs::numeric, 0) - COALESCE(shipping_cost::numeric, 0) - COALESCE(ad_cost::numeric, 0)
          ELSE 0 END
        ), 0) as delivered_profit,
        
        -- RTO Loss: shipping_cost + ad_cost (product returned)
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'rto' THEN COALESCE(shipping_cost::numeric, 0) + COALESCE(ad_cost::numeric, 0) ELSE 0 END
        ), 0) as rto_loss,
        
        -- Lost Loss: cogs + shipping_cost + ad_cost (product gone)
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'lost' THEN COALESCE(cogs::numeric, 0) + COALESCE(shipping_cost::numeric, 0) + COALESCE(ad_cost::numeric, 0) ELSE 0 END
        ), 0) as lost_loss,
        
        -- Total COGS from delivered orders only
        COALESCE(SUM(CASE WHEN LOWER(status) = 'delivered' THEN COALESCE(cogs::numeric, 0) ELSE 0 END), 0) as total_cogs,
        
        -- Total Shipping from all orders
        COALESCE(SUM(COALESCE(shipping_cost::numeric, 0)), 0) as total_shipping,
        
        -- Total Ad Cost from all orders
        COALESCE(SUM(COALESCE(ad_cost::numeric, 0)), 0) as total_ad_cost,
        
        -- Pipeline Investment: COGS + Shipping + Ad Cost for incomplete orders (In Transit, NDR, Created, Manifested)
        COALESCE(SUM(
          CASE WHEN LOWER(status) IN ('in transit', 'ndr', 'created', 'manifested') THEN
            COALESCE(cogs::numeric, 0) + COALESCE(shipping_cost::numeric, 0) + COALESCE(ad_cost::numeric, 0)
          ELSE 0 END
        ), 0) as pipeline_investment,
        
        -- Unutilized Costs: sunk costs per status
        -- Created: only ad cost (not yet shipped)
        -- Cancelled: only ad cost (never shipped)
        -- In Transit/NDR/Manifested: shipping + ad costs
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'created' THEN COALESCE(ad_cost::numeric, 0) ELSE 0 END
        ), 0) as created_unused,
        
        COALESCE(SUM(
          CASE WHEN LOWER(status) = 'cancelled' THEN COALESCE(ad_cost::numeric, 0) ELSE 0 END
        ), 0) as cancelled_unused,
        
        COALESCE(SUM(
          CASE WHEN LOWER(status) IN ('in transit', 'ndr', 'manifested') THEN 
            COALESCE(shipping_cost::numeric, 0) + COALESCE(ad_cost::numeric, 0) 
          ELSE 0 END
        ), 0) as other_unused,
        
        -- Inventory Stuck in Cycle: COGS of shipped incomplete orders (Manifested, In Transit, NDR)
        COALESCE(SUM(
          CASE WHEN LOWER(status) IN ('manifested', 'in transit', 'ndr') THEN COALESCE(cogs::numeric, 0) ELSE 0 END
        ), 0) as inventory_stuck,
        
        MIN(order_date) as first_order_date,
        MAX(order_date) as last_order_date
        
      FROM orders
      WHERE store_id = ${storeId}
      ${isAllTime ? drizzleSql`` : drizzleSql`
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
      `}
    `;

    const result = await db.execute(kpiQuery);
    const row = result.rows[0] as any;

    const allOrders = parseInt(row.all_orders || '0');
    const deliveredCount = parseInt(row.delivered_count || '0');
    const rtoCount = parseInt(row.rto_count || '0');
    const lostCount = parseInt(row.lost_count || '0');
    const cancelledCount = parseInt(row.cancelled_count || '0');
    const inTransitCount = parseInt(row.in_transit_count || '0');
    const ndrCount = parseInt(row.ndr_count || '0');
    const createdCount = parseInt(row.created_count || '0');
    const manifestedCount = parseInt(row.manifested_count || '0');

    // totalOrders = ALL orders (including cancelled) to match Orders page
    const totalOrders = allOrders;

    const grossSales = parseFloat(row.gross_sales || '0');
    
    // Cancelled Revenue: Calculate separately by cancelled_at date (Shopify-matching methodology)
    // This ensures returns are counted on the date they happened, not when the order was placed
    let cancelledRevenue = 0;
    if (!isAllTime && startDateStr && endDateStr) {
      const cancelledRevenueQuery = drizzleSql`
        SELECT COALESCE(SUM(
          CASE WHEN COALESCE(subtotal_price::numeric, 0) > 0 
            THEN COALESCE(subtotal_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
            ELSE COALESCE(selling_price::numeric, 0) + COALESCE(total_discounts::numeric, 0)
          END
        ), 0) as cancelled_revenue
        FROM orders
        WHERE store_id = ${storeId}
          AND LOWER(status) = 'cancelled'
          AND cancelled_at IS NOT NULL
          AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
          AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
      `;
      const cancelledResult = await db.execute(cancelledRevenueQuery);
      cancelledRevenue = parseFloat((cancelledResult.rows[0] as any)?.cancelled_revenue || '0');
      console.log(`[KPI] Cancelled revenue by cancelled_at for store ${storeId} (${startDateStr} to ${endDateStr}): ₹${cancelledRevenue}`);
    } else {
      // For "all time", use the original order_date based cancelled revenue
      cancelledRevenue = parseFloat(row.cancelled_revenue || '0');
      console.log(`[KPI] Cancelled revenue by order_date (all time) for store ${storeId}: ₹${cancelledRevenue}`);
    }
    
    const totalDiscountsSum = parseFloat(row.total_discounts_sum || '0');
    const totalRefundsSum = parseFloat(row.total_refunds_sum || '0');
    const totalTaxSum = parseFloat(row.total_tax_sum || '0');
    
    // Net Sales (Shopify's Total Sales) = subtotal - refunds + taxes
    // This matches Shopify Analytics "Total Sales" = Net Sales + Taxes
    const netRevenue = parseFloat(row.net_revenue || '0');
    const deliveredRevenue = parseFloat(row.delivered_revenue || '0');
    const deliveredProfit = parseFloat(row.delivered_profit || '0');
    const rtoLoss = parseFloat(row.rto_loss || '0');
    const lostLoss = parseFloat(row.lost_loss || '0');
    const totalLoss = rtoLoss + lostLoss;
    const netProfit = deliveredProfit - totalLoss;
    const totalCogs = parseFloat(row.total_cogs || '0');
    const totalShipping = parseFloat(row.total_shipping || '0');
    const totalAdCost = parseFloat(row.total_ad_cost || '0');
    const pipelineInvestment = parseFloat(row.pipeline_investment || '0');
    
    // Unutilized costs: sum of created + cancelled + other
    const createdUnused = parseFloat(row.created_unused || '0');
    const cancelledUnused = parseFloat(row.cancelled_unused || '0');
    const otherUnused = parseFloat(row.other_unused || '0');
    const unutilizedCosts = createdUnused + cancelledUnused + otherUnused;
    
    const inventoryStuckInCycle = parseFloat(row.inventory_stuck || '0');

    // Delivery Rate = delivered / (delivered + rto) * 100 (matches JS logic, excludes lost)
    const deliveryDenominator = deliveredCount + rtoCount;
    const deliveryRate = deliveryDenominator > 0 ? (deliveredCount / deliveryDenominator) * 100 : 0;
    
    // AOV = Net Revenue / Total Orders
    const aov = totalOrders > 0 ? netRevenue / totalOrders : 0;

    let daysInRange = 30;
    if (isAllTime && row.first_order_date && row.last_order_date) {
      const firstDate = new Date(row.first_order_date).getTime();
      const lastDate = new Date(row.last_order_date).getTime();
      daysInRange = Math.max(1, Math.ceil((lastDate - firstDate) / (1000 * 60 * 60 * 24)) + 1);
    } else if (startDate && endDate) {
      daysInRange = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    }

    return {
      totalOrders,
      deliveredCount,
      rtoCount,
      lostCount,
      cancelledCount,
      inTransitCount,
      ndrCount,
      createdCount,
      manifestedCount,
      grossSales,
      netRevenue,
      deliveredRevenue,
      deliveredProfit,
      rtoLoss,
      lostLoss,
      totalLoss,
      netProfit,
      totalCogs,
      totalShipping,
      totalAdCost,
      pipelineInvestment,
      unutilizedCosts,
      inventoryStuckInCycle,
      deliveryRate,
      aov,
      daysInRange,
      cancelledRevenue,
      totalDiscounts: totalDiscountsSum,
      totalRefunds: totalRefundsSum,
      totalTax: totalTaxSum,
    };
  }

  async getOrdersPaginated(storeId: number, options: PaginationOptions): Promise<PaginatedOrders> {
    const { page, limit, status, search, startDate, endDate, sortBy = 'orderDate', sortOrder = 'desc' } = options;
    const offset = (page - 1) * limit;

    const istOffset = 5.5 * 60 * 60 * 1000;
    const startDateStr = startDate ? startDate.toISOString().split('T')[0] : null;
    const endDateStr = endDate ? endDate.toISOString().split('T')[0] : null;
    const isAllTime = !startDate || !endDate || startDateStr?.includes('1970') || endDateStr?.includes('2099');

    let countQuery = drizzleSql`
      SELECT COUNT(*) as total FROM orders
      WHERE store_id = ${storeId}
      ${status && status !== 'all' ? drizzleSql`AND LOWER(status) = ${status.toLowerCase()}` : drizzleSql``}
      ${search ? drizzleSql`AND (order_number ILIKE ${'%' + search + '%'} OR tracking_number ILIKE ${'%' + search + '%'})` : drizzleSql``}
      ${!isAllTime ? drizzleSql`
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
      ` : drizzleSql``}
    `;

    const countResult = await db.execute(countQuery);
    const total = parseInt((countResult.rows[0] as any).total || '0');

    const sortColumn = sortBy === 'orderDate' ? 'order_date' : 
                       sortBy === 'sellingPrice' ? 'selling_price' : 
                       sortBy === 'status' ? 'status' : 'order_date';
    const sortDir = sortOrder === 'asc' ? drizzleSql`ASC` : drizzleSql`DESC`;

    const ordersQuery = drizzleSql`
      SELECT * FROM orders
      WHERE store_id = ${storeId}
      ${status && status !== 'all' ? drizzleSql`AND LOWER(status) = ${status.toLowerCase()}` : drizzleSql``}
      ${search ? drizzleSql`AND (order_number ILIKE ${'%' + search + '%'} OR tracking_number ILIKE ${'%' + search + '%'})` : drizzleSql``}
      ${!isAllTime ? drizzleSql`
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
        AND DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
      ` : drizzleSql``}
      ORDER BY ${drizzleSql.raw(sortColumn)} ${sortDir}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const ordersResult = await db.execute(ordersQuery);
    const orders = ordersResult.rows.map((row: any) => ({
      id: row.id,
      storeId: row.store_id,
      orderId: row.order_id,
      orderNumber: row.order_number,
      orderDate: new Date(row.order_date),
      status: row.status,
      statusFromCsv: row.status_from_csv,
      statusUpdatedAt: row.status_updated_at ? new Date(row.status_updated_at) : null,
      customerState: row.customer_state,
      items: row.items,
      sellingPrice: row.selling_price,
      cogs: row.cogs,
      shippingCost: row.shipping_cost,
      adCost: row.ad_cost,
      profit: row.profit,
      paymentMethod: row.payment_method,
      subtotalPrice: row.subtotal_price,
      totalDiscounts: row.total_discounts,
      totalTax: row.total_tax,
      totalShippingPrice: row.total_shipping_price,
      totalRefunds: row.total_refunds,
      trackingNumber: row.tracking_number,
      trackingCompany: row.tracking_company,
      trackingUrl: row.tracking_url,
      statusSource: row.status_source,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    })) as Order[];

    return {
      orders,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getRefundsByCancellationRange(storeId: number, startDateStr: string, endDateStr: string): Promise<{ totalRefunds: number; count: number; orderIds: string[] }> {
    const result = await db.execute(drizzleSql`
      SELECT 
        COALESCE(SUM(CAST(total_refunds AS DECIMAL)), 0) as total_refunds,
        COUNT(*) as count,
        ARRAY_AGG(order_id) as order_ids
      FROM orders
      WHERE store_id = ${storeId}
        AND cancelled_at IS NOT NULL
        AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
        AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
    `);
    
    const row = result.rows[0] as any;
    return {
      totalRefunds: parseFloat(row?.total_refunds || '0'),
      count: parseInt(row?.count || '0'),
      orderIds: row?.order_ids || [],
    };
  }

  async getCancelledRevenueByCancellationDate(storeId: number, startDateStr: string, endDateStr: string): Promise<{ netReturns: number; taxesReturned: number; totalReturns: number }> {
    // Calculate Net Returns (product value without tax) and Taxes Returned separately
    // This matches Shopify's breakdown where Returns = Net returns (excluding taxes)
    const result = await db.execute(drizzleSql`
      SELECT 
        COALESCE(SUM(
          CASE WHEN COALESCE(subtotal_price::numeric, 0) > 0 
            THEN COALESCE(subtotal_price::numeric, 0) + COALESCE(total_discounts::numeric, 0) - COALESCE(total_tax::numeric, 0)
            ELSE COALESCE(selling_price::numeric, 0) + COALESCE(total_discounts::numeric, 0) - COALESCE(total_tax::numeric, 0)
          END
        ), 0) as net_returns,
        COALESCE(SUM(COALESCE(total_tax::numeric, 0)), 0) as taxes_returned
      FROM orders
      WHERE store_id = ${storeId}
        AND LOWER(status) = 'cancelled'
        AND cancelled_at IS NOT NULL
        AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date
        AND DATE(cancelled_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date
    `);
    
    const row = result.rows[0] as any;
    const netReturns = parseFloat(row?.net_returns || '0');
    const taxesReturned = parseFloat(row?.taxes_returned || '0');
    return {
      netReturns,
      taxesReturned,
      totalReturns: netReturns + taxesReturned
    };
  }

  // Cost Settings
  async getCostSettings(storeId: number): Promise<CostSettings | undefined> {
    const [settings] = await db.select().from(schema.costSettings)
      .where(eq(schema.costSettings.storeId, storeId));
    return settings;
  }

  async createCostSettings(settings: InsertCostSettings): Promise<CostSettings> {
    const [newSettings] = await db.insert(schema.costSettings).values(settings).returning();
    return newSettings;
  }

  async updateCostSettings(storeId: number, settings: UpdateCostSettings): Promise<CostSettings | undefined> {
    const [updated] = await db.update(schema.costSettings)
      .set({ ...settings, updatedAt: new Date() })
      .where(eq(schema.costSettings.storeId, storeId))
      .returning();
    return updated;
  }

  // Packing Logs
  async getPackingLogs(orderId: number): Promise<PackingLog[]> {
    return db.select().from(schema.packingLogs)
      .where(eq(schema.packingLogs.orderId, orderId))
      .orderBy(desc(schema.packingLogs.packedAt));
  }

  async createPackingLog(log: InsertPackingLog): Promise<PackingLog> {
    const [newLog] = await db.insert(schema.packingLogs).values(log).returning();
    return newLog;
  }

  // CSV Mappings
  async getCsvMappings(storeId: number): Promise<CsvMapping[]> {
    return db.select().from(schema.csvMappings)
      .where(eq(schema.csvMappings.storeId, storeId))
      .orderBy(desc(schema.csvMappings.createdAt));
  }

  async createCsvMapping(mapping: InsertCsvMapping): Promise<CsvMapping> {
    const [newMapping] = await db.insert(schema.csvMappings).values(mapping).returning();
    return newMapping;
  }

  // Ad Spend
  async getAdSpend(storeId: number, startDate: Date, endDate: Date): Promise<AdSpend[]> {
    return db.select().from(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        gte(schema.adSpend.date, startDate),
        lte(schema.adSpend.date, endDate)
      ))
      .orderBy(desc(schema.adSpend.date));
  }

  async getTotalAdSpend(storeId: number, startDate: Date, endDate: Date): Promise<number> {
    const result = await db.select({
      total: drizzleSql<string>`COALESCE(SUM(${schema.adSpend.spend}), 0)`
    }).from(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        gte(schema.adSpend.date, startDate),
        lte(schema.adSpend.date, endDate)
      ));
    return parseFloat(result[0]?.total || "0");
  }

  async createAdSpend(adSpend: InsertAdSpend): Promise<AdSpend> {
    const [newAdSpend] = await db.insert(schema.adSpend).values(adSpend).returning();
    return newAdSpend;
  }

  async upsertAdSpend(adSpend: InsertAdSpend): Promise<AdSpend> {
    // Check if entry exists for this store, date, ad account combo
    const existing = await db.select()
      .from(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, adSpend.storeId),
        eq(schema.adSpend.date, adSpend.date),
        adSpend.adAccountId 
          ? eq(schema.adSpend.adAccountId, adSpend.adAccountId)
          : drizzleSql`${schema.adSpend.adAccountId} IS NULL`
      ));
    
    if (existing.length > 0) {
      // Update existing entry
      const [updated] = await db.update(schema.adSpend)
        .set({
          spend: adSpend.spend,
          impressions: adSpend.impressions,
          clicks: adSpend.clicks,
        })
        .where(eq(schema.adSpend.id, existing[0].id))
        .returning();
      return updated;
    } else {
      // Create new entry
      return this.createAdSpend(adSpend);
    }
  }

  async deleteAdSpendByDateRange(storeId: number, startDate: Date, endDate: Date): Promise<void> {
    await db.delete(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        gte(schema.adSpend.date, startDate),
        lte(schema.adSpend.date, endDate)
      ));
  }

  async deleteAdSpendBySource(storeId: number, source: string): Promise<void> {
    await db.delete(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        eq(schema.adSpend.source, source)
      ));
  }

  async deleteAdSpendByAccountId(storeId: number, adAccountId: string): Promise<void> {
    await db.delete(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        eq(schema.adSpend.adAccountId, adAccountId)
      ));
  }

  // Daily Ad Attribution - calculates ad cost per order based on daily Meta spend / daily order count
  async getDailyMetaSpend(storeId: number, date: Date): Promise<number> {
    // Get the start and end of the day for comparison
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(23, 59, 59, 999);
    
    const result = await db.select({
      total: drizzleSql<string>`COALESCE(SUM(${schema.adSpend.spend}), 0)`
    }).from(schema.adSpend)
      .where(and(
        eq(schema.adSpend.storeId, storeId),
        gte(schema.adSpend.date, dayStart),
        lte(schema.adSpend.date, dayEnd)
      ));
    return parseFloat(result[0]?.total || "0");
  }

  async recalculateDailyAdAttribution(storeId: number, startDate: Date, endDate: Date): Promise<{ ordersUpdated: number; datesProcessed: number }> {
    // Normalize date boundaries to start/end of day
    const normalizedStart = new Date(startDate);
    normalizedStart.setHours(0, 0, 0, 0);
    const normalizedEnd = new Date(endDate);
    normalizedEnd.setHours(23, 59, 59, 999);
    
    // Limit to last 90 days max to prevent extremely long-running updates
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    ninetyDaysAgo.setHours(0, 0, 0, 0);
    const effectiveStart = normalizedStart < ninetyDaysAgo ? ninetyDaysAgo : normalizedStart;
    
    console.log(`[ad-attribution] Recalculating for store ${storeId} from ${effectiveStart.toISOString().split('T')[0]} to ${normalizedEnd.toISOString().split('T')[0]}`);
    
    // Get fallback ad spend from cost settings (this is a per-order amount)
    const costSettings = await this.getCostSettings(storeId);
    const fallbackAdSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");
    
    // Get all orders in date range
    const orders = await db.select()
      .from(schema.orders)
      .where(and(
        eq(schema.orders.storeId, storeId),
        gte(schema.orders.orderDate, effectiveStart),
        lte(schema.orders.orderDate, normalizedEnd)
      ));
    
    if (orders.length === 0) {
      console.log(`[ad-attribution] No orders found in date range`);
      return { ordersUpdated: 0, datesProcessed: 0 };
    }
    
    // Group orders by date
    const ordersByDate = new Map<string, typeof orders>();
    for (const order of orders) {
      const dateKey = order.orderDate.toISOString().split('T')[0];
      if (!ordersByDate.has(dateKey)) {
        ordersByDate.set(dateKey, []);
      }
      ordersByDate.get(dateKey)!.push(order);
    }
    
    let ordersUpdated = 0;
    const datesProcessed = ordersByDate.size;
    
    // For each date, calculate ad cost per order
    for (const [dateKey, dateOrders] of Array.from(ordersByDate.entries())) {
      const date = new Date(dateKey);
      const dailyMetaSpend = await this.getDailyMetaSpend(storeId, date);
      
      // Calculate ad cost per order:
      // - If Meta spend exists: Daily Meta Spend / Order count
      // - If no Meta data: Use fallback per-order amount from cost settings
      let adCostPerOrder: number;
      if (dailyMetaSpend > 0) {
        adCostPerOrder = dailyMetaSpend / dateOrders.length;
      } else {
        adCostPerOrder = fallbackAdSpendPerOrder;
      }
      
      // Update each order with new ad cost and recalculate profit
      for (const order of dateOrders) {
        const sellingPrice = parseFloat(order.sellingPrice as string);
        const cogs = parseFloat(order.cogs as string || "0");
        const shippingCost = parseFloat(order.shippingCost as string);
        const statusLower = order.status.toLowerCase();
        
        // Calculate profit based on status (matches existing logic)
        let profit = 0;
        if (statusLower === "delivered") {
          profit = sellingPrice - cogs - shippingCost - adCostPerOrder;
        } else if (statusLower === "rto" || statusLower === "returned") {
          profit = -(shippingCost + adCostPerOrder);
        } else if (statusLower === "lost") {
          profit = -(cogs + shippingCost + adCostPerOrder);
        } else if (statusLower === "cancelled") {
          profit = -adCostPerOrder;
        }
        // In transit and others: profit stays 0
        
        // Update order with new ad cost and profit
        await db.update(schema.orders)
          .set({
            adCost: adCostPerOrder.toFixed(2),
            profit: profit.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(schema.orders.id, order.id));
        
        ordersUpdated++;
      }
    }
    
    console.log(`[ad-attribution] Complete: ${ordersUpdated} orders updated across ${datesProcessed} days`);
    return { ordersUpdated, datesProcessed };
  }

  // Admin methods
  async getAllUsers(): Promise<User[]> {
    return db.select().from(schema.users).orderBy(desc(schema.users.createdAt));
  }

  async getAdminOverview(): Promise<{
    totalUsers: number;
    freeUsers: number;
    starterUsers: number;
    proUsers: number;
    activeTrials: number;
    mrr: number;
    totalOrders: number;
  }> {
    const users = await this.getAllUsers();
    
    let freeUsers = 0;
    let starterUsers = 0;
    let proUsers = 0;
    let activeTrials = 0;
    let mrr = 0;
    
    for (const user of users) {
      const effectivePlan = this.getEffectivePlan(user);
      const isOnTrial = this.isUserOnTrial(user);
      
      if (isOnTrial) {
        activeTrials++;
      }
      
      // Count by actual plan (not effective plan)
      switch (user.plan) {
        case 'free':
          freeUsers++;
          break;
        case 'starter':
          starterUsers++;
          mrr += 19; // $19/month for Starter
          break;
        case 'pro':
          proUsers++;
          mrr += 35; // $35/month for Pro
          break;
        default:
          freeUsers++;
      }
    }
    
    // Get total order count across all stores
    const orderCountResult = await db.select({
      count: drizzleSql<string>`COUNT(*)`
    }).from(schema.orders);
    const totalOrders = parseInt(orderCountResult[0]?.count || "0");
    
    return {
      totalUsers: users.length,
      freeUsers,
      starterUsers,
      proUsers,
      activeTrials,
      mrr,
      totalOrders,
    };
  }

  async getUserWithDetails(userId: string): Promise<{
    user: User;
    store: Store | undefined;
    orderCount: number;
  } | undefined> {
    const user = await this.getUser(userId);
    if (!user) return undefined;
    
    const store = await this.getStoreByUserId(userId);
    let orderCount = 0;
    
    if (store) {
      const orders = await this.getOrders(store.id);
      orderCount = orders.length;
    }
    
    return { user, store, orderCount };
  }

  async updateUserRole(userId: string, role: string): Promise<User | undefined> {
    const [updated] = await db.update(schema.users)
      .set({ role })
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  async updateUserTokenPermission(userId: string, canUseTokenConnection: boolean): Promise<User | undefined> {
    const [updated] = await db.update(schema.users)
      .set({ canUseTokenConnection })
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  async updateUserPassword(userId: string, hashedPassword: string): Promise<void> {
    await db.update(schema.users)
      .set({ password: hashedPassword })
      .where(eq(schema.users.id, userId));
  }

  async updateUserPlanByAdmin(userId: string, plan: string): Promise<User | undefined> {
    const [updated] = await db.update(schema.users)
      .set({ plan })
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  async deleteUser(userId: string): Promise<void> {
    // Delete user's store and all related data
    const store = await this.getStoreByUserId(userId);
    if (store) {
      // Delete orders
      await db.delete(schema.orders).where(eq(schema.orders.storeId, store.id));
      // Delete products
      await db.delete(schema.products).where(eq(schema.products.storeId, store.id));
      // Delete cost settings
      await db.delete(schema.costSettings).where(eq(schema.costSettings.storeId, store.id));
      // Delete csv mappings
      await db.delete(schema.csvMappings).where(eq(schema.csvMappings.storeId, store.id));
      // Delete ad spend
      await db.delete(schema.adSpend).where(eq(schema.adSpend.storeId, store.id));
      // Delete meta connections
      await db.delete(schema.metaConnections).where(eq(schema.metaConnections.storeId, store.id));
      // Delete meta optimization rules
      await db.delete(schema.metaOptimizationRules).where(eq(schema.metaOptimizationRules.storeId, store.id));
      // Delete the store
      await db.delete(schema.stores).where(eq(schema.stores.id, store.id));
    }
    
    // Delete marketing wallet and transactions
    const wallet = await this.getMarketingWallet(userId);
    if (wallet) {
      await db.delete(schema.walletTransactions).where(eq(schema.walletTransactions.walletId, wallet.id));
      await db.delete(schema.dailyBillingLogs).where(eq(schema.dailyBillingLogs.walletId, wallet.id));
      await db.delete(schema.marketingWallets).where(eq(schema.marketingWallets.id, wallet.id));
    }
    
    // Delete user discounts
    await db.delete(schema.userDiscounts).where(eq(schema.userDiscounts.userId, userId));
    
    // Delete user slab overrides
    await db.delete(schema.userSlabOverrides).where(eq(schema.userSlabOverrides.userId, userId));
    
    // Finally delete the user
    await db.delete(schema.users).where(eq(schema.users.id, userId));
  }

  // Meta Connections
  async getMetaConnection(storeId: number): Promise<MetaConnection | undefined> {
    const [connection] = await db.select()
      .from(schema.metaConnections)
      .where(eq(schema.metaConnections.storeId, storeId));
    return connection;
  }

  async getMetaConnections(storeId: number): Promise<MetaConnection[]> {
    return db.select()
      .from(schema.metaConnections)
      .where(and(
        eq(schema.metaConnections.storeId, storeId),
        or(
          eq(schema.metaConnections.status, "active"),
          eq(schema.metaConnections.status, "connected"),
          eq(schema.metaConnections.status, "syncing")
        )
      ));
  }

  async getMetaConnectionByAdAccount(storeId: number, adAccountId: string): Promise<MetaConnection | undefined> {
    const [connection] = await db.select()
      .from(schema.metaConnections)
      .where(and(
        eq(schema.metaConnections.storeId, storeId),
        eq(schema.metaConnections.adAccountId, adAccountId)
      ));
    return connection;
  }

  async createMetaConnection(connection: InsertMetaConnection): Promise<MetaConnection> {
    const [created] = await db.insert(schema.metaConnections)
      .values(connection)
      .returning();
    return created;
  }

  async updateMetaConnection(storeId: number, connection: UpdateMetaConnection): Promise<MetaConnection | undefined> {
    const [updated] = await db.update(schema.metaConnections)
      .set({ ...connection, updatedAt: new Date() })
      .where(eq(schema.metaConnections.storeId, storeId))
      .returning();
    return updated;
  }

  async updateMetaConnectionByAdAccount(storeId: number, adAccountId: string, connection: UpdateMetaConnection): Promise<MetaConnection | undefined> {
    const [updated] = await db.update(schema.metaConnections)
      .set({ ...connection, updatedAt: new Date() })
      .where(and(
        eq(schema.metaConnections.storeId, storeId),
        eq(schema.metaConnections.adAccountId, adAccountId)
      ))
      .returning();
    return updated;
  }

  async deleteMetaConnection(storeId: number): Promise<void> {
    await db.delete(schema.metaConnections)
      .where(eq(schema.metaConnections.storeId, storeId));
  }

  async deleteMetaConnectionByAdAccount(storeId: number, adAccountId: string): Promise<void> {
    await db.delete(schema.metaConnections)
      .where(and(
        eq(schema.metaConnections.storeId, storeId),
        eq(schema.metaConnections.adAccountId, adAccountId)
      ));
  }

  // Monthly Ad Spend Aggregation
  async getAdSpendMonthly(storeId: number, monthStart: Date): Promise<AdSpendMonthly | undefined> {
    const [result] = await db.select()
      .from(schema.adSpendMonthly)
      .where(and(
        eq(schema.adSpendMonthly.storeId, storeId),
        eq(schema.adSpendMonthly.monthStart, monthStart)
      ));
    return result;
  }

  async upsertAdSpendMonthly(data: InsertAdSpendMonthly): Promise<AdSpendMonthly> {
    const existing = await this.getAdSpendMonthly(data.storeId, data.monthStart);
    
    if (existing) {
      const [updated] = await db.update(schema.adSpendMonthly)
        .set({
          totalSpend: data.totalSpend,
          orderCount: data.orderCount,
          adCostPerOrder: data.adCostPerOrder,
          updatedAt: new Date(),
        })
        .where(eq(schema.adSpendMonthly.id, existing.id))
        .returning();
      return updated;
    } else {
      const [created] = await db.insert(schema.adSpendMonthly)
        .values(data)
        .returning();
      return created;
    }
  }

  async getAdCostForOrderDate(storeId: number, orderDate: Date, fallbackAdCost: number): Promise<number> {
    // Check if ANY Meta account is connected for this store (supports multiple accounts)
    const metaConnections = await this.getMetaConnections(storeId);
    const isMetaConnected = metaConnections.length > 0 && 
      metaConnections.some(conn => conn.accessToken && 
        (conn.status === 'active' || conn.status === 'connected' || conn.status === 'syncing'));
    
    // Only use historical Meta data if Meta is currently connected
    if (isMetaConnected) {
      const monthStart = new Date(orderDate.getFullYear(), orderDate.getMonth(), 1);
      const monthlyData = await this.getAdSpendMonthly(storeId, monthStart);
      
      if (monthlyData && parseFloat(monthlyData.adCostPerOrder) > 0) {
        return parseFloat(monthlyData.adCostPerOrder);
      }
    }
    
    // Fall back to manual ad spend from cost settings
    return fallbackAdCost;
  }

  async computeMonthlyAdSpend(storeId: number): Promise<void> {
    // Get all ad spend data for this store
    const adSpendData = await db.select()
      .from(schema.adSpend)
      .where(eq(schema.adSpend.storeId, storeId));
    
    // Group by month
    const monthlySpend: Map<string, number> = new Map();
    for (const spend of adSpendData) {
      const monthKey = `${spend.date.getFullYear()}-${spend.date.getMonth() + 1}`;
      const current = monthlySpend.get(monthKey) || 0;
      monthlySpend.set(monthKey, current + parseFloat(spend.spend));
    }

    // Get order counts per month - count ALL orders, not just delivered
    // Ad spend is distributed across all orders that received ads (all placed orders)
    const orders = await this.getOrders(storeId);
    const monthlyOrderCounts: Map<string, number> = new Map();
    for (const order of orders) {
      // Count all orders for ad cost calculation (ads were spent on all orders, not just delivered ones)
      const monthKey = `${order.orderDate.getFullYear()}-${order.orderDate.getMonth() + 1}`;
      const current = monthlyOrderCounts.get(monthKey) || 0;
      monthlyOrderCounts.set(monthKey, current + 1);
    }

    // Calculate and store monthly ad cost per order
    const monthKeys = Array.from(monthlySpend.keys());
    for (const monthKey of monthKeys) {
      const totalSpend = monthlySpend.get(monthKey) || 0;
      const [year, month] = monthKey.split('-').map(Number);
      const monthStart = new Date(year, month - 1, 1);
      const orderCount = monthlyOrderCounts.get(monthKey) || 0;
      const adCostPerOrder = orderCount > 0 ? totalSpend / orderCount : 0;

      await this.upsertAdSpendMonthly({
        storeId,
        monthStart,
        totalSpend: totalSpend.toString(),
        orderCount,
        adCostPerOrder: adCostPerOrder.toFixed(2),
      });
    }
  }

  // Admin - Coupons
  async getCoupons(): Promise<Coupon[]> {
    return db.select().from(schema.coupons).orderBy(desc(schema.coupons.createdAt));
  }

  async getCoupon(id: number): Promise<Coupon | undefined> {
    const [coupon] = await db.select().from(schema.coupons).where(eq(schema.coupons.id, id));
    return coupon;
  }

  async getCouponByCode(code: string): Promise<Coupon | undefined> {
    const [coupon] = await db.select().from(schema.coupons).where(eq(schema.coupons.code, code));
    return coupon;
  }

  async createCoupon(coupon: InsertCoupon): Promise<Coupon> {
    const [created] = await db.insert(schema.coupons).values(coupon).returning();
    return created;
  }

  async updateCoupon(id: number, updates: Partial<InsertCoupon>): Promise<Coupon | undefined> {
    const [updated] = await db.update(schema.coupons)
      .set(updates)
      .where(eq(schema.coupons.id, id))
      .returning();
    return updated;
  }

  async deleteCoupon(id: number): Promise<void> {
    await db.delete(schema.coupons).where(eq(schema.coupons.id, id));
  }

  async incrementCouponUsage(id: number): Promise<void> {
    await db.update(schema.coupons)
      .set({ usedCount: drizzleSql`${schema.coupons.usedCount} + 1` })
      .where(eq(schema.coupons.id, id));
  }

  // Admin - Platform Pricing
  async getPlatformPricing(): Promise<PlatformPricing | undefined> {
    const [pricing] = await db.select().from(schema.platformPricing).limit(1);
    return pricing;
  }

  async upsertPlatformPricing(pricing: InsertPlatformPricing): Promise<PlatformPricing> {
    const existing = await this.getPlatformPricing();
    if (existing) {
      const [updated] = await db.update(schema.platformPricing)
        .set({ ...pricing, updatedAt: new Date() })
        .where(eq(schema.platformPricing.id, existing.id))
        .returning();
      return updated;
    } else {
      const [created] = await db.insert(schema.platformPricing).values(pricing).returning();
      return created;
    }
  }

  async updatePlatformPricing(updates: UpdatePlatformPricing): Promise<PlatformPricing | undefined> {
    const existing = await this.getPlatformPricing();
    if (!existing) return undefined;
    const [updated] = await db.update(schema.platformPricing)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.platformPricing.id, existing.id))
      .returning();
    return updated;
  }

  // Admin - User Discounts
  async getUserDiscounts(userId: string): Promise<UserDiscount[]> {
    return db.select().from(schema.userDiscounts)
      .where(eq(schema.userDiscounts.userId, userId))
      .orderBy(desc(schema.userDiscounts.createdAt));
  }

  async getAllUserDiscounts(): Promise<UserDiscount[]> {
    return db.select().from(schema.userDiscounts).orderBy(desc(schema.userDiscounts.createdAt));
  }

  async createUserDiscount(discount: InsertUserDiscount): Promise<UserDiscount> {
    const [created] = await db.insert(schema.userDiscounts).values(discount).returning();
    return created;
  }

  async updateUserDiscount(id: number, updates: Partial<InsertUserDiscount>): Promise<UserDiscount | undefined> {
    const [updated] = await db.update(schema.userDiscounts)
      .set(updates)
      .where(eq(schema.userDiscounts.id, id))
      .returning();
    return updated;
  }

  async deleteUserDiscount(id: number): Promise<void> {
    await db.delete(schema.userDiscounts).where(eq(schema.userDiscounts.id, id));
  }

  // Admin Stats for Charts
  async getAdminStats(): Promise<{
    dailySignups: Array<{ date: string; count: number }>;
    dailyOrders: Array<{ date: string; count: number }>;
    monthlyRevenue: Array<{ month: string; revenue: number }>;
  }> {
    // Get signups per day for last 30 days
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const users = await db.select().from(schema.users)
      .where(gte(schema.users.createdAt, thirtyDaysAgo));
    
    const signupsByDate: Record<string, number> = {};
    for (const user of users) {
      const dateStr = user.createdAt.toISOString().split('T')[0];
      signupsByDate[dateStr] = (signupsByDate[dateStr] || 0) + 1;
    }

    // Get orders per day for last 30 days
    const orders = await db.select().from(schema.orders)
      .where(gte(schema.orders.createdAt, thirtyDaysAgo));
    
    const ordersByDate: Record<string, number> = {};
    for (const order of orders) {
      const dateStr = order.createdAt.toISOString().split('T')[0];
      ordersByDate[dateStr] = (ordersByDate[dateStr] || 0) + 1;
    }

    // Calculate monthly revenue from subscriptions
    const allUsers = await this.getAllUsers();
    const monthlyRevenue: Array<{ month: string; revenue: number }> = [];
    
    // Get revenue for last 6 months
    for (let i = 5; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const monthStr = date.toISOString().slice(0, 7); // YYYY-MM
      
      let revenue = 0;
      for (const user of allUsers) {
        // Count users who were on paid plan in that month
        const userCreatedMonth = user.createdAt.toISOString().slice(0, 7);
        if (userCreatedMonth <= monthStr) {
          if (user.plan === 'starter') revenue += 19;
          if (user.plan === 'pro') revenue += 35;
        }
      }
      monthlyRevenue.push({ month: monthStr, revenue });
    }

    return {
      dailySignups: Object.entries(signupsByDate).map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date)),
      dailyOrders: Object.entries(ordersByDate).map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date)),
      monthlyRevenue,
    };
  }

  // Product Delivery Analytics - delivery ratio by product and state
  async getProductDeliveryAnalytics(storeId: number, startDate?: Date, endDate?: Date): Promise<{
    products: Array<{
      productId: string;
      productTitle: string;
      imageUrl: string | null;
      cogs: string | null;
      dbProductId: number | null;
      totalOrders: number;
      delivered: number;
      rto: number;
      deliveryRate: number;
      states: Array<{
        state: string;
        totalOrders: number;
        delivered: number;
        rto: number;
        deliveryRate: number;
        profit: number;
        loss: number;
      }>;
    }>;
  }> {
    // Get orders within date range
    let orders = await this.getOrders(storeId);
    
    // Helper to convert UTC date to IST date string (YYYY-MM-DD)
    // This matches the dashboard's date filtering logic for consistency
    const getISTDateString = (utcDate: Date): string => {
      const istOffset = 5.5 * 60 * 60 * 1000; // 5:30 in milliseconds
      const istDate = new Date(utcDate.getTime() + istOffset);
      return istDate.toISOString().split('T')[0]; // YYYY-MM-DD
    };
    
    // Apply date filters using IST date string comparison
    if (startDate || endDate) {
      const startDateStr = startDate ? startDate.toISOString().split('T')[0] : null;
      const endDateStr = endDate ? endDate.toISOString().split('T')[0] : null;
      
      orders = orders.filter(o => {
        const orderDate = o.orderDate instanceof Date ? o.orderDate : new Date(o.orderDate);
        const orderDateIST = getISTDateString(orderDate);
        
        if (startDateStr && orderDateIST < startDateStr) return false;
        if (endDateStr && orderDateIST > endDateStr) return false;
        return true;
      });
    }

    // Get products for this store
    const products = await this.getProducts(storeId);
    const productMap = new Map(products.map(p => [p.productId, p]));
    const productTitleMap = new Map(products.map(p => [p.title?.toLowerCase(), p]));

    // Aggregate stats by product and state
    type ProductStats = {
      productId: string;
      productTitle: string;
      imageUrl: string | null;
      cogs: string | null;
      dbProductId: number | null;
      totalOrders: number;
      delivered: number;
      rto: number;
      ndr: number;
      lost: number;
      stateStats: Map<string, { total: number; delivered: number; rto: number; ndr: number; lost: number; profit: number; loss: number }>;
    };

    const productStats = new Map<string, ProductStats>();

    for (const order of orders) {
      const statusLower = order.status?.toLowerCase();
      const isDelivered = statusLower === 'delivered';
      const isRto = statusLower === 'rto';
      const isLost = statusLower === 'lost';
      const isNdr = statusLower === 'ndr' || statusLower === 'in transit' || statusLower === 'intransit';

      const state = order.customerState || 'Unknown';
      
      // Parse items
      let items = order.items as any;
      if (typeof items === 'string') {
        try {
          items = JSON.parse(items);
        } catch {
          continue;
        }
      }
      
      if (!Array.isArray(items)) continue;
      
      // Calculate profit/loss per item for this order
      const itemCount = items.length || 1;
      const orderProfit = isDelivered 
        ? (Number(order.sellingPrice || 0) - Number(order.cogs || 0) - Number(order.shippingCost || 0) - Number(order.adCost || 0)) / itemCount
        : 0;
      // RTO loss = Shipping + Ads (product is returned)
      // Lost loss = COGS + Shipping + Ads (product is gone)
      let orderLoss = 0;
      if (isRto) {
        orderLoss = (Number(order.shippingCost || 0) + Number(order.adCost || 0)) / itemCount;
      } else if (isLost) {
        orderLoss = (Number(order.cogs || 0) + Number(order.shippingCost || 0) + Number(order.adCost || 0)) / itemCount;
      }

      for (const item of items) {
        const productId = item.productId || item.product_id;
        const title = item.title || item.name || 'Unknown Product';
        
        // Try to match with product catalog
        let matchedProduct = productId ? productMap.get(String(productId)) : null;
        if (!matchedProduct && title) {
          matchedProduct = productTitleMap.get(title.toLowerCase());
        }

        const key = matchedProduct?.productId || title;
        
        if (!productStats.has(key)) {
          productStats.set(key, {
            productId: key,
            productTitle: matchedProduct?.title || title,
            imageUrl: matchedProduct?.imageUrl || null,
            cogs: matchedProduct?.cogs || null,
            dbProductId: matchedProduct?.id || null,
            totalOrders: 0,
            delivered: 0,
            rto: 0,
            ndr: 0,
            lost: 0,
            stateStats: new Map(),
          });
        }

        const stats = productStats.get(key)!;
        stats.totalOrders++;
        if (isDelivered) stats.delivered++;
        if (isRto) stats.rto++;
        if (isNdr) stats.ndr++;
        if (isLost) stats.lost++;

        // Update state stats (only for finalized orders: Delivered, RTO, NDR, Lost)
        if (isDelivered || isRto || isNdr || isLost) {
          if (!stats.stateStats.has(state)) {
            stats.stateStats.set(state, { total: 0, delivered: 0, rto: 0, ndr: 0, lost: 0, profit: 0, loss: 0 });
          }
          const stateData = stats.stateStats.get(state)!;
          stateData.total++;
          if (isDelivered) {
            stateData.delivered++;
            stateData.profit += orderProfit;
          }
          if (isRto) {
            stateData.rto++;
            stateData.loss += orderLoss;
          }
          if (isNdr) {
            stateData.ndr++;
          }
          if (isLost) {
            stateData.lost++;
            stateData.loss += orderLoss;
          }
        }
      }
    }

    // Convert to array and calculate delivery rates
    const result = Array.from(productStats.values()).map(stats => {
      // Delivery rate = Delivered / (Delivered + RTO) - NDR excluded from calculation
      const finalizedOrders = stats.delivered + stats.rto;
      return {
        productId: stats.productId,
        productTitle: stats.productTitle,
        imageUrl: stats.imageUrl,
        cogs: stats.cogs,
        dbProductId: stats.dbProductId,
        totalOrders: stats.totalOrders,
        delivered: stats.delivered,
        rto: stats.rto,
        ndr: stats.ndr,
        lost: stats.lost,
        deliveryRate: finalizedOrders > 0 ? Math.round((stats.delivered / finalizedOrders) * 100) : 0,
        profit: 0,
        loss: 0,
        states: Array.from(stats.stateStats.entries())
          .map(([state, data]) => {
            const stateFinalizedOrders = data.delivered + data.rto;
            return {
              state,
              totalOrders: data.total,
              delivered: data.delivered,
              rto: data.rto,
              ndr: data.ndr,
              lost: data.lost,
              deliveryRate: stateFinalizedOrders > 0 ? Math.round((data.delivered / stateFinalizedOrders) * 100) : 0,
              profit: data.profit,
              loss: data.loss,
            };
          })
          .sort((a, b) => b.totalOrders - a.totalOrders),
      };
    });
    
    // Calculate profit/loss totals for each product
    for (const product of result) {
      product.profit = product.states.reduce((sum, s) => sum + s.profit, 0);
      product.loss = product.states.reduce((sum, s) => sum + s.loss, 0);
    }

    // Sort by total orders descending
    result.sort((a, b) => b.totalOrders - a.totalOrders);

    return { products: result };
  }

  // Marketing Wallets (per-store billing)
  async getMarketingWallet(userId: string): Promise<MarketingWallet | undefined> {
    // Fallback to first wallet for the user (backwards compat)
    const [wallet] = await db.select()
      .from(schema.marketingWallets)
      .where(eq(schema.marketingWallets.userId, userId))
      .orderBy(schema.marketingWallets.id)
      .limit(1);
    return wallet;
  }

  async getMarketingWalletByStoreId(storeId: number): Promise<MarketingWallet | undefined> {
    const [wallet] = await db.select()
      .from(schema.marketingWallets)
      .where(eq(schema.marketingWallets.storeId, storeId));
    return wallet;
  }

  async getMarketingWalletById(walletId: number): Promise<MarketingWallet | undefined> {
    const [wallet] = await db.select()
      .from(schema.marketingWallets)
      .where(eq(schema.marketingWallets.id, walletId));
    return wallet;
  }

  async getMarketingWalletsByUserId(userId: string): Promise<MarketingWallet[]> {
    return db.select()
      .from(schema.marketingWallets)
      .where(eq(schema.marketingWallets.userId, userId))
      .orderBy(schema.marketingWallets.id);
  }

  async getAllMarketingWallets(): Promise<MarketingWallet[]> {
    return db.select()
      .from(schema.marketingWallets)
      .orderBy(desc(schema.marketingWallets.createdAt));
  }

  async createMarketingWallet(data: InsertMarketingWallet): Promise<MarketingWallet> {
    const [wallet] = await db.insert(schema.marketingWallets)
      .values(data)
      .returning();
    return wallet;
  }

  async updateMarketingWallet(walletId: number, updates: Partial<InsertMarketingWallet>): Promise<MarketingWallet | undefined> {
    const [updated] = await db.update(schema.marketingWallets)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.marketingWallets.id, walletId))
      .returning();
    return updated;
  }

  async updateWalletBalance(
    walletId: number,
    amount: string,
    type: string,
    reason: string,
    performedBy?: string,
    relatedMonth?: Date
  ): Promise<WalletTransaction> {
    const wallet = await this.getMarketingWalletById(walletId);
    if (!wallet) {
      throw new Error("Wallet not found");
    }

    const amountNum = parseFloat(amount);
    const currentBalance = parseFloat(wallet.balance);
    let newBalance: number;

    if (type === 'credit' || type === 'reconciliation_credit') {
      newBalance = currentBalance + amountNum;
    } else {
      newBalance = currentBalance - amountNum;
    }

    // Update wallet balance
    await db.update(schema.marketingWallets)
      .set({ 
        balance: newBalance.toFixed(2),
        updatedAt: new Date(),
        status: newBalance < 0 ? 'paused' : 'active'
      })
      .where(eq(schema.marketingWallets.id, walletId));

    // Create transaction log
    const [transaction] = await db.insert(schema.walletTransactions)
      .values({
        walletId,
        type,
        amount,
        balanceAfter: newBalance.toFixed(2),
        reason,
        performedBy,
        relatedMonth,
      })
      .returning();

    return transaction;
  }

  // Wallet Transactions
  async getWalletTransactions(walletId: number): Promise<WalletTransaction[]> {
    return db.select()
      .from(schema.walletTransactions)
      .where(eq(schema.walletTransactions.walletId, walletId))
      .orderBy(desc(schema.walletTransactions.createdAt));
  }

  async getWalletTransactionsByMonth(walletId: number, monthStart: Date): Promise<WalletTransaction[]> {
    const monthEnd = new Date(monthStart);
    monthEnd.setMonth(monthEnd.getMonth() + 1);
    
    return db.select()
      .from(schema.walletTransactions)
      .where(and(
        eq(schema.walletTransactions.walletId, walletId),
        gte(schema.walletTransactions.createdAt, monthStart),
        lte(schema.walletTransactions.createdAt, monthEnd)
      ))
      .orderBy(desc(schema.walletTransactions.createdAt));
  }

  // Revenue Slabs
  async getRevenueSlabs(): Promise<RevenueSlab[]> {
    return db.select()
      .from(schema.revenueSlabs)
      .where(eq(schema.revenueSlabs.isActive, true))
      .orderBy(schema.revenueSlabs.minRevenue);
  }

  async createRevenueSlab(slab: InsertRevenueSlab): Promise<RevenueSlab> {
    const [created] = await db.insert(schema.revenueSlabs)
      .values(slab)
      .returning();
    return created;
  }

  async updateRevenueSlab(id: number, updates: Partial<InsertRevenueSlab>): Promise<RevenueSlab | undefined> {
    const [updated] = await db.update(schema.revenueSlabs)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.revenueSlabs.id, id))
      .returning();
    return updated;
  }

  async deleteRevenueSlab(id: number): Promise<void> {
    await db.update(schema.revenueSlabs)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.revenueSlabs.id, id));
  }

  // User Slab Overrides (per-store)
  async getUserSlabOverride(userId: string): Promise<UserSlabOverride | undefined> {
    // Backwards compat: find first override for user
    const [override] = await db.select()
      .from(schema.userSlabOverrides)
      .where(eq(schema.userSlabOverrides.userId, userId))
      .orderBy(schema.userSlabOverrides.id)
      .limit(1);
    return override;
  }

  async getSlabOverrideByStoreId(storeId: number): Promise<UserSlabOverride | undefined> {
    const [override] = await db.select()
      .from(schema.userSlabOverrides)
      .where(eq(schema.userSlabOverrides.storeId, storeId));
    return override;
  }

  async getAllUserSlabOverrides(): Promise<UserSlabOverride[]> {
    return db.select().from(schema.userSlabOverrides);
  }

  async setUserSlabOverride(
    userId: string,
    customSlabs: Array<{ minRevenue: number; maxRevenue: number | null; feePercent: number }> | null,
    customMinimumFee: string | null,
    storeId?: number
  ): Promise<UserSlabOverride> {
    // Look up by storeId first if provided, otherwise by userId
    let existing: UserSlabOverride | undefined;
    if (storeId) {
      existing = await this.getSlabOverrideByStoreId(storeId);
    }
    if (!existing) {
      existing = await this.getUserSlabOverride(userId);
    }
    
    if (existing) {
      const [updated] = await db.update(schema.userSlabOverrides)
        .set({ 
          customSlabs: customSlabs as any,
          customMinimumFee,
          storeId: storeId ?? existing.storeId,
          updatedAt: new Date()
        })
        .where(eq(schema.userSlabOverrides.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db.insert(schema.userSlabOverrides)
      .values({
        userId,
        storeId,
        customSlabs: customSlabs as any,
        customMinimumFee,
      })
      .returning();
    return created;
  }

  // Daily Billing Logs
  async createDailyBillingLog(log: InsertDailyBillingLog): Promise<DailyBillingLog> {
    const [created] = await db.insert(schema.dailyBillingLogs)
      .values(log)
      .returning();
    return created;
  }

  async getDailyBillingLogs(walletId: number, monthStart: Date): Promise<DailyBillingLog[]> {
    const monthEnd = new Date(monthStart);
    monthEnd.setMonth(monthEnd.getMonth() + 1);
    
    return db.select()
      .from(schema.dailyBillingLogs)
      .where(and(
        eq(schema.dailyBillingLogs.walletId, walletId),
        gte(schema.dailyBillingLogs.billingDate, monthStart),
        lte(schema.dailyBillingLogs.billingDate, monthEnd)
      ))
      .orderBy(desc(schema.dailyBillingLogs.billingDate));
  }

  async getLatestDailyBillingLog(walletId: number): Promise<DailyBillingLog | undefined> {
    const [log] = await db.select()
      .from(schema.dailyBillingLogs)
      .where(eq(schema.dailyBillingLogs.walletId, walletId))
      .orderBy(desc(schema.dailyBillingLogs.billingDate))
      .limit(1);
    return log;
  }

  async getDailyBillingLogById(logId: number): Promise<DailyBillingLog | undefined> {
    const [log] = await db.select()
      .from(schema.dailyBillingLogs)
      .where(eq(schema.dailyBillingLogs.id, logId));
    return log;
  }

  async updateDailyBillingLog(logId: number, updates: Partial<InsertDailyBillingLog>): Promise<DailyBillingLog | undefined> {
    const [updated] = await db.update(schema.dailyBillingLogs)
      .set(updates)
      .where(eq(schema.dailyBillingLogs.id, logId))
      .returning();
    return updated;
  }

  // Monthly Reconciliation
  async createMonthlyReconciliation(data: InsertMonthlyReconciliation): Promise<MonthlyBillingReconciliation> {
    const [created] = await db.insert(schema.monthlyBillingReconciliation)
      .values(data)
      .returning();
    return created;
  }

  async getMonthlyReconciliation(walletId: number, billingMonth: Date): Promise<MonthlyBillingReconciliation | undefined> {
    const [record] = await db.select()
      .from(schema.monthlyBillingReconciliation)
      .where(and(
        eq(schema.monthlyBillingReconciliation.walletId, walletId),
        eq(schema.monthlyBillingReconciliation.billingMonth, billingMonth)
      ));
    return record;
  }

  // Billing Helpers
  async getUserMtdRevenue(userId: string, monthStart: Date, monthEnd: Date): Promise<number> {
    // Get user's store(s) and sum their revenue
    const stores = await this.getStoresByUserId(userId);
    if (stores.length === 0) return 0;

    let totalRevenue = 0;
    for (const store of stores) {
      totalRevenue += await this.getStoreMtdRevenue(store.id, monthStart, monthEnd);
    }
    return totalRevenue;
  }

  async getStoreMtdRevenue(storeId: number, monthStart: Date, monthEnd: Date): Promise<number> {
    // Gross Revenue: subtotal + discounts (non-cancelled orders only)
    // This matches Shopify's Gross Sales metric
    const startDateStr = monthStart.toISOString().split('T')[0];
    const endDateStr = monthEnd.toISOString().split('T')[0];
    
    const result = await db.select({
      revenue: drizzleSql<number>`coalesce(sum(
        case when LOWER(status) != 'cancelled' then
          case when coalesce(subtotal_price::numeric, 0) > 0 
            then coalesce(subtotal_price::numeric, 0) + coalesce(total_discounts::numeric, 0)
            else coalesce(selling_price::numeric, 0) + coalesce(total_discounts::numeric, 0)
          end
        else 0
        end
      ), 0)::numeric`
    })
    .from(schema.orders)
    .where(and(
      eq(schema.orders.storeId, storeId),
      drizzleSql`DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date`,
      drizzleSql`DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date`
    ));

    return parseFloat(result[0]?.revenue?.toString() || '0');
  }

  async getApplicableSlab(userId: string, revenue: number, storeId?: number): Promise<{ minRevenue: number; maxRevenue: number | null; feePercent: number } | null> {
    // Check for store-specific overrides first if storeId provided
    let override: schema.UserSlabOverride | undefined;
    if (storeId) {
      override = await this.getSlabOverrideByStoreId(storeId);
    }
    // Fall back to user-level override
    if (!override) {
      override = await this.getUserSlabOverride(userId);
    }
    
    if (override?.customSlabs && override.customSlabs.length > 0) {
      for (const slab of override.customSlabs) {
        if (revenue >= slab.minRevenue && (slab.maxRevenue === null || revenue < slab.maxRevenue)) {
          return slab;
        }
      }
    }

    // Fall back to global slabs
    const slabs = await this.getRevenueSlabs();
    for (const slab of slabs) {
      const minRev = parseFloat(slab.minRevenue);
      const maxRev = slab.maxRevenue ? parseFloat(slab.maxRevenue) : null;
      if (revenue >= minRev && (maxRev === null || revenue < maxRev)) {
        return {
          minRevenue: minRev,
          maxRevenue: maxRev,
          feePercent: parseFloat(slab.feePercent)
        };
      }
    }

    return null;
  }

  // Marketing Analytics - Fast SQL Aggregation
  // UPDATED: Now uses same net_revenue calculation as dashboard KPIs for consistency
  async getMarketingAnalyticsAggregated(storeIds: number[], startDate: Date, endDate: Date): Promise<Array<{
    storeId: number;
    revenue: number;
    adSpend: number;
    orderCount: number;
    deliveredCount: number;
  }>> {
    if (storeIds.length === 0) return [];

    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    // SQL aggregation for orders by store within date range
    // USES SAME Gross Revenue FORMULA AS getOrderKPIsSQL and billing (subtotal + discounts for non-cancelled)
    const orderStats = await db.select({
      storeId: schema.orders.storeId,
      orderCount: drizzleSql<number>`count(*)::int`,
      deliveredCount: drizzleSql<number>`count(*) filter (where LOWER(status) = 'delivered')::int`,
      revenue: drizzleSql<number>`coalesce(sum(
        case when LOWER(status) != 'cancelled' then
          case when coalesce(subtotal_price::numeric, 0) > 0 
            then coalesce(subtotal_price::numeric, 0) + coalesce(total_discounts::numeric, 0)
            else coalesce(selling_price::numeric, 0) + coalesce(total_discounts::numeric, 0)
          end
        else 0 end
      ), 0)::numeric`
    })
      .from(schema.orders)
      .where(and(
        inArray(schema.orders.storeId, storeIds),
        drizzleSql`DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') >= ${startDateStr}::date`,
        drizzleSql`DATE(order_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata') <= ${endDateStr}::date`
      ))
      .groupBy(schema.orders.storeId);

    // SQL aggregation for ad spend by store within date range
    const adSpendStats = await db.select({
      storeId: schema.adSpend.storeId,
      totalSpend: drizzleSql<number>`coalesce(sum(spend::numeric), 0)::numeric`
    })
      .from(schema.adSpend)
      .where(and(
        inArray(schema.adSpend.storeId, storeIds),
        gte(schema.adSpend.date, startDate),
        lte(schema.adSpend.date, endDate)
      ))
      .groupBy(schema.adSpend.storeId);

    // Create lookup maps
    const adSpendMap = new Map(adSpendStats.map(a => [a.storeId, Number(a.totalSpend) || 0]));

    // Combine results
    const results: Array<{
      storeId: number;
      revenue: number;
      adSpend: number;
      orderCount: number;
      deliveredCount: number;
    }> = [];

    // Add stores that have orders
    for (const stat of orderStats) {
      results.push({
        storeId: stat.storeId,
        revenue: Number(stat.revenue) || 0,
        adSpend: adSpendMap.get(stat.storeId) || 0,
        orderCount: stat.orderCount || 0,
        deliveredCount: stat.deliveredCount || 0
      });
    }

    // Add stores that only have ad spend (no orders in date range)
    for (const ad of adSpendStats) {
      if (!results.find(r => r.storeId === ad.storeId)) {
        results.push({
          storeId: ad.storeId,
          revenue: 0,
          adSpend: Number(ad.totalSpend) || 0,
          orderCount: 0,
          deliveredCount: 0
        });
      }
    }

    return results;
  }

  // Meta Optimization
  async getMetaOptimizationRule(storeId: number, adAccountId: string): Promise<schema.MetaOptimizationRule | undefined> {
    const [rule] = await db.select()
      .from(schema.metaOptimizationRules)
      .where(and(
        eq(schema.metaOptimizationRules.storeId, storeId),
        eq(schema.metaOptimizationRules.adAccountId, adAccountId)
      ));
    return rule;
  }

  async getMetaOptimizationRules(storeId: number): Promise<schema.MetaOptimizationRule[]> {
    return db.select()
      .from(schema.metaOptimizationRules)
      .where(eq(schema.metaOptimizationRules.storeId, storeId));
  }

  async createMetaOptimizationRule(rule: schema.InsertMetaOptimizationRule): Promise<schema.MetaOptimizationRule> {
    const [created] = await db.insert(schema.metaOptimizationRules)
      .values(rule)
      .returning();
    return created;
  }

  async updateMetaOptimizationRule(ruleId: number, updates: Partial<schema.InsertMetaOptimizationRule>): Promise<schema.MetaOptimizationRule | undefined> {
    const [updated] = await db.update(schema.metaOptimizationRules)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.metaOptimizationRules.id, ruleId))
      .returning();
    return updated;
  }

  async deleteMetaOptimizationRule(ruleId: number): Promise<void> {
    await db.delete(schema.metaOptimizationRules)
      .where(eq(schema.metaOptimizationRules.id, ruleId));
  }

  // Meta Momentum Tracking
  async getMetaRoasMomentum(ruleId: number, campaignId: string): Promise<schema.MetaRoasMomentum | undefined> {
    const [momentum] = await db.select()
      .from(schema.metaRoasMomentum)
      .where(and(
        eq(schema.metaRoasMomentum.ruleId, ruleId),
        eq(schema.metaRoasMomentum.campaignId, campaignId)
      ));
    return momentum;
  }

  async upsertMetaRoasMomentum(data: schema.InsertMetaRoasMomentum): Promise<schema.MetaRoasMomentum> {
    const existing = await this.getMetaRoasMomentum(data.ruleId, data.campaignId);
    
    if (existing) {
      const [updated] = await db.update(schema.metaRoasMomentum)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(schema.metaRoasMomentum.id, existing.id))
        .returning();
      return updated;
    }
    
    const [created] = await db.insert(schema.metaRoasMomentum)
      .values(data)
      .returning();
    return created;
  }

  // Meta Optimization Logs
  async createMetaOptimizationLog(log: schema.InsertMetaOptimizationLog): Promise<schema.MetaOptimizationLog> {
    const [created] = await db.insert(schema.metaOptimizationLogs)
      .values(log)
      .returning();
    return created;
  }

  async getMetaOptimizationLogs(ruleId: number, limit: number = 100): Promise<schema.MetaOptimizationLog[]> {
    return db.select()
      .from(schema.metaOptimizationLogs)
      .where(eq(schema.metaOptimizationLogs.ruleId, ruleId))
      .orderBy(desc(schema.metaOptimizationLogs.createdAt))
      .limit(limit);
  }

  // Marketing Wallet helpers
  async getMarketingWalletByUserId(userId: string): Promise<MarketingWallet | undefined> {
    const [wallet] = await db.select()
      .from(schema.marketingWallets)
      .where(eq(schema.marketingWallets.userId, userId));
    return wallet;
  }

  async rechargeMarketingWallet(walletId: number, amount: number, description: string): Promise<WalletTransaction> {
    const wallet = await this.getMarketingWalletById(walletId);
    if (!wallet) {
      throw new Error("Wallet not found");
    }
    
    const currentBalance = parseFloat(wallet.balance);
    const newBalance = currentBalance + amount;
    
    await db.update(schema.marketingWallets)
      .set({ balance: String(newBalance) })
      .where(eq(schema.marketingWallets.id, walletId));
    
    const [transaction] = await db.insert(schema.walletTransactions)
      .values({
        walletId,
        type: "credit",
        amount: String(amount),
        balanceAfter: String(newBalance),
        reason: description,
      })
      .returning();
    
    return transaction;
  }

  // User updates
  async updateUser(userId: string, updates: Partial<User>): Promise<User | undefined> {
    const [updated] = await db.update(schema.users)
      .set(updates)
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  // Recharge Requests
  async createRechargeRequest(request: schema.InsertRechargeRequest): Promise<schema.RechargeRequest> {
    const [created] = await db.insert(schema.rechargeRequests)
      .values(request)
      .returning();
    return created;
  }

  async getRechargeRequestsByUser(userId: string): Promise<schema.RechargeRequest[]> {
    return db.select()
      .from(schema.rechargeRequests)
      .where(eq(schema.rechargeRequests.userId, userId))
      .orderBy(desc(schema.rechargeRequests.createdAt));
  }

  async getPendingRechargeRequests(): Promise<schema.RechargeRequest[]> {
    return db.select()
      .from(schema.rechargeRequests)
      .where(eq(schema.rechargeRequests.status, "pending"))
      .orderBy(schema.rechargeRequests.createdAt);
  }

  async getAllRechargeRequests(): Promise<schema.RechargeRequest[]> {
    return db.select()
      .from(schema.rechargeRequests)
      .orderBy(desc(schema.rechargeRequests.createdAt));
  }

  async updateRechargeRequest(id: number, updates: Partial<schema.RechargeRequest>): Promise<schema.RechargeRequest | undefined> {
    const [updated] = await db.update(schema.rechargeRequests)
      .set(updates)
      .where(eq(schema.rechargeRequests.id, id))
      .returning();
    return updated;
  }

  // FAQ Methods
  async getAllFaqs(): Promise<schema.Faq[]> {
    return db.select()
      .from(schema.faqs)
      .where(eq(schema.faqs.isActive, true))
      .orderBy(desc(schema.faqs.usageCount));
  }

  async searchFaqs(query: string): Promise<schema.Faq | null> {
    const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    
    const faqs = await db.select()
      .from(schema.faqs)
      .where(eq(schema.faqs.isActive, true));
    
    let bestMatch: schema.Faq | null = null;
    let bestScore = 0;
    
    for (const faq of faqs) {
      let score = 0;
      const keywords = faq.keywords.map(k => k.toLowerCase());
      const questionWords = faq.question.toLowerCase().split(/\s+/);
      
      for (const word of queryWords) {
        if (keywords.some(k => k.includes(word) || word.includes(k))) {
          score += 3;
        }
        if (questionWords.some(q => q.includes(word) || word.includes(q))) {
          score += 1;
        }
      }
      
      if (score > bestScore && score >= 2) {
        bestScore = score;
        bestMatch = faq;
      }
    }
    
    return bestMatch;
  }

  async incrementFaqUsage(faqId: number): Promise<void> {
    await db.update(schema.faqs)
      .set({ usageCount: drizzleSql`${schema.faqs.usageCount} + 1` })
      .where(eq(schema.faqs.id, faqId));
  }

  async createFaq(faq: schema.InsertFaq): Promise<schema.Faq> {
    const [created] = await db.insert(schema.faqs)
      .values(faq)
      .returning();
    return created;
  }

  async logChatMessage(sessionId: string, userMessage: string, botResponse: string, source: string, faqId?: number): Promise<void> {
    await db.insert(schema.chatMessages)
      .values({
        sessionId,
        userMessage,
        botResponse,
        source,
        faqId: faqId || null,
      });
  }
}

export const storage = new DatabaseStorage();
