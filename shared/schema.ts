import { sql } from "drizzle-orm";
import { pgTable, text, varchar, serial, integer, timestamp, json, numeric, uniqueIndex, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  username: text("username"), // Optional, kept for backwards compatibility
  password: text("password"), // Optional, now using OTP auth
  role: text("role").default("user").notNull(), // user, admin
  plan: text("plan").default("free").notNull(), // free, starter, pro
  trialEndsAt: timestamp("trial_ends_at"), // null if no trial or trial ended
  subscriptionEndsAt: timestamp("subscription_ends_at"), // null if free tier
  monthlyOrderCount: integer("monthly_order_count").default(0).notNull(),
  orderCountResetAt: timestamp("order_count_reset_at").defaultNow().notNull(),
  tourCompleted: boolean("tour_completed").default(false).notNull(),
  activeStoreId: integer("active_store_id"), // Currently selected store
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
  lastCsvFilename: text("last_csv_filename"),
  lastCsvUpdateDate: timestamp("last_csv_update_date"),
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
  price: numeric("price", { precision: 10, scale: 2 }),
  cogs: numeric("cogs", { precision: 10, scale: 2 }),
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
  sellingPrice: numeric("selling_price", { precision: 10, scale: 2 }).notNull(),
  cogs: numeric("cogs", { precision: 10, scale: 2 }).notNull(),
  shippingCost: numeric("shipping_cost", { precision: 10, scale: 2 }).notNull(),
  adCost: numeric("ad_cost", { precision: 10, scale: 2 }).notNull(),
  profit: numeric("profit", { precision: 10, scale: 2 }).notNull(),
  paymentMethod: text("payment_method").notNull(),
  // Shopify financial fields for accurate analytics (matching Shopify exactly)
  subtotalPrice: numeric("subtotal_price", { precision: 12, scale: 2 }).default("0"), // Line items total after discounts
  totalDiscounts: numeric("total_discounts", { precision: 12, scale: 2 }).default("0"), // Total discount amount
  totalTax: numeric("total_tax", { precision: 12, scale: 2 }).default("0"), // Total tax amount
  totalShippingPrice: numeric("total_shipping_price", { precision: 12, scale: 2 }).default("0"), // Total shipping
  totalRefunds: numeric("total_refunds", { precision: 12, scale: 2 }).default("0"), // Total refunded amount
  // Tracking/AWB fields from Shopify fulfillment data
  trackingNumber: text("tracking_number"), // AWB number
  trackingCompany: text("tracking_company"), // Courier/carrier name
  trackingUrl: text("tracking_url"), // Tracking URL
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  storeOrderIdx: uniqueIndex("store_order_idx").on(table.storeId, table.orderId),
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
  storeId: integer("store_id").references(() => stores.id).notNull().unique(),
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
