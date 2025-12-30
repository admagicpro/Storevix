const PAYGIC_MID = "DROPZOTECH";
const PAYGIC_PASSWORD = process.env.PAYGIC_PASSWORD || "";

const PAYGIC_UAT_URL = "https://uatapiv2.payg.in/payment/api/order";
const PAYGIC_PROD_URL = "https://apiv2.payg.in/payment/api/order";

const BASE_URL = process.env.NODE_ENV === "production" ? PAYGIC_PROD_URL : PAYGIC_UAT_URL;
const APP_URL = process.env.APP_URL || "https://storevix.replit.app";

interface PaygicOrderRequest {
  amount: number;
  uniqueRequestId: string;
  userId: string;
  userEmail: string;
  paymentType: "plan_upgrade" | "wallet_recharge";
  planName?: string;
  redirectUrl: string;
}

interface PaygicOrderResponse {
  success: boolean;
  paymentUrl?: string;
  orderKeyId?: string;
  error?: string;
}

interface PaygicStatusResponse {
  success: boolean;
  paid: boolean;
  orderKeyId?: string;
  paymentStatus?: string;
  paymentTransactionId?: string;
  error?: string;
}

function getAuthHeader(): string {
  const authString = `${PAYGIC_MID}:${PAYGIC_PASSWORD}:M:${PAYGIC_MID}`;
  const base64Auth = Buffer.from(authString).toString("base64");
  return `Basic ${base64Auth}`;
}

export async function createPaygicOrder(request: PaygicOrderRequest): Promise<PaygicOrderResponse> {
  try {
    // Check if password is configured
    if (!PAYGIC_PASSWORD) {
      console.error("Paygic password not configured");
      return {
        success: false,
        error: "Payment service not configured. Please contact support.",
      };
    }

    const payload = {
      MID: PAYGIC_MID,
      UniqueRequestId: request.uniqueRequestId,
      UserDefinedData: {
        UserDefined1: request.paymentType,
        UserDefined2: request.userId,
        UserDefined3: request.planName || "",
      },
      ProductData: JSON.stringify({
        PaymentReason: request.paymentType === "plan_upgrade" 
          ? `Storevix ${request.planName} Plan` 
          : "Storevix Wallet Recharge",
        UserId: request.userId,
      }),
      RequestDateTime: new Date().toLocaleDateString("en-US", { 
        month: "2-digit", 
        day: "2-digit", 
        year: "numeric" 
      }).replace(/\//g, ""),
      RedirectUrl: request.redirectUrl,
      TransactionData: {
        AcceptedPaymentTypes: "",
        PaymentType: "",
        SurchargeType: "",
        SurchargeValue: "",
        RefTransactionId: "",
        IndustrySpecificationCode: "",
        PartialPaymentOption: "",
      },
      OrderAmount: String(request.amount),
      OrderType: "PAYMENT",
      OrderAmountData: {
        AmountTypeDesc: request.paymentType === "plan_upgrade" ? "Subscription" : "Wallet Recharge",
        Amount: String(request.amount),
      },
      CustomerData: {
        CustomerId: request.userId,
        CustomerNotes: request.paymentType === "plan_upgrade" 
          ? `Plan upgrade to ${request.planName}` 
          : "Wallet recharge",
        FirstName: request.userEmail.split("@")[0],
        LastName: "",
        MobileNo: "",
        Email: request.userEmail,
        EmailReceipt: "true",
        BillingAddress: "",
        BillingCity: "",
        BillingState: "",
        BillingCountry: "India",
        BillingZipCode: "",
        ShippingFirstName: "",
        ShippingLastName: "",
        ShippingAddress: "",
        ShippingCity: "",
        ShippingState: "",
        ShippingCountry: "India",
        ShippingZipCode: "",
        ShippingMobileNo: "",
      },
      IntegrationData: {
        UserName: "Storevix",
        Source: "Web",
        IntegrationType: "",
        HashData: "",
        PlatformId: "1",
      },
    };

    const apiUrl = `${BASE_URL}/create`;
    const isDebug = process.env.PAYGIC_DEBUG === "true";
    
    if (isDebug) {
      console.log(`[Paygic] Creating order at ${apiUrl}, Amount=${request.amount}`);
    }

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });

    // Handle empty or non-JSON responses
    const responseText = await response.text();
    
    if (!responseText || responseText.trim() === "") {
      console.error(`[Paygic] Empty response. Status: ${response.status}`);
      return {
        success: false,
        error: `Payment service returned empty response (HTTP ${response.status}). Please try again.`,
      };
    }

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error(`[Paygic] Invalid JSON response (length: ${responseText.length})`);
      return {
        success: false,
        error: "Payment service returned invalid response. Please try again.",
      };
    }

    if (data.PaymentProcessUrl) {
      console.log(`[Paygic] Order created successfully`);
      return {
        success: true,
        paymentUrl: data.PaymentProcessUrl,
        orderKeyId: data.OrderKeyId,
      };
    } else {
      // Log only error codes, not full response which may contain PII
      const errorCode = data.StatusCode || data.ErrorCode || "unknown";
      console.error(`[Paygic] Order failed. Code: ${errorCode}`);
      return {
        success: false,
        error: data.Message || data.ErrorMessage || data.message || "Failed to create payment order",
      };
    }
  } catch (error: any) {
    console.error("[Paygic] API exception:", error.message);
    return {
      success: false,
      error: error.message || "Payment service unavailable",
    };
  }
}

export async function checkPaygicOrderStatus(orderKeyId: string): Promise<PaygicStatusResponse> {
  try {
    const payload = {
      Merchantkeyid: PAYGIC_MID,
      OrderKeyId: orderKeyId,
      PaymentType: "",
    };

    const response = await fetch(`${BASE_URL}/Detail`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });

    // Handle empty or non-JSON responses
    const responseText = await response.text();
    if (!responseText || responseText.trim() === "") {
      console.error("Paygic status API returned empty response, status:", response.status);
      return {
        success: false,
        paid: false,
        error: "Payment status service returned empty response",
      };
    }

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error("Paygic status API returned invalid JSON:", responseText.substring(0, 500));
      return {
        success: false,
        paid: false,
        error: "Payment status service returned invalid response",
      };
    }

    const isPaid = data.OrderPaymentStatus === 0 && 
                   (data.OrderPaymentStatusText === "Paid" || data.PaymentResponseText === "Approved");

    return {
      success: true,
      paid: isPaid,
      orderKeyId: data.OrderKeyId,
      paymentStatus: data.OrderPaymentStatusText || data.PaymentResponseText,
      paymentTransactionId: data.PaymentTransactionId,
    };
  } catch (error: any) {
    console.error("Paygic status check error:", error);
    return {
      success: false,
      paid: false,
      error: error.message || "Failed to check payment status",
    };
  }
}

export const PLAN_PRICES_INR: Record<string, number> = {
  free: 0,
  basic: 499,
  growth: 1499,
  pro: 2999,
  starter: 499, // Legacy mapping
};

export const PLAN_ORDER_LIMITS: Record<string, number | null> = {
  free: 100,
  basic: 400,
  growth: 1500,
  pro: 5000,
  custom: null, // Unlimited
  starter: 400, // Legacy mapping
};

export const PLAN_DATE_LIMITS_DAYS: Record<string, number> = {
  free: 7,
  basic: 30,
  growth: 90,
  pro: 365 * 10,
  starter: 30, // Legacy mapping
};

export const MIN_WALLET_RECHARGE = 5000;
