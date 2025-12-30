# Shopify Profit Dashboard

## Overview

Shopify Profit Dashboard is a full-stack web application designed to calculate real profit and loss for Shopify orders. It integrates with Shopify to fetch order data, allows CSV imports for delivery status updates, and computes accurate profit metrics by considering delivery status, Cost of Goods Sold (COGS), shipping costs, and advertising expenses.

The core profit calculation logic accounts for various order statuses:
- **Delivered**: Profit = Selling Price - COGS - Shipping Cost - Ad Cost
- **RTO (Return to Origin)**: Loss = Shipping Cost + Ad Cost
- **Cancelled**: Loss = Ad Cost
- **In Transit/Other**: No profit or loss (₹0)

Key features include:
- **Dashboard Analytics**: Displays Net Profit and Delivery Rate.
- **Dynamic Ad Attribution**: Calculates ad cost per order based on daily Meta spend when Meta Ads is connected, with a fallback to a fixed setting.
- **Real-Time Shopify Webhooks**: Instantly syncs order creation, updates, cancellations, and fulfillment changes.
- **Order Sync Optimization**: Skips finalized (Delivered/RTO) orders during syncs for improved performance.
- **Usage-Based Pricing**: Implements a tiered pricing model based on monthly order volume with soft and hard limits.
- **Returns Calculation**: Matches Shopify's refund logic by considering the `cancelledAt` timestamp.
- **COGS Management**: Allows product-specific COGS, manual entry, and a store-wide fallback.

The application aims to provide Shopify store owners with precise financial insights beyond standard Shopify reports, enabling better decision-making.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Technology Stack**: React with Vite, TypeScript, and Tailwind CSS.
**Component Library**: shadcn/ui built on Radix UI for a consistent design system.
**State Management**: TanStack Query for server state; React hooks for local state.
**Routing**: wouter for client-side navigation.
**Styling**: Tailwind CSS with custom themes supporting light/dark modes, Inter and Space Grotesk fonts.
**Key Pages**: Dashboard, Orders, Products, Integrations, CSV Import, Packing Scanner, Settings, and Admin.
**Design Pattern**: Sidebar layout with functional and presentational components; data fetching abstracted via API utilities and React Query.

### Backend Architecture

**Technology Stack**: Node.js with Express and TypeScript.
**Server Structure**: Entry point (`server/index.ts`), API routes (`server/routes.ts`), database abstraction (`server/storage.ts`), and Shopify integration (`server/shopify.ts`).
**API Design**: RESTful endpoints for authentication, orders, products, Shopify integration, dashboard analytics, cost settings, packing logs, and admin functions.
**Session Management**: Express session with secure cookies.
**Build System**: esbuild for server, Vite for client bundling.

### Data Storage

**Database**: PostgreSQL via Neon serverless driver.
**ORM**: Drizzle ORM for type-safe queries and schema management.
**Schema Design**: Includes tables for users, stores, products, orders, cost_settings, marketing_wallets, user_slab_overrides, packing_logs, and csv_mappings.
**Per-Store Marketing Billing**: Marketing wallets and slab overrides are managed per store.
**Migration Strategy**: Drizzle Kit for schema migrations.
**Data Validation**: Zod schemas used for API boundary validation.

### Authentication & Authorization

**Authentication Method**: Username/password with bcrypt hashing.
**Session Storage**: Express session middleware.
**Security Considerations**: Hashed passwords, secure session cookies, CSRF protection, and trust proxy configuration.

### Business Logic

**Profit Calculation Engine**: Server-side logic applying shipping costs, product-specific or fallback COGS, and distributed ad costs based on order status.
**COGS Fallback Logic**: Prioritizes product-specific COGS, then manual entry, then store-wide average.
**Data Synchronization**: Fetches and transforms Shopify orders/products with pagination, supporting bulk insertion and image URL preservation.

## External Dependencies

### Third-Party Services

-   **Shopify Admin API**: Used for fetching orders and products (API version 2024-10).
-   **Meta Ads**: Full integration with Meta Graph API v18.0 for daily ad spend syncing and balance checking.
-   **Meta ROAS Optimization Engine**: Automated campaign budget optimization based on ROAS and CPP targets (admin/marketing services access only). Includes scoring algorithms, budget adjustments, momentum scaling, new campaign protection, and logging.
-   **Neon Database**: Serverless PostgreSQL hosting.

### Key NPM Packages

-   **Backend**: `express`, `drizzle-orm`, `@neondatabase/serverless`, `bcryptjs`, `express-session`, `zod`, `xlsx`.
-   **Frontend**: `react`, `react-dom`, `@tanstack/react-query`, `wouter`, `recharts`, `sonner`, `next-themes`, `date-fns`, `html5-qrcode`, `@radix-ui/*` packages.
-   **Build Tools**: `vite`, `esbuild`, `typescript`, `tailwindcss`, `drizzle-kit`.

### Development Environment

-   **Replit Integration**: Custom Vite plugins for Replit environment (e.g., `vite-plugin-meta-images`).
-   **Environment Variables**: `DATABASE_URL`, `SESSION_SECRET`, `NODE_ENV`.