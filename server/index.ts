import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import compression from "compression";
import connectPgSimple from "connect-pg-simple";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { autoRegisterWebhooksForAllStores, startSyncService } from "./sync-service";
import pg from "pg";

const app = express();

// Create PostgreSQL session store with TCP pool (not serverless)
const PgSession = connectPgSimple(session);
const sessionPool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Enable gzip compression for all responses (reduces data transfer by 60-80%)
app.use(compression());
const httpServer = createServer(app);

// Trust proxy for Replit (needed for secure cookies behind reverse proxy)
app.set("trust proxy", 1);

declare module "express-session" {
  interface SessionData {
    userId: string;
    username: string;
    shopifyNonce?: string;
    shopifyShop?: string;
    shopifyStoreId?: number | null;
    googleState?: string;
    metaOAuthStoreId?: number;
    metaOAuthState?: string;
    metaTempToken?: string;
    metaTempTokenExpiry?: number;
    metaUserId?: string;
    metaUserName?: string;
    impersonating?: boolean;
    originalAdminId?: string;
  }
}

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    store: new PgSession({
      pool: sessionPool,
      tableName: 'sessions',
      createTableIfMissing: true,
    }),
    secret: process.env.SESSION_SECRET || "your-secret-key",
    resave: false,
    saveUninitialized: false,
    cookie: { 
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      maxAge: 1000 * 60 * 60 * 24 * 30 
    },
  }),
);

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
      
      // Start background sync service with separate intervals:
      // - Shopify orders: every 15 minutes (fallback, webhooks are primary)
      // - Meta ads: every 2 hours
      // - Courier sync: daily at 9 AM IST
      startSyncService();
      
      // Auto-register webhooks for all stores that don't have them (runs in background)
      setTimeout(() => {
        autoRegisterWebhooksForAllStores().catch(err => {
          console.error("[webhooks] Auto-registration failed:", err);
        });
      }, 5000); // Wait 5 seconds for server to fully start
    },
  );
})();
