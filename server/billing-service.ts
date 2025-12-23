import { storage } from "./storage";
import type { MarketingWallet, DailyBillingLog } from "@shared/schema";

interface FeeCalculationResult {
  mtdRevenue: number;
  applicableSlab: string;
  feePercent: number;
  feeDue: number; // revenue_mtd × slab%
  totalFeeDeductedMtd: number; // Total deducted so far this month
  pendingFee: number; // feeDue - totalFeeDeductedMtd
  dailyDeduction: number; // max(0, pendingFee)
  expectedMonthlyFee: number;
  cumulativeDeductions: number;
  isPaused: boolean; // True when previous deductions cover today's fee
  note?: string; // Explanation for pause or adjustments
  success: boolean;
  errorMessage?: string;
}

export async function calculateDailyFee(userId: string): Promise<FeeCalculationResult | null> {
  const wallet = await storage.getMarketingWallet(userId);
  if (!wallet || !wallet.isEnabled || wallet.status === "disabled") {
    return null;
  }

  // IMPORTANT: Require admin to set wallet start date before billing runs
  if (!wallet.walletStartDate) {
    return {
      mtdRevenue: 0,
      applicableSlab: "Not configured",
      feePercent: 0,
      feeDue: 0,
      totalFeeDeductedMtd: 0,
      pendingFee: 0,
      dailyDeduction: 0,
      expectedMonthlyFee: 0,
      cumulativeDeductions: 0,
      isPaused: true,
      note: "Billing start date not configured by admin",
      success: false,
      errorMessage: "Wallet start date not configured",
    };
  }

  const now = new Date();
  let monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  
  // If walletStartDate is set and is within the current month, use it as the start date
  const walletStart = new Date(wallet.walletStartDate);
  if (walletStart.getFullYear() === now.getFullYear() && 
      walletStart.getMonth() === now.getMonth() && 
      walletStart > monthStart) {
    monthStart = walletStart;
  }

  const mtdRevenue = await storage.getUserMtdRevenue(userId, monthStart, monthEnd);
  
  const applicableSlab = await storage.getApplicableSlab(userId, mtdRevenue);
  if (!applicableSlab) {
    return {
      mtdRevenue,
      applicableSlab: "No slab found",
      feePercent: 0,
      feeDue: 0,
      totalFeeDeductedMtd: 0,
      pendingFee: 0,
      dailyDeduction: 0,
      expectedMonthlyFee: 0,
      cumulativeDeductions: 0,
      isPaused: false,
      success: false,
      errorMessage: "No applicable revenue slab found",
    };
  }

  const feePercent = applicableSlab.feePercent;
  
  // INCREMENTAL FORMULA: fee_due = revenue_mtd × slab%
  const feeDue = mtdRevenue * (feePercent / 100);

  // Get minimum fee configuration
  const minimumFee = parseFloat(wallet.minimumFee || "20000");
  const override = await storage.getUserSlabOverride(userId);
  const customMinFee = override?.customMinimumFee ? parseFloat(override.customMinimumFee) : null;
  const effectiveMinFee = customMinFee !== null ? customMinFee : minimumFee;

  // Expected monthly fee (for reference, minimum applied at month-end)
  const expectedMonthlyFee = Math.max(feeDue, effectiveMinFee);

  // Get total already deducted this month
  const billingLogs = await storage.getDailyBillingLogs(wallet.id, monthStart);
  const totalFeeDeductedMtd = billingLogs.reduce(
    (sum, log) => sum + parseFloat(log.dailyDeduction || "0"),
    0
  );

  // INCREMENTAL DEDUCTION: pending_fee = fee_due - total_deducted_mtd
  const pendingFee = feeDue - totalFeeDeductedMtd;
  
  // Daily deduction = max(0, pending_fee)
  // If pending_fee <= 0, previous deductions cover today's fee (pause period)
  const dailyDeduction = Math.max(0, pendingFee);
  const isPaused = pendingFee <= 0;

  const slabLabel = applicableSlab.maxRevenue
    ? `₹${(applicableSlab.minRevenue / 100000).toFixed(1)}L - ₹${(applicableSlab.maxRevenue / 100000).toFixed(1)}L @ ${feePercent}%`
    : `₹${(applicableSlab.minRevenue / 100000).toFixed(1)}L+ @ ${feePercent}%`;

  const note = isPaused 
    ? `Previous deductions (₹${totalFeeDeductedMtd.toFixed(0)}) cover today's fee (₹${feeDue.toFixed(0)})`
    : undefined;

  return {
    mtdRevenue,
    applicableSlab: slabLabel,
    feePercent,
    feeDue,
    totalFeeDeductedMtd,
    pendingFee,
    dailyDeduction,
    expectedMonthlyFee,
    cumulativeDeductions: totalFeeDeductedMtd,
    isPaused,
    note,
    success: true,
  };
}

export async function processDailyBilling(userId: string): Promise<DailyBillingLog | null> {
  const wallet = await storage.getMarketingWallet(userId);
  if (!wallet || !wallet.isEnabled || wallet.status === "disabled") {
    return null;
  }

  const calculation = await calculateDailyFee(userId);
  if (!calculation) {
    return null;
  }

  // Skip billing if start date not configured
  if (!calculation.success && calculation.errorMessage === "Wallet start date not configured") {
    return null;
  }

  const currentBalance = parseFloat(wallet.balance);
  const willGoNegative = calculation.dailyDeduction > currentBalance;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  // Only deduct from wallet if there's a pending fee (not in pause period)
  if (calculation.dailyDeduction > 0) {
    await storage.updateWalletBalance(
      wallet.id,
      calculation.dailyDeduction.toFixed(2),
      "fee_deduction",
      `Daily marketing fee for ${now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}${willGoNegative ? " (balance went negative)" : ""}`,
      undefined,
      monthStart
    );
  }

  // Calculate totals AFTER applying today's deduction for consistency
  const newTotalDeductedMtd = calculation.totalFeeDeductedMtd + calculation.dailyDeduction;
  const newBalance = currentBalance - calculation.dailyDeduction;

  // Build note: prioritize pause note, then negative balance note
  let note: string | null = null;
  if (calculation.isPaused && calculation.note) {
    note = calculation.note;
  } else if (willGoNegative) {
    note = `Balance went negative: ₹${newBalance.toFixed(2)}`;
  }

  const log = await storage.createDailyBillingLog({
    walletId: wallet.id,
    billingDate: now,
    entryType: "DAILY_FEE",
    mtdRevenue: calculation.mtdRevenue.toFixed(2),
    applicableSlab: calculation.applicableSlab,
    feePercent: calculation.feePercent.toFixed(2),
    feeDue: calculation.feeDue.toFixed(2),
    totalFeeDeductedMtd: newTotalDeductedMtd.toFixed(2), // AFTER today's deduction
    expectedMonthlyFee: calculation.expectedMonthlyFee.toFixed(2),
    dailyDeduction: calculation.dailyDeduction.toFixed(2),
    cumulativeDeductions: newTotalDeductedMtd.toFixed(2), // Same as totalFeeDeductedMtd for consistency
    note,
    success: true,
    errorMessage: null,
  });

  return log;
}

export async function runDailyBillingForAllUsers(): Promise<{
  processed: number;
  successful: number;
  failed: number;
  paused: number;
}> {
  const wallets = await storage.getAllMarketingWallets();
  const enabledWallets = wallets.filter((w) => w.isEnabled && w.status !== "disabled");

  let processed = 0;
  let successful = 0;
  let failed = 0;
  let paused = 0;

  for (const wallet of enabledWallets) {
    processed++;
    
    const log = await processDailyBilling(wallet.userId);
    
    if (!log) {
      failed++;
    } else if (log.success) {
      successful++;
    } else {
      paused++;
    }
  }

  return { processed, successful, failed, paused };
}

export async function runMonthEndReconciliation(userId: string): Promise<{
  success: boolean;
  adjustment: number;
  adjustmentType: string;
  message: string;
} | null> {
  const wallet = await storage.getMarketingWallet(userId);
  if (!wallet || !wallet.isEnabled) {
    return null;
  }

  const now = new Date();
  // Canonical first-of-month date for reconciliation key (idempotency)
  const canonicalMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

  // Effective start date for revenue calculation (respects walletStartDate)
  let revenueStartDate = canonicalMonthStart;
  if (wallet.walletStartDate) {
    const walletStart = new Date(wallet.walletStartDate);
    if (walletStart.getFullYear() === now.getFullYear() && 
        walletStart.getMonth() === now.getMonth() && 
        walletStart > canonicalMonthStart) {
      revenueStartDate = walletStart;
    }
  }

  // Use canonical date for reconciliation lookup to ensure idempotency
  const existingReconciliation = await storage.getMonthlyReconciliation(wallet.id, canonicalMonthStart);
  if (existingReconciliation) {
    return {
      success: false,
      adjustment: 0,
      adjustmentType: "none",
      message: "Reconciliation already completed for this month",
    };
  }

  // Use effective start date for revenue calculation
  const totalRevenue = await storage.getUserMtdRevenue(userId, revenueStartDate, monthEnd);
  
  const applicableSlab = await storage.getApplicableSlab(userId, totalRevenue);
  if (!applicableSlab) {
    return {
      success: false,
      adjustment: 0,
      adjustmentType: "none",
      message: "No applicable slab found",
    };
  }

  const feePercent = applicableSlab.feePercent;
  const percentageFee = totalRevenue * (feePercent / 100);

  const minimumFee = parseFloat(wallet.minimumFee || "20000");
  const override = await storage.getUserSlabOverride(userId);
  const customMinFee = override?.customMinimumFee ? parseFloat(override.customMinimumFee) : null;
  const effectiveMinFee = customMinFee !== null ? customMinFee : minimumFee;

  // Check if minimum fee applies
  const isMinimumFeeApplied = percentageFee < effectiveMinFee;
  const calculatedFee = isMinimumFeeApplied ? effectiveMinFee : percentageFee;

  // Use canonical date for billing logs lookup
  const billingLogs = await storage.getDailyBillingLogs(wallet.id, canonicalMonthStart);
  const totalDeducted = billingLogs.reduce(
    (sum, log) => sum + (log.success ? parseFloat(log.dailyDeduction || "0") : 0),
    0
  );

  const adjustment = calculatedFee - totalDeducted;
  let adjustmentType = "none";
  let entryType = "RECONCILIATION";

  if (Math.abs(adjustment) > 0.01) {
    if (adjustment > 0) {
      // Determine if this is a minimum fee adjustment or regular reconciliation
      entryType = isMinimumFeeApplied ? "MINIMUM_FEE_ADJUSTMENT" : "RECONCILIATION_DEBIT";
      adjustmentType = "debit";
      
      const currentBalance = parseFloat(wallet.balance);
      
      // Always deduct - allow negative balance
      await storage.updateWalletBalance(
        wallet.id,
        adjustment.toFixed(2),
        "reconciliation_debit",
        isMinimumFeeApplied 
          ? `Minimum fee adjustment for ${canonicalMonthStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" })} (₹${effectiveMinFee.toFixed(0)} minimum - ₹${totalDeducted.toFixed(0)} already deducted)`
          : `Month-end reconciliation for ${canonicalMonthStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`
      );
      
      // Create a billing log entry for MINIMUM_FEE_ADJUSTMENT
      if (isMinimumFeeApplied) {
        await storage.createDailyBillingLog({
          walletId: wallet.id,
          billingDate: new Date(),
          entryType: "MINIMUM_FEE_ADJUSTMENT",
          mtdRevenue: totalRevenue.toFixed(2),
          applicableSlab: `Minimum Fee Applied`,
          feePercent: feePercent.toFixed(2),
          feeDue: percentageFee.toFixed(2),
          totalFeeDeductedMtd: totalDeducted.toFixed(2),
          expectedMonthlyFee: effectiveMinFee.toFixed(2),
          dailyDeduction: adjustment.toFixed(2),
          cumulativeDeductions: (totalDeducted + adjustment).toFixed(2),
          note: `Minimum fee (₹${effectiveMinFee.toFixed(0)}) applied. Calculated fee was ₹${percentageFee.toFixed(0)}`,
          success: true,
          errorMessage: null,
        });
      }
    } else {
      adjustmentType = "credit";
      entryType = "RECONCILIATION_CREDIT";
      await storage.updateWalletBalance(
        wallet.id,
        Math.abs(adjustment).toFixed(2),
        "reconciliation_credit",
        `Month-end reconciliation credit for ${canonicalMonthStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`
      );
    }
  }

  await storage.createMonthlyReconciliation({
    walletId: wallet.id,
    billingMonth: canonicalMonthStart,
    totalRevenue: totalRevenue.toFixed(2),
    finalFeePercent: feePercent.toFixed(2),
    calculatedFee: calculatedFee.toFixed(2),
    totalDeducted: totalDeducted.toFixed(2),
    adjustment: adjustment.toFixed(2),
    adjustmentType,
  });

  return {
    success: true,
    adjustment,
    adjustmentType,
    message: adjustmentType === "none"
      ? "No adjustment needed"
      : adjustmentType === "credit"
      ? `Credited ₹${Math.abs(adjustment).toFixed(2)} (over-charged)`
      : `Debited ₹${adjustment.toFixed(2)} (under-charged)`,
  };
}

export async function runMonthEndReconciliationForAll(): Promise<{
  processed: number;
  successful: number;
  failed: number;
  totalAdjustment: number;
}> {
  const wallets = await storage.getAllMarketingWallets();
  const enabledWallets = wallets.filter((w) => w.isEnabled);

  let processed = 0;
  let successful = 0;
  let failed = 0;
  let totalAdjustment = 0;

  for (const wallet of enabledWallets) {
    processed++;
    
    const result = await runMonthEndReconciliation(wallet.userId);
    
    if (!result || !result.success) {
      failed++;
    } else {
      successful++;
      totalAdjustment += result.adjustment;
    }
  }

  return { processed, successful, failed, totalAdjustment };
}

export async function syncAllMarketingClients(): Promise<{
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
  const wallets = await storage.getAllMarketingWallets();
  const enabledWallets = wallets.filter((w) => w.isEnabled);

  const results: Array<{
    userId: string;
    storeName: string;
    success: boolean;
    ordersCount?: number;
    error?: string;
  }> = [];

  let processed = 0;
  let successful = 0;
  let failed = 0;

  for (const wallet of enabledWallets) {
    processed++;
    
    try {
      const store = await storage.getStoreByUserId(wallet.userId);
      if (!store) {
        results.push({
          userId: wallet.userId,
          storeName: "Unknown",
          success: false,
          error: "Store not found",
        });
        failed++;
        continue;
      }

      if (!store.shopifyUrl || !store.shopifyAccessToken) {
        results.push({
          userId: wallet.userId,
          storeName: store.name,
          success: false,
          error: "Shopify not connected",
        });
        failed++;
        continue;
      }

      const { fetchShopifyOrders, transformShopifyOrder, fetchShopifyProducts, buildProductImageMap, calculateOrderProfit, calculateOrderLoss } = await import("./shopify");
      
      console.log(`[billing-sync] Syncing orders for ${store.name} (${wallet.userId})...`);
      
      const shopifyProducts = await fetchShopifyProducts(store.shopifyUrl, store.shopifyAccessToken);
      const shopifyImageMap = buildProductImageMap(shopifyProducts);
      
      const storedProducts = await storage.getProducts(store.id);
      storedProducts.forEach(p => {
        if (p.productId && p.imageUrl && !shopifyImageMap.has(p.productId)) {
          shopifyImageMap.set(p.productId, p.imageUrl);
        }
      });

      const shopifyOrders = await fetchShopifyOrders(store.shopifyUrl, store.shopifyAccessToken);
      
      const costSettings = await storage.getCostSettings(store.id);
      const fallbackCogs = parseFloat(costSettings?.fallbackCogs || "30");
      const fallbackCogsType = costSettings?.fallbackCogsType || "percentage";
      const fixedShippingCost = parseFloat(costSettings?.fixedShippingCost || "0");
      const adSpendPerOrder = parseFloat(costSettings?.manualAdSpend || "0");
      
      const productCogsMap = new Map<string, number>();
      storedProducts.forEach(p => {
        if (p.productId && p.cogs) {
          productCogsMap.set(p.productId, parseFloat(p.cogs));
        }
      });
      
      const existingOrders = await storage.getOrders(store.id);
      const existingOrdersMap = new Map<string, typeof existingOrders[0]>();
      existingOrders.forEach(order => {
        if (order.orderId) {
          existingOrdersMap.set(order.orderId, order);
        }
      });
      
      let syncedCount = 0;
      
      for (const shopifyOrder of shopifyOrders) {
        const existingOrder = existingOrdersMap.get(shopifyOrder.id.toString());
        const transformedOrder = transformShopifyOrder(shopifyOrder, store.id, shopifyImageMap);
        
        const sellingPrice = parseFloat(transformedOrder.sellingPrice);
        let totalCogs = 0;
        if (transformedOrder.items && Array.isArray(transformedOrder.items)) {
          for (const item of transformedOrder.items) {
            const productCogs = productCogsMap.get(item.productId);
            if (productCogs) {
              totalCogs += productCogs * (item.quantity || 1);
            } else {
              if (fallbackCogsType === "fixed") {
                totalCogs += fallbackCogs * (item.quantity || 1);
              } else {
                const itemPrice = (sellingPrice / (transformedOrder.items?.length || 1));
                totalCogs += (itemPrice * (fallbackCogs / 100));
              }
            }
          }
        }
        
        const adCost = adSpendPerOrder;
        const profit = calculateOrderProfit(
          transformedOrder.status,
          sellingPrice,
          totalCogs,
          fixedShippingCost,
          adCost
        );
        const loss = calculateOrderLoss(
          transformedOrder.status,
          fixedShippingCost,
          adCost
        );
        
        const orderData = {
          ...transformedOrder,
          cogs: totalCogs.toFixed(2),
          shippingCost: fixedShippingCost.toFixed(2),
          adCost: adCost.toFixed(2),
          profit: profit.toFixed(2),
          loss: loss.toFixed(2),
        };
        
        if (existingOrder) {
          const existingSource = existingOrder.statusSource || existingOrder.statusFromCsv || "shopify";
          const finalStatuses = ["Delivered", "RTO"];
          const isExistingFinal = finalStatuses.includes(existingOrder.status || "");
          
          if (!isExistingFinal || existingSource === "shopify") {
            await storage.updateOrder(existingOrder.id, {
              ...orderData,
              status: orderData.status,
            });
          }
        } else {
          await storage.createOrder(orderData);
          syncedCount++;
        }
      }
      
      await storage.updateStore(store.id, {
        shopifyLastSyncedAt: new Date(),
      });
      
      console.log(`[billing-sync] Synced ${syncedCount} new orders for ${store.name}`);
      
      results.push({
        userId: wallet.userId,
        storeName: store.name,
        success: true,
        ordersCount: shopifyOrders.length,
      });
      successful++;
    } catch (error: any) {
      console.error(`[billing-sync] Failed to sync for ${wallet.userId}:`, error);
      results.push({
        userId: wallet.userId,
        storeName: "Unknown",
        success: false,
        error: error.message || "Sync failed",
      });
      failed++;
    }
  }

  return { processed, successful, failed, results };
}

export async function runMonthEndWithSync(): Promise<{
  syncResults: {
    processed: number;
    successful: number;
    failed: number;
  };
  billingResults: {
    processed: number;
    successful: number;
    failed: number;
    totalAdjustment: number;
  };
}> {
  console.log("[billing] Starting month-end process with sync...");
  
  console.log("[billing] Step 1: Syncing all marketing clients...");
  const syncResults = await syncAllMarketingClients();
  console.log(`[billing] Sync complete: ${syncResults.successful}/${syncResults.processed} successful`);
  
  console.log("[billing] Step 2: Running reconciliation for all clients...");
  const billingResults = await runMonthEndReconciliationForAll();
  console.log(`[billing] Reconciliation complete: ${billingResults.successful}/${billingResults.processed} successful`);
  
  return {
    syncResults: {
      processed: syncResults.processed,
      successful: syncResults.successful,
      failed: syncResults.failed,
    },
    billingResults,
  };
}
