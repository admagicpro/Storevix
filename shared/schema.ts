import { sql } from "drizzle-orm";
import { pgTable, text, varchar, serial, integer, timestamp, json, numeric, uniqueIndex, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  username: text("username"), // Optional, kept for backwards compatibility
  password: text("password"), // Optional, now using OTP auth
  role: text("role").default("user").notNull(), // user, admin
  plan: text("plan").default("free").notNull(), // free, starter, pro
  planPriceInr: integer("plan_price_inr").default(0), // Plan price: 0=free, 999=starter, 1999=pro
  planExpiresAt: timestamp("plan_expires_at"), // When current plan period expires (null=free/no expiry)
  trialEndsAt: timestamp("trial_ends_at"), // null if no trial or trial ended
  subscriptionEndsAt: timestamp("subscription_ends_at"), // null if free tier
  lastPaymentId: text("last_payment_id"), // Payment reference ID
  lastPaymentAt: timestamp("last_payment_at"), // When last payment was made
  shopifySubscriptionId: text("shopify_subscription_id"), // Shopify Billing subscription ID
  shopifyChargeId: text("shopify_charge_id"), // Shopify Billing charge ID
  monthlyOrderCount: integer("monthly_order_count").default(0).notNull(),
  orderCountResetAt: timestamp("order_count_reset_at").defaultNow().notNull(),
  tourCompleted: boolean("tour_completed").default(false).notNull(),
  activeStoreId: integer("active_store_id"), // Currently selected store
  canUseTokenConnection: boolean("can_use_token_connection").default(false).notNull(), // Admin-controlled: allow manual token entry
  bonusDays: integer("bonus_days").default(0).notNull(), // Admin-granted extra data access days
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const otpCodes = pgTable("otp_codes", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const stores = pgTable("stores", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id"),
  name: text("name").notNull(),
  shopifyStoreName: text("shopify_store_name"), // Auto-fetched from Shopify API
  shopifyUrl: text("shopify_url"),
  shopifyAccessToken: text("shopify_access_token"),
  shopifyApiKey: text("shopify_api_key"),
  shopifyApiSecret: text("shopify_api_secret"),
  metaAdAccountId: text("meta_ad_account_id"),
  metaAccessToken: text("meta_access_token"),
  // Shiprocket API integration (only store token, not password)
  shiprocketEmail: text("shiprocket_email"),
  shiprocketToken: text("shiprocket_token"),
  shiprocketTokenExpiresAt: timestamp("shiprocket_token_expires_at"),
  // ExpressFly API integration (only store token, not password)
  expressflyEmail: text("expressfly_email"),
  expressflyToken: text("expressfly_token"),
  expressflyTokenExpiresAt: timestamp("expressfly_token_expires_at"),
  // Delhivery API integration (token-based, no password stored)
  delhiveryApiToken: text("delhivery_api_token"),
  // iThinkLogistics API integration
  ithinkAccessToken: text("ithink_access_token"),
  ithinkSecretKey: text("ithink_secret_key"),
  lastCsvFilename: text("last_csv_filename"),
  lastCsvUpdateDate: timestamp("last_csv_update_date"),
  // Last sync timestamps for each source
  shopifyLastSyncedAt: timestamp("shopify_last_synced_at"),
  shiprocketLastSyncedAt: timestamp("shiprocket_last_synced_at"),
  delhiveryLastSyncedAt: timestamp("delhivery_last_synced_at"),
  expressflyLastSyncedAt: timestamp("expressfly_last_synced_at"),
  ithinkLastSyncedAt: timestamp("ithink_last_synced_at"),
  csvLastImportedAt: timestamp("csv_last_imported_at"),
  onboardingDismissed: boolean("onboarding_dismissed").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  productId: text("product_id").notNull(),
  variantId: text("variant_id"),
  title: text("title").notNull(),
  sku: text("sku"),
  imageUrl: text("image_url"),
  price: numeric("price", { precision: 14, scale: 2 }),
  cogs: numeric("cogs", { precision: 14, scale: 2 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  orderId: text("order_id").notNull(),
  orderNumber: text("order_number").notNull(),
  orderDate: timestamp("order_date").notNull(),
  status: text("status").notNull(),
  statusFromCsv: text("status_from_csv").default("false").notNull(),
  statusUpdatedAt: timestamp("status_updated_at"),
  customerState: text("customer_state"),
  items: json("items").$type<Array<{
    productId: string;
    name: string;
    variant: string;
    quantity: number;
    image: string;
    sku: string;
  }>>().notNull(),
  sellingPrice: numeric("selling_price", { precision: 14, scale: 2 }).notNull(),
  cogs: numeric("cogs", { precision: 14, scale: 2 }).notNull(),
  shippingCost: numeric("shipping_cost", { precision: 14, scale: 2 }).notNull(),
  adCost: numeric("ad_cost", { precision: 14, scale: 2 }).notNull(),
  profit: numeric("profit", { precision: 14, scale: 2 }).notNull(),
  paymentMethod: text("payment_method").notNull(),
  // Shopify financial fields for accurate analytics (matching Shopify exactly)
  subtotalPrice: numeric("subtotal_price", { precision: 12, scale: 2 }).default("0"), // Line items total after discounts
  totalDiscounts: numeric("total_discounts", { precision: 12, scale: 2 }).default("0"), // Total discount amount
  totalTax: numeric("total_tax", { precision: 12, scale: 2 }).default("0"), // Total tax amount
  totalShippingPrice: numeric("total_shipping_price", { precision: 12, scale: 2 }).default("0"), // Total shipping
  totalRefunds: numeric("total_refunds", { precision: 12, scale: 2 }).default("0"), // Total refunded amount
  cancelledAt: timestamp("cancelled_at"), // When the order was cancelled/refunded (for returns calculation by date)
  // Tracking/AWB fields from Shopify fulfillment data
  trackingNumber: text("tracking_number"), // AWB number
  trackingCompany: text("tracking_company"), // Courier/carrier name
  trackingUrl: text("tracking_url"), // Tracking URL
  // Status source tracking - where the delivery status came from
  statusSource: text("status_source").default("shopify"), // shipping_api, csv_import, shopify, webhook
  // Final status locking - once Delivered/RTO from shipping provider, order is locked
  isFinal: boolean("is_final").default(false), // true = order is finalized (Delivered/RTO), no more updates
  finalStatusSource: text("final_status_source"), // shipping_api, csv_import, shopify - locked forever when finalized
  lastSyncedAt: timestamp("last_synced_at"), // last time this order was synced
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  storeOrderIdx: uniqueIndex("store_order_idx").on(table.storeId, table.orderId),
  storeDateIdx: index("store_date_idx").on(table.storeId, table.orderDate),
  storeStatusIdx: index("store_status_idx").on(table.storeId, table.status),
  orderDateIdx: index("order_date_idx").on(table.orderDate),
  storeIsFinalIdx: index("store_is_final_idx").on(table.storeId, table.isFinal), // Fast filter for active orders
}));

export const costSettings = pgTable("cost_settings", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  fixedShippingCost: numeric("fixed_shipping_cost", { precision: 10, scale: 2 }).default("100"),
  fallbackCogs: numeric("fallback_cogs", { precision: 10, scale: 2 }).default("30"),
  fallbackCogsType: text("fallback_cogs_type").default("percentage"),
  manualAdSpend: numeric("manual_ad_spend", { precision: 10, scale: 2 }).default("500"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const packingLogs = pgTable("packing_logs", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").references(() => orders.id).notNull(),
  packedBy: text("packed_by"),
  packedAt: timestamp("packed_at").defaultNow().notNull(),
});

export const csvMappings = pgTable("csv_mappings", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  courierName: text("courier_name").notNull(),
  mappingRules: json("mapping_rules").$type<Record<string, string>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const adSpend = pgTable("ad_spend", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  date: timestamp("date").notNull(),
  adAccountId: text("ad_account_id"),
  campaignId: text("campaign_id"),
  campaignName: text("campaign_name"),
  adsetId: text("adset_id"),
  adsetName: text("adset_name"),
  spend: numeric("spend", { precision: 10, scale: 2 }).notNull(),
  impressions: integer("impressions").default(0),
  clicks: integer("clicks").default(0),
  currency: text("currency").default("INR"),
  source: text("source").default("meta"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const metaConnections = pgTable("meta_connections", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  metaUserId: text("meta_user_id").notNull(),
  metaUserName: text("meta_user_name"),
  adAccountId: text("ad_account_id").notNull(),
  adAccountName: text("ad_account_name"),
  adAccountIds: text("ad_account_ids").array(),
  adAccountsJson: text("ad_accounts_json"),
  accessToken: text("access_token").notNull(),
  tokenExpiresAt: timestamp("token_expires_at"),
  lastSyncedAt: timestamp("last_synced_at"),
  status: text("status").default("active").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const adSpendMonthly = pgTable("ad_spend_monthly", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  monthStart: timestamp("month_start").notNull(),
  totalSpend: numeric("total_spend", { precision: 12, scale: 2 }).notNull(),
  orderCount: integer("order_count").notNull(),
  adCostPerOrder: numeric("ad_cost_per_order", { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  storeMonthIdx: uniqueIndex("store_month_idx").on(table.storeId, table.monthStart),
}));

export const dashboardLayouts = pgTable("dashboard_layouts", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  layout: json("layout").$type<Array<{
    i: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }>>().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  storeLayoutIdx: uniqueIndex("store_layout_idx").on(table.storeId),
}));

export const coupons = pgTable("coupons", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  userId: varchar("user_id").references(() => users.id),
  discountPercent: integer("discount_percent").notNull(),
  discountType: text("discount_type").default("percentage").notNull(),
  validForPlan: text("valid_for_plan").default("pro"),
  maxUses: integer("max_uses").default(1),
  usedCount: integer("used_count").default(0).notNull(),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const platformPricing = pgTable("platform_pricing", {
  id: serial("id").primaryKey(),
  pricingModel: text("pricing_model").default("fixed").notNull(),
  starterMonthlyPrice: numeric("starter_monthly_price", { precision: 10, scale: 2 }).default("19"),
  proMonthlyPrice: numeric("pro_monthly_price", { precision: 10, scale: 2 }).default("35"),
  basePrice: numeric("base_price", { precision: 10, scale: 2 }).default("0"),
  pricePerOrder: numeric("price_per_order", { precision: 10, scale: 4 }).default("0"),
  tier1Limit: integer("tier1_limit").default(500),
  tier1Price: numeric("tier1_price", { precision: 10, scale: 2 }).default("19"),
  tier2Limit: integer("tier2_limit").default(2000),
  tier2Price: numeric("tier2_price", { precision: 10, scale: 2 }).default("35"),
  tier3Limit: integer("tier3_limit").default(5000),
  tier3Price: numeric("tier3_price", { precision: 10, scale: 2 }).default("49"),
  autoUpgrade: boolean("auto_upgrade").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userDiscounts = pgTable("user_discounts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id).notNull(),
  discountPercent: integer("discount_percent").notNull(),
  reason: text("reason"),
  appliedBy: varchar("applied_by").references(() => users.id),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const webhookConfigs = pgTable("webhook_configs", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull().unique(),
  secretKey: text("secret_key").notNull(),
  isEnabled: boolean("is_enabled").default(true).notNull(),
  fieldMappings: json("field_mappings").$type<{
    orderNumber?: string;
    awb?: string;
    status?: string;
  }>(),
  statusMappings: json("status_mappings").$type<Record<string, string>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const webhookLogs = pgTable("webhook_logs", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  source: text("source"),
  requestBody: json("request_body"),
  orderNumber: text("order_number"),
  awb: text("awb"),
  statusReceived: text("status_received"),
  statusMapped: text("status_mapped"),
  success: boolean("success").default(false).notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertWebhookConfigSchema = createInsertSchema(webhookConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertWebhookLogSchema = createInsertSchema(webhookLogs).omit({
  id: true,
  createdAt: true,
});

export const insertUserSchema = createInsertSchema(users).pick({
  email: true,
});

export const insertOtpCodeSchema = createInsertSchema(otpCodes).omit({
  id: true,
  used: true,
  createdAt: true,
});

export const insertStoreSchema = createInsertSchema(stores).omit({
  id: true,
  createdAt: true,
}).partial({ userId: true });

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOrderSchema = createInsertSchema(orders).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateOrderSchema = createInsertSchema(orders).omit({
  id: true,
  storeId: true,
  orderId: true,
  createdAt: true,
  updatedAt: true,
}).partial();

export const insertCostSettingsSchema = createInsertSchema(costSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateCostSettingsSchema = createInsertSchema(costSettings).omit({
  id: true,
  storeId: true,
  createdAt: true,
  updatedAt: true,
}).partial();

export const insertPackingLogSchema = createInsertSchema(packingLogs).omit({
  id: true,
  packedAt: true,
});

export const insertCsvMappingSchema = createInsertSchema(csvMappings).omit({
  id: true,
  createdAt: true,
});

export const insertAdSpendSchema = createInsertSchema(adSpend).omit({
  id: true,
  createdAt: true,
});

export const insertDashboardLayoutSchema = createInsertSchema(dashboardLayouts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Store = typeof stores.$inferSelect;
export type InsertStore = z.infer<typeof insertStoreSchema>;

export type Product = typeof products.$inferSelect;
export type InsertProduct = z.infer<typeof insertProductSchema>;

export type Order = typeof orders.$inferSelect;
export type InsertOrder = z.infer<typeof insertOrderSchema>;
export type UpdateOrder = z.infer<typeof updateOrderSchema>;

export type CostSettings = typeof costSettings.$inferSelect;
export type InsertCostSettings = z.infer<typeof insertCostSettingsSchema>;
export type UpdateCostSettings = z.infer<typeof updateCostSettingsSchema>;

export type PackingLog = typeof packingLogs.$inferSelect;
export type InsertPackingLog = z.infer<typeof insertPackingLogSchema>;

export type CsvMapping = typeof csvMappings.$inferSelect;
export type InsertCsvMapping = z.infer<typeof insertCsvMappingSchema>;

export type AdSpend = typeof adSpend.$inferSelect;
export type InsertAdSpend = z.infer<typeof insertAdSpendSchema>;

export type DashboardLayout = typeof dashboardLayouts.$inferSelect;
export type InsertDashboardLayout = z.infer<typeof insertDashboardLayoutSchema>;

export const insertMetaConnectionSchema = createInsertSchema(metaConnections).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateMetaConnectionSchema = createInsertSchema(metaConnections).omit({
  id: true,
  storeId: true,
  createdAt: true,
  updatedAt: true,
}).partial();

export const insertAdSpendMonthlySchema = createInsertSchema(adSpendMonthly).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type MetaConnection = typeof metaConnections.$inferSelect;
export type InsertMetaConnection = z.infer<typeof insertMetaConnectionSchema>;
export type UpdateMetaConnection = z.infer<typeof updateMetaConnectionSchema>;

export type AdSpendMonthly = typeof adSpendMonthly.$inferSelect;
export type InsertAdSpendMonthly = z.infer<typeof insertAdSpendMonthlySchema>;

export type OtpCode = typeof otpCodes.$inferSelect;
export type InsertOtpCode = z.infer<typeof insertOtpCodeSchema>;

export const insertCouponSchema = createInsertSchema(coupons).omit({
  id: true,
  usedCount: true,
  createdAt: true,
});

export const insertPlatformPricingSchema = createInsertSchema(platformPricing).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updatePlatformPricingSchema = createInsertSchema(platformPricing).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).partial();

export const insertUserDiscountSchema = createInsertSchema(userDiscounts).omit({
  id: true,
  createdAt: true,
});

export type Coupon = typeof coupons.$inferSelect;
export type InsertCoupon = z.infer<typeof insertCouponSchema>;

export type PlatformPricing = typeof platformPricing.$inferSelect;
export type InsertPlatformPricing = z.infer<typeof insertPlatformPricingSchema>;
export type UpdatePlatformPricing = z.infer<typeof updatePlatformPricingSchema>;

export type UserDiscount = typeof userDiscounts.$inferSelect;
export type InsertUserDiscount = z.infer<typeof insertUserDiscountSchema>;

export const ADMIN_EMAIL = "osmgrowthfactory@gmail.com";

// Marketing Services Billing System
// Per-store billing: each store has its own wallet
// Note: storeId is nullable for backwards compatibility during migration
export const marketingWallets = pgTable("marketing_wallets", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id).notNull(), // Owner of the store (not unique - user can have multiple stores)
  storeId: integer("store_id").references(() => stores.id).unique(), // Each store has one wallet (nullable for migration)
  balance: numeric("balance", { precision: 12, scale: 2 }).default("0").notNull(),
  isEnabled: boolean("is_enabled").default(false).notNull(),
  minimumFee: numeric("minimum_fee", { precision: 10, scale: 2 }).default("20000"), // ₹20,000 default
  status: text("status").default("active").notNull(), // active, paused (low balance), disabled
  walletStartDate: timestamp("wallet_start_date"), // When billing period starts for calculation
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const walletTransactions = pgTable("wallet_transactions", {
  id: serial("id").primaryKey(),
  walletId: integer("wallet_id").references(() => marketingWallets.id).notNull(),
  type: text("type").notNull(), // credit, debit, fee_deduction, reconciliation_credit, reconciliation_debit
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  balanceAfter: numeric("balance_after", { precision: 12, scale: 2 }).notNull(),
  reason: text("reason"),
  performedBy: varchar("performed_by").references(() => users.id), // Admin who made the change
  relatedMonth: timestamp("related_month"), // For fee deductions, which month it's for
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Recharge Requests - User requests recharge, admin approves/rejects
export const rechargeRequests = pgTable("recharge_requests", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id).notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  screenshotUrl: text("screenshot_url"), // URL to uploaded payment screenshot
  status: text("status").default("pending").notNull(), // pending, approved, rejected
  adminNote: text("admin_note"), // Optional note from admin (reason for rejection, etc.)
  processedBy: varchar("processed_by").references(() => users.id), // Admin who processed request
  processedAt: timestamp("processed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const revenueSlabs = pgTable("revenue_slabs", {
  id: serial("id").primaryKey(),
  minRevenue: numeric("min_revenue", { precision: 14, scale: 2 }).notNull(), // e.g., 0
  maxRevenue: numeric("max_revenue", { precision: 14, scale: 2 }), // null = unlimited
  feePercent: numeric("fee_percent", { precision: 5, scale: 2 }).notNull(), // e.g., 3.00 for 3%
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Per-store slab overrides (custom fee slabs per store)
// Note: storeId is optional for backwards compatibility, userId is used as fallback
export const userSlabOverrides = pgTable("user_slab_overrides", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id).notNull(), // Owner (still used for lookup)
  storeId: integer("store_id").references(() => stores.id), // Per-store overrides (optional for backwards compat)
  customSlabs: json("custom_slabs").$type<Array<{
    minRevenue: number;
    maxRevenue: number | null;
    feePercent: number;
  }>>(),
  customMinimumFee: numeric("custom_minimum_fee", { precision: 10, scale: 2 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const dailyBillingLogs = pgTable("daily_billing_logs", {
  id: serial("id").primaryKey(),
  walletId: integer("wallet_id").references(() => marketingWallets.id).notNull(),
  billingDate: timestamp("billing_date").notNull(),
  entryType: text("entry_type").default("DAILY_FEE").notNull(), // DAILY_FEE, MINIMUM_FEE_ADJUSTMENT, RECHARGE
  mtdRevenue: numeric("mtd_revenue", { precision: 14, scale: 2 }).notNull(), // Month-to-date revenue snapshot
  applicableSlab: text("applicable_slab").notNull(), // e.g., "0-10L at 3%"
  feePercent: numeric("fee_percent", { precision: 5, scale: 2 }).notNull(),
  feeDue: numeric("fee_due", { precision: 12, scale: 2 }), // revenue_mtd × slab% (calculated fee)
  totalFeeDeductedMtd: numeric("total_fee_deducted_mtd", { precision: 12, scale: 2 }), // Total deducted so far this month
  expectedMonthlyFee: numeric("expected_monthly_fee", { precision: 12, scale: 2 }).notNull(),
  dailyDeduction: numeric("daily_deduction", { precision: 12, scale: 2 }).notNull(),
  cumulativeDeductions: numeric("cumulative_deductions", { precision: 12, scale: 2 }).notNull(),
  note: text("note"), // Explanation when deduction is 0 or for adjustments
  success: boolean("success").default(true).notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const monthlyBillingReconciliation = pgTable("monthly_billing_reconciliation", {
  id: serial("id").primaryKey(),
  walletId: integer("wallet_id").references(() => marketingWallets.id).notNull(),
  billingMonth: timestamp("billing_month").notNull(), // First day of month
  totalRevenue: numeric("total_revenue", { precision: 14, scale: 2 }).notNull(),
  finalFeePercent: numeric("final_fee_percent", { precision: 5, scale: 2 }).notNull(),
  calculatedFee: numeric("calculated_fee", { precision: 12, scale: 2 }).notNull(),
  totalDeducted: numeric("total_deducted", { precision: 12, scale: 2 }).notNull(),
  adjustment: numeric("adjustment", { precision: 12, scale: 2 }).notNull(), // positive = credit, negative = debit
  adjustmentType: text("adjustment_type"), // credit, debit, none
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Meta Ads ROAS Optimization Engine Tables
export const metaOptimizationRules = pgTable("meta_optimization_rules", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").references(() => stores.id).notNull(),
  adAccountId: text("ad_account_id").notNull(),
  isEnabled: boolean("is_enabled").default(false).notNull(),
  targetRoas: numeric("target_roas", { precision: 5, scale: 2 }).default("3.0").notNull(),
  targetCpp: numeric("target_cpp", { precision: 10, scale: 2 }).default("5.0").notNull(),
  maxAccountBudget: numeric("max_account_budget", { precision: 12, scale: 2 }).default("200.0").notNull(),
  minCampaignBudget: numeric("min_campaign_budget", { precision: 10, scale: 2 }).default("2.0").notNull(),
  maxHourlyBudgetChange: numeric("max_hourly_budget_change", { precision: 5, scale: 2 }).default("0.15").notNull(),
  enableMomentumScaling: boolean("enable_momentum_scaling").default(true).notNull(),
  enableNewCampaignProtection: boolean("enable_new_campaign_protection").default(true).notNull(),
  newCampaignProtectionHours: integer("new_campaign_protection_hours").default(48).notNull(),
  lastOptimizedAt: timestamp("last_optimized_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  storeAdAccountIdx: uniqueIndex("store_ad_account_idx").on(table.storeId, table.adAccountId),
}));

export const metaRoasMomentum = pgTable("meta_roas_momentum", {
  id: serial("id").primaryKey(),
  ruleId: integer("rule_id").references(() => metaOptimizationRules.id).notNull(),
  campaignId: text("campaign_id").notNull(),
  consecutiveHoursAboveTarget: integer("consecutive_hours_above_target").default(0).notNull(),
  currentTargetRoas: numeric("current_target_roas", { precision: 5, scale: 2 }).notNull(),
  lastScore: numeric("last_score", { precision: 10, scale: 4 }),
  lastRoas: numeric("last_roas", { precision: 8, scale: 4 }),
  lastCpp: numeric("last_cpp", { precision: 10, scale: 2 }),
  lastEvaluatedAt: timestamp("last_evaluated_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  ruleCampaignIdx: uniqueIndex("rule_campaign_idx").on(table.ruleId, table.campaignId),
}));

export const metaOptimizationLogs = pgTable("meta_optimization_logs", {
  id: serial("id").primaryKey(),
  ruleId: integer("rule_id").references(() => metaOptimizationRules.id).notNull(),
  campaignId: text("campaign_id").notNull(),
  campaignName: text("campaign_name"),
  actionType: text("action_type").notNull(), // budget_increase, budget_decrease, soft_shutdown, momentum_adjust, suggestion
  previousBudget: numeric("previous_budget", { precision: 12, scale: 2 }),
  newBudget: numeric("new_budget", { precision: 12, scale: 2 }),
  roas: numeric("roas", { precision: 8, scale: 4 }),
  cpp: numeric("cpp", { precision: 10, scale: 2 }),
  score: numeric("score", { precision: 10, scale: 4 }),
  reason: text("reason"),
  success: boolean("success").default(true).notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Insert schemas for Marketing Services
export const insertMarketingWalletSchema = createInsertSchema(marketingWallets).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertWalletTransactionSchema = createInsertSchema(walletTransactions).omit({
  id: true,
  createdAt: true,
});

export const insertRevenueSlabSchema = createInsertSchema(revenueSlabs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserSlabOverrideSchema = createInsertSchema(userSlabOverrides).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertDailyBillingLogSchema = createInsertSchema(dailyBillingLogs).omit({
  id: true,
  createdAt: true,
});

export const insertMonthlyReconciliationSchema = createInsertSchema(monthlyBillingReconciliation).omit({
  id: true,
  createdAt: true,
});

// Insert schemas for Meta Optimization
export const insertMetaOptimizationRuleSchema = createInsertSchema(metaOptimizationRules).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMetaRoasMomentumSchema = createInsertSchema(metaRoasMomentum).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMetaOptimizationLogSchema = createInsertSchema(metaOptimizationLogs).omit({
  id: true,
  createdAt: true,
});

// Types for Marketing Services
export type MarketingWallet = typeof marketingWallets.$inferSelect;
export type InsertMarketingWallet = z.infer<typeof insertMarketingWalletSchema>;

export type WalletTransaction = typeof walletTransactions.$inferSelect;
export type InsertWalletTransaction = z.infer<typeof insertWalletTransactionSchema>;

export const insertRechargeRequestSchema = createInsertSchema(rechargeRequests).omit({
  id: true,
  createdAt: true,
  processedAt: true,
});
export type RechargeRequest = typeof rechargeRequests.$inferSelect;
export type InsertRechargeRequest = z.infer<typeof insertRechargeRequestSchema>;

export type RevenueSlab = typeof revenueSlabs.$inferSelect;
export type InsertRevenueSlab = z.infer<typeof insertRevenueSlabSchema>;

export type UserSlabOverride = typeof userSlabOverrides.$inferSelect;
export type InsertUserSlabOverride = z.infer<typeof insertUserSlabOverrideSchema>;

export type DailyBillingLog = typeof dailyBillingLogs.$inferSelect;
export type InsertDailyBillingLog = z.infer<typeof insertDailyBillingLogSchema>;

export type MonthlyBillingReconciliation = typeof monthlyBillingReconciliation.$inferSelect;
export type InsertMonthlyReconciliation = z.infer<typeof insertMonthlyReconciliationSchema>;

// Types for Meta Optimization
export type MetaOptimizationRule = typeof metaOptimizationRules.$inferSelect;
export type InsertMetaOptimizationRule = z.infer<typeof insertMetaOptimizationRuleSchema>;

export type MetaRoasMomentum = typeof metaRoasMomentum.$inferSelect;
export type InsertMetaRoasMomentum = z.infer<typeof insertMetaRoasMomentumSchema>;

export type MetaOptimizationLog = typeof metaOptimizationLogs.$inferSelect;
export type InsertMetaOptimizationLog = z.infer<typeof insertMetaOptimizationLogSchema>;

// Hourly Billing Logs for Marketing Services (runs every hour instead of daily)
export const hourlyBillingLogs = pgTable("hourly_billing_logs", {
  id: serial("id").primaryKey(),
  walletId: integer("wallet_id").references(() => marketingWallets.id).notNull(),
  billingHour: timestamp("billing_hour").notNull(), // The hour this billing is for
  mtdRevenue: numeric("mtd_revenue", { precision: 14, scale: 2 }).notNull(),
  applicableSlabDescription: text("applicable_slab_description").notNull(),
  feePercent: numeric("fee_percent", { precision: 5, scale: 2 }).notNull(),
  correctMonthlyFee: numeric("correct_monthly_fee", { precision: 12, scale: 2 }).notNull(), // What fee should be for MTD
  previousDeductions: numeric("previous_deductions", { precision: 12, scale: 2 }).notNull(), // Already deducted this month
  hourlyDeduction: numeric("hourly_deduction", { precision: 12, scale: 2 }).notNull(), // Deducted this hour
  totalDeductionsAfter: numeric("total_deductions_after", { precision: 12, scale: 2 }).notNull(),
  balanceAfter: numeric("balance_after", { precision: 12, scale: 2 }).notNull(),
  action: text("action").notNull(), // debit, credit (if overcharged), pause (insufficient balance)
  success: boolean("success").default(true).notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Paygic Payment Tracking
export const paygicPayments = pgTable("paygic_payments", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id).notNull(),
  paymentType: text("payment_type").notNull(), // plan_subscription, wallet_recharge
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  currency: text("currency").default("INR").notNull(),
  status: text("status").default("pending").notNull(), // pending, success, failed
  paygicOrderId: text("paygic_order_id"), // Paygic's order ID
  paygicTransactionId: text("paygic_transaction_id"), // Paygic's transaction ID
  planType: text("plan_type"), // starter, pro (for plan_subscription)
  walletId: integer("wallet_id"), // For wallet_recharge
  callbackReceived: boolean("callback_received").default(false).notNull(),
  callbackData: json("callback_data"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertHourlyBillingLogSchema = createInsertSchema(hourlyBillingLogs).omit({
  id: true,
  createdAt: true,
});

export const insertPaygicPaymentSchema = createInsertSchema(paygicPayments).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type HourlyBillingLog = typeof hourlyBillingLogs.$inferSelect;
export type InsertHourlyBillingLog = z.infer<typeof insertHourlyBillingLogSchema>;

export type PaygicPayment = typeof paygicPayments.$inferSelect;
export type InsertPaygicPayment = z.infer<typeof insertPaygicPaymentSchema>;

// Plan pricing constants (INR) - Usage-based on monthly order volume
export const PLAN_PRICES_INR = {
  free: 0,
  basic: 499,
  growth: 1499,
  pro: 2999,
  custom: 0, // Custom pricing handled manually
} as const;

// Monthly order limits by plan
export const PLAN_ORDER_LIMITS = {
  free: 100,
  basic: 400,
  growth: 1500,
  pro: 5000, // Fair usage limit
  custom: Infinity, // No limit for custom plans
} as const;

// Plan types
export type PlanType = 'free' | 'basic' | 'growth' | 'pro' | 'custom';

// Date range limits by plan (in days) - Legacy, kept for backwards compatibility
export const PLAN_DATE_RANGE_LIMITS = {
  free: 7,      // Last 7 days only
  basic: 30,    // Last 30 days
  growth: 90,   // Last 90 days
  pro: null,    // Unlimited
  custom: null, // Unlimited
} as const;

// Get recommended plan based on order count
export function getRecommendedPlan(orderCount: number): PlanType {
  if (orderCount <= PLAN_ORDER_LIMITS.free) return 'free';
  if (orderCount <= PLAN_ORDER_LIMITS.basic) return 'basic';
  if (orderCount <= PLAN_ORDER_LIMITS.growth) return 'growth';
  if (orderCount <= PLAN_ORDER_LIMITS.pro) return 'pro';
  return 'custom';
}

// Get usage percentage for current plan
export function getUsagePercentage(orderCount: number, plan: PlanType): number {
  const limit = PLAN_ORDER_LIMITS[plan];
  if (limit === Infinity) return 0;
  return Math.round((orderCount / limit) * 100);
}

// Check if user has exceeded their plan limit
export function hasExceededPlanLimit(orderCount: number, plan: PlanType): boolean {
  const limit = PLAN_ORDER_LIMITS[plan];
  if (limit === Infinity) return false;
  return orderCount > limit;
}

// Check if user is approaching limit (80% threshold)
export function isApproachingLimit(orderCount: number, plan: PlanType): boolean {
  const limit = PLAN_ORDER_LIMITS[plan];
  if (limit === Infinity) return false;
  return orderCount >= limit * 0.8 && orderCount <= limit;
}

// Check if user is in soft limit zone (100-110%)
export function isInSoftLimitZone(orderCount: number, plan: PlanType): boolean {
  const limit = PLAN_ORDER_LIMITS[plan];
  if (limit === Infinity) return false;
  return orderCount > limit && orderCount <= limit * 1.1;
}

// Check if hard limit reached (>110%)
export function hasReachedHardLimit(orderCount: number, plan: PlanType): boolean {
  const limit = PLAN_ORDER_LIMITS[plan];
  if (limit === Infinity) return false;
  return orderCount > limit * 1.1;
}

// FAQ table for chat support
export const faqs = pgTable("faqs", {
  id: serial("id").primaryKey(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  keywords: text("keywords").array().notNull(),
  category: text("category").default("general"),
  isActive: boolean("is_active").default(true).notNull(),
  usageCount: integer("usage_count").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertFaqSchema = createInsertSchema(faqs).omit({ id: true, createdAt: true, updatedAt: true, usageCount: true });
export type InsertFaq = z.infer<typeof insertFaqSchema>;
export type Faq = typeof faqs.$inferSelect;

// Chat messages for logging AI fallback usage
export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  userMessage: text("user_message").notNull(),
  botResponse: text("bot_response").notNull(),
  source: text("source").notNull(), // 'faq' or 'ai'
  faqId: integer("faq_id").references(() => faqs.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ChatMessage = typeof chatMessages.$inferSelect;
