import { storage } from "./storage";
import type { MarketingWallet, DailyBillingLog } from "@shared/schema";

interface FeeCalculationResult {
  mtdRevenue: number;
  applicableSlab: string;
  feePercent: number;
  expectedMonthlyFee: number;
  dailyDeduction: number;
  cumulativeDeductions: number;
  success: boolean;
  errorMessage?: string;
}

export async function calculateDailyFee(userId: string): Promise<FeeCalculationResult | null> {
  const wallet = await storage.getMarketingWallet(userId);
  if (!wallet || !wallet.isEnabled || wallet.status === "disabled") {
    return null;
  }

  const now = new Date();
  let monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  
  // If walletStartDate is set and is within the current month, use it as the start date
  // This ensures we only count revenue from when the wallet was activated
  if (wallet.walletStartDate) {
    const walletStart = new Date(wallet.walletStartDate);
    // Only use walletStartDate if it's in the current month and after the default monthStart
    if (walletStart.getFullYear() === now.getFullYear() && 
        walletStart.getMonth() === now.getMonth() && 
        walletStart > monthStart) {
      monthStart = walletStart;
    }
  }
  
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const currentDay = now.getDate();
  // Remaining days including today (min 1 to avoid divide-by-zero)
  const remainingDays = Math.max(1, daysInMonth - currentDay + 1);

  const mtdRevenue = await storage.getUserMtdRevenue(userId, monthStart, monthEnd);
  
  const applicableSlab = await storage.getApplicableSlab(userId, mtdRevenue);
  if (!applicableSlab) {
    return {
      mtdRevenue,
      applicableSlab: "No slab found",
      feePercent: 0,
      expectedMonthlyFee: 0,
      dailyDeduction: 0,
      cumulativeDeductions: 0,
      success: false,
      errorMessage: "No applicable revenue slab found",
    };
  }

  const feePercent = applicableSlab.feePercent;
  let expectedMonthlyFee = mtdRevenue * (feePercent / 100);

  const minimumFee = parseFloat(wallet.minimumFee || "20000");
  const override = await storage.getUserSlabOverride(userId);
  const customMinFee = override?.customMinimumFee ? parseFloat(override.customMinimumFee) : null;
  const effectiveMinFee = customMinFee !== null ? customMinFee : minimumFee;

  if (expectedMonthlyFee < effectiveMinFee) {
    expectedMonthlyFee = effectiveMinFee;
  }

  const billingLogs = await storage.getDailyBillingLogs(wallet.id, monthStart);
  const cumulativeDeductions = billingLogs.reduce(
    (sum, log) => sum + parseFloat(log.dailyDeduction || "0"),
    0
  );

  const remainingFee = Math.max(0, expectedMonthlyFee - cumulativeDeductions);
  // remainingDays is always >= 1 due to Math.max above
  const dailyDeduction = remainingFee / remainingDays;

  const slabLabel = applicableSlab.maxRevenue
    ? `₹${(applicableSlab.minRevenue / 100000).toFixed(1)}L - ₹${(applicableSlab.maxRevenue / 100000).toFixed(1)}L @ ${feePercent}%`
    : `₹${(applicableSlab.minRevenue / 100000).toFixed(1)}L+ @ ${feePercent}%`;

  return {
    mtdRevenue,
    applicableSlab: slabLabel,
    feePercent,
    expectedMonthlyFee,
    dailyDeduction,
    cumulativeDeductions,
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

  const currentBalance = parseFloat(wallet.balance);

  if (calculation.dailyDeduction > currentBalance) {
    await storage.updateMarketingWallet(wallet.id, { status: "paused" });
    
    const log = await storage.createDailyBillingLog({
      walletId: wallet.id,
      billingDate: new Date(),
      mtdRevenue: calculation.mtdRevenue.toFixed(2),
      applicableSlab: calculation.applicableSlab,
      feePercent: calculation.feePercent.toFixed(2),
      expectedMonthlyFee: calculation.expectedMonthlyFee.toFixed(2),
      dailyDeduction: "0",
      cumulativeDeductions: calculation.cumulativeDeductions.toFixed(2),
      success: false,
      errorMessage: `Insufficient balance. Required: ₹${calculation.dailyDeduction.toFixed(2)}, Available: ₹${currentBalance.toFixed(2)}`,
    });
    
    return log;
  }

  if (calculation.dailyDeduction > 0) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    
    await storage.updateWalletBalance(
      wallet.id,
      calculation.dailyDeduction.toFixed(2),
      "fee_deduction",
      `Daily marketing fee for ${now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`,
      undefined,
      monthStart
    );
  }

  const newCumulative = calculation.cumulativeDeductions + calculation.dailyDeduction;

  const log = await storage.createDailyBillingLog({
    walletId: wallet.id,
    billingDate: new Date(),
    mtdRevenue: calculation.mtdRevenue.toFixed(2),
    applicableSlab: calculation.applicableSlab,
    feePercent: calculation.feePercent.toFixed(2),
    expectedMonthlyFee: calculation.expectedMonthlyFee.toFixed(2),
    dailyDeduction: calculation.dailyDeduction.toFixed(2),
    cumulativeDeductions: newCumulative.toFixed(2),
    success: true,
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
  let calculatedFee = totalRevenue * (feePercent / 100);

  const minimumFee = parseFloat(wallet.minimumFee || "20000");
  const override = await storage.getUserSlabOverride(userId);
  const customMinFee = override?.customMinimumFee ? parseFloat(override.customMinimumFee) : null;
  const effectiveMinFee = customMinFee !== null ? customMinFee : minimumFee;

  if (calculatedFee < effectiveMinFee) {
    calculatedFee = effectiveMinFee;
  }

  // Use canonical date for billing logs lookup
  const billingLogs = await storage.getDailyBillingLogs(wallet.id, canonicalMonthStart);
  const totalDeducted = billingLogs.reduce(
    (sum, log) => sum + (log.success ? parseFloat(log.dailyDeduction || "0") : 0),
    0
  );

  const adjustment = calculatedFee - totalDeducted;
  let adjustmentType = "none";

  if (Math.abs(adjustment) > 0.01) {
    if (adjustment > 0) {
      adjustmentType = "debit";
      const currentBalance = parseFloat(wallet.balance);
      if (adjustment <= currentBalance) {
        await storage.updateWalletBalance(
          wallet.id,
          adjustment.toFixed(2),
          "reconciliation_debit",
          `Month-end reconciliation adjustment for ${canonicalMonthStart.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`
        );
      } else {
        await storage.updateMarketingWallet(wallet.id, { status: "paused" });
      }
    } else {
      adjustmentType = "credit";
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
