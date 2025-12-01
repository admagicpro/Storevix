import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq, desc, and, like, or, gte, lte, sql as drizzleSql } from "drizzle-orm";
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
} from "@shared/schema";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql, { schema });

export interface IStorage {
  // Users
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  completeTour(userId: string): Promise<void>;
  updateUserPlan(userId: string, plan: string, trialEndsAt?: Date): Promise<void>;
  activateTrial(userId: string, trialEndsAt: Date): Promise<boolean>;
  incrementOrderCount(userId: string): Promise<number>;
  incrementOrderCountBy(userId: string, count: number): Promise<number>;
  resetMonthlyOrderCount(userId: string): Promise<void>;
  getUserOrderLimit(plan: string): number | null;
  isUserOnTrial(user: User): boolean;
  getEffectivePlan(user: User): string;
  canCreateOrder(user: User, currentOrderCount: number): { allowed: boolean; reason?: string };

  // Stores
  getStore(id: number): Promise<Store | undefined>;
  getStoreByUserId(userId: string): Promise<Store | undefined>;
  getStores(): Promise<Store[]>;
  createStore(store: InsertStore): Promise<Store>;
  getDefaultStore(): Promise<Store | undefined>;

  // Products
  getProducts(storeId: number): Promise<Product[]>;
  getProduct(id: number): Promise<Product | undefined>;
  getProductsWithoutCogs(storeId: number): Promise<Product[]>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product | undefined>;
  bulkCreateProducts(products: InsertProduct[]): Promise<Product[]>;

  // Orders
  getOrders(storeId: number): Promise<Order[]>;
  getOrder(id: number): Promise<Order | undefined>;
  getOrderByOrderId(storeId: number, orderId: string): Promise<Order | undefined>;
  getOrdersByPattern(orderNumberPattern: string): Promise<Order[]>;
  createOrder(order: InsertOrder): Promise<Order>;
  updateOrder(id: number, order: UpdateOrder): Promise<Order | undefined>;
  bulkUpdateOrderStatus(updates: Array<{ orderId: string; status: string; storeId: number }>): Promise<void>;
  deleteDemoOrders(storeId: number): Promise<number>;
  deleteDemoProducts(storeId: number): Promise<number>;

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
  deleteAdSpendByDateRange(storeId: number, startDate: Date, endDate: Date): Promise<void>;
  deleteAdSpendBySource(storeId: number, source: string): Promise<void>;

  // Meta Connections
  getMetaConnection(storeId: number): Promise<MetaConnection | undefined>;
  createMetaConnection(connection: InsertMetaConnection): Promise<MetaConnection>;
  updateMetaConnection(storeId: number, connection: UpdateMetaConnection): Promise<MetaConnection | undefined>;
  deleteMetaConnection(storeId: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // Users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const hashedPassword = await bcrypt.hash(insertUser.password, 10);
    const [user] = await db.insert(schema.users).values({
      ...insertUser,
      password: hashedPassword,
    }).returning();
    return user;
  }

  async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(password, hashedPassword);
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

  canCreateOrder(user: User, currentOrderCount: number): { allowed: boolean; reason?: string } {
    const effectivePlan = this.getEffectivePlan(user);
    const limit = this.getUserOrderLimit(effectivePlan);
    
    // null = unlimited
    if (limit === null) {
      return { allowed: true };
    }
    
    if (currentOrderCount >= limit) {
      return { 
        allowed: false, 
        reason: `Order limit of ${limit} reached for ${effectivePlan} plan. Upgrade to continue.`
      };
    }
    
    return { allowed: true };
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
      case 'free':
        return 500;
      case 'starter':
      case 'pro':
        return null; // null = unlimited
      default:
        return 500;
    }
  }

  isUserOnTrial(user: User): boolean {
    if (!user.trialEndsAt) return false;
    return new Date() < new Date(user.trialEndsAt);
  }

  getEffectivePlan(user: User): string {
    // If on active trial, treat as the trial plan level
    if (this.isUserOnTrial(user)) {
      return 'starter'; // Trial gives Starter benefits
    }
    return user.plan || 'free';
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

  async getStores(): Promise<Store[]> {
    return db.select().from(schema.stores);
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

  async getProduct(id: number): Promise<Product | undefined> {
    const [product] = await db.select().from(schema.products).where(eq(schema.products.id, id));
    return product;
  }

  async getProductsWithoutCogs(storeId: number): Promise<Product[]> {
    return db.select().from(schema.products)
      .where(and(
        eq(schema.products.storeId, storeId),
        eq(schema.products.cogs, null as any)
      ));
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

  async getOrdersByPattern(orderNumberPattern: string): Promise<Order[]> {
    // Search by orderNumber (display name like "#SH1458") not orderId (internal Shopify ID)
    return db.select().from(schema.orders)
      .where(like(schema.orders.orderNumber, `%${orderNumberPattern}%`));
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

  async updateUserPlanByAdmin(userId: string, plan: string): Promise<User | undefined> {
    const [updated] = await db.update(schema.users)
      .set({ plan })
      .where(eq(schema.users.id, userId))
      .returning();
    return updated;
  }

  // Meta Connections
  async getMetaConnection(storeId: number): Promise<MetaConnection | undefined> {
    const [connection] = await db.select()
      .from(schema.metaConnections)
      .where(eq(schema.metaConnections.storeId, storeId));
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

  async deleteMetaConnection(storeId: number): Promise<void> {
    await db.delete(schema.metaConnections)
      .where(eq(schema.metaConnections.storeId, storeId));
  }
}

export const storage = new DatabaseStorage();
