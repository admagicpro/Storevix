# Shopify Profit Dashboard

## Overview

Shopify Profit Dashboard is a full-stack web application that calculates real profit and loss for Shopify orders. The application integrates with Shopify to fetch orders and products, allows CSV imports for delivery status updates, and computes accurate profit metrics based on delivery status, COGS (Cost of Goods Sold), shipping costs, and advertising costs.

The profit calculation follows these rules:
- **Delivered**: Profit = Selling Price - COGS - Shipping Cost - Ad Cost
- **RTO (Return to Origin)**: Loss = Shipping Cost + Ad Cost (product returns, no COGS loss)
- **Cancelled**: Loss = Ad Cost (ads spent but order cancelled before shipping)
- **In Transit/Other**: No Profit, No Loss booked (₹0 for both)

**Dashboard Display**:
- **Net Profit = Total Profit - Total Loss**
- Delivery Rate = Delivered Orders / (Delivered + RTO) × 100

Important: Only Delivered and RTO orders affect profit/loss calculations. In Transit, Cancelled, and other statuses are informational only with ₹0 profit and ₹0 loss.

**Status Mapping from Shopify**:
- Shopify "fulfilled" (tracking added) → In Transit
- Shopify "cancelled" → Cancelled
- Shopify "delivered" (shipment_status) → Delivered
- Shopify "attempted_delivery" → In Transit (NDR - still has chance to deliver)
- Shopify "failed_delivery" → RTO (Return to Origin)
- CSV imports can also mark orders as "Delivered" or "RTO"

**IMPORTANT: Third-Party Shipping Apps**:
- Shopify's basic Orders API does NOT include delivery status from third-party shipping apps (Pickify, Shiprocket, etc.)
- The "Failed delivery" or "Delivered" status shown in Shopify's UI comes from these apps, not from Shopify's native API
- **Solution**: Use CSV Import to update delivery statuses from your shipping provider's export

**RTO (Return to Origin) Status**:
- Failed delivery = RTO
- Attempted delivery = NDR (stays In Transit, not RTO)
- RTO orders have Profit = 0 and Loss = Shipping Cost + Ad Cost

**Cost Settings**:
- Fixed Shipping Cost: Applied to every order
- Ad Spend Per Order: Fallback value used when no Meta data is available for that day

**Returns Calculation (Shopify-Matching)**:
- Returns are calculated based on WHEN the refund/cancellation happened (cancelledAt), not when the order was placed
- Example: If you cancel a ₹2000 order from last month today, that ₹2000 counts as today's returns
- This matches Shopify's behavior exactly
- Storage function: `getRefundsByCancellationRange(storeId, startDateStr, endDateStr)` queries by cancellation timestamp
- Database column: `cancelled_at` on orders table with partial index for performance

**Dynamic Ad Attribution (Meta Connected)**:
When Meta Ads is connected, ad spend is calculated dynamically per order:
- For each day: Ad Cost Per Order = Daily Meta Spend ÷ Number of Orders that day
- Example: ₹5,000 Meta spend with 10 orders = ₹500 ad cost per order
- Fallback: If no Meta data for a day (e.g., older orders), uses the "Ad Spend Per Order" setting
- Attribution is recalculated automatically after Meta sync and Shopify order sync
- Limited to last 90 days for performance

**Real-Time Shopify Webhooks**:
- Orders/create: Instantly syncs new orders when placed
- Orders/updated: Updates order details in real-time
- Orders/cancelled: Marks orders as cancelled immediately
- Fulfillments/create & update: Tracks fulfillment status changes
- Webhooks use HMAC-SHA256 signature verification
- Register webhooks via `/api/shopify/register-webhooks` endpoint
- List webhooks via `/api/shopify/webhooks?storeId=X`
- Requires APP_URL environment variable for callback URLs

**Order Sync Optimization (Finalized Order Filtering)**:
Orders that have reached final status (Delivered/RTO) from shipping providers are locked and skipped during sync:
- Schema columns: `is_final` (boolean), `final_status_source` (text), `last_synced_at` (timestamp)
- When courier API returns Delivered/RTO → order is marked `is_final=true` and `final_status_source='shipping_api'`
- All status sources normalized to `shipping_api` (covers shiprocket, delhivery, expressfly, ithink)
- Finalized orders are skipped in: Shopify sync, courier sync, webhook updates
- Database index on `(store_id, is_final)` for efficient active order queries
- Storage functions: `getFinalizedOrderIds(storeId)`, `getActiveOrdersCount(storeId)`
- Manual sync endpoint: `POST /api/sync/shopify/:storeId` for on-demand store sync
- Expected performance improvement: 70-80% faster sync (only active orders processed)

The application provides a dashboard for analytics, order management, product COGS management, CSV status imports, packing scanner functionality, and integration settings.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Technology Stack**: React with Vite, TypeScript, and Tailwind CSS

**Component Library**: shadcn/ui components built on Radix UI primitives provide a comprehensive design system with consistent styling and accessibility.

**State Management**: 
- TanStack Query (React Query) for server state management, data fetching, and caching
- React hooks for local component state
- Session-based authentication state managed server-side

**Routing**: wouter for lightweight client-side routing

**Styling**: 
- Tailwind CSS with custom theme configuration supporting light/dark modes
- Custom CSS variables for theming (defined in `index.css`)
- Font stack: Inter for body text, Space Grotesk for display/headings

**Key Pages**:
- Dashboard: Analytics overview with KPI cards and charts
- Orders: Order listing with status filters and sync functionality
- Products: Product management with COGS editing
- Integrations: Shopify and Meta Ads connection settings
- CSV Import: Bulk status update interface
- Packing Scanner: QR code scanning for warehouse operations
- Settings: Cost settings configuration (shipping, fallback COGS, ad spend)
- Admin: Admin-only dashboard with MRR tracking, user management, and plan/role updates

**Design Pattern**: The application uses a sidebar layout with navigation, combining functional and presentational component patterns. Data fetching is abstracted through API utility functions consumed by React Query hooks.

### Backend Architecture

**Technology Stack**: Node.js with Express and TypeScript

**Server Structure**:
- Entry point (`server/index.ts`) sets up Express app with session middleware
- Routes defined in `server/routes.ts` handle API endpoints
- Storage layer (`server/storage.ts`) provides database abstraction
- Shopify integration (`server/shopify.ts`) handles external API calls

**API Design**: RESTful endpoints organized by resource:
- `/api/auth/*` - Authentication (signup, login, session management)
- `/api/orders/*` - Order CRUD and synchronization
- `/api/products/*` - Product management and COGS updates
- `/api/shopify/*` - Shopify integration and data sync
- `/api/dashboard/*` - Analytics and KPI calculations
- `/api/cost-settings/*` - Cost configuration management
- `/api/packing-logs/*` - Warehouse packing operations
- `/api/admin/*` - Admin-only endpoints for user management and MRR tracking

**Session Management**: Express session with configurable storage, supporting secure cookies in production with proxy trust enabled for deployment environments.

**Build System**: Custom build script using esbuild for server bundling and Vite for client bundling. Server dependencies are selectively bundled to optimize cold start times.

### Data Storage

**Database**: PostgreSQL accessed via Neon serverless driver

**ORM**: Drizzle ORM provides type-safe database queries and schema management

**Schema Design** (defined in `shared/schema.ts`):
- **users**: Authentication with username/password (bcrypt hashing), role-based access (user/admin)
- **stores**: Shopify store configuration and API credentials
- **products**: Product catalog with COGS, pricing, and images
- **orders**: Order records with items, status, and profit calculations
- **cost_settings**: Per-store configuration for shipping costs, fallback COGS, and ad spend
- **marketing_wallets**: Per-store wallet for marketing service billing (storeId is unique)
- **user_slab_overrides**: Per-store custom fee slabs for marketing billing
- **packing_logs**: Warehouse packing audit trail
- **csv_mappings**: Saved CSV column mapping configurations

**Per-Store Marketing Billing**:
- Each store has its own marketing wallet (marketing_wallets.storeId is unique)
- Users with multiple stores have separate wallets, balances, and billing for each
- Enable Marketing Wizard requires store selection as the first step
- Slab overrides can be configured per-store (fallback to user-level if not set)
- API endpoint `/api/admin/marketing/enable-with-config` requires storeId
- Admin can view all stores for a user via `/api/admin/users/:userId/stores`

**Migration Strategy**: Drizzle Kit manages schema migrations with `db:push` command

**Data Validation**: Zod schemas (with drizzle-zod integration) validate all data at API boundaries

### Authentication & Authorization

**Authentication Method**: Username/password with bcrypt password hashing

**Session Storage**: Express session middleware with configurable store (supports in-memory or PostgreSQL via connect-pg-simple)

**Security Considerations**:
- Passwords hashed with bcrypt before storage
- Session cookies configured with secure flags in production
- CSRF protection through same-site cookie policy
- Trust proxy configuration for reverse proxy deployments

**Future OAuth Support**: Infrastructure exists for Shopify OAuth flow (shopifyNonce and shopifyShop in session), though current implementation uses access tokens.

### Business Logic

**Profit Calculation Engine**: Server-side calculations based on order status:
- Validates delivery status from CSV imports or manual updates
- Applies shipping cost rules (zero for cancelled orders)
- Uses product-specific COGS or fallback values
- Distributes ad costs across orders

**COGS Fallback Logic**:
1. Use product-specific COGS if available
2. Allow manual COGS entry per product
3. Fall back to store-wide average COGS setting

**Data Synchronization**: 
- Shopify orders and products fetched via Admin API with pagination
- Transformed to internal schema format
- Bulk insertion with conflict resolution
- Image URLs preserved for UI display

## External Dependencies

### Third-Party Services

**Shopify Admin API**:
- Used to fetch orders and products
- Requires store URL and access token
- Supports OAuth flow for future implementation
- API version: 2024-10

**Meta Ads**:
- Full integration with Meta Graph API v18.0
- OAuth flow and manual token connection support
- Daily ad spend syncing with full pagination
- Multiple ad accounts per store supported
- Balance checking for prepaid accounts

**Meta ROAS Optimization Engine**:
- Automated campaign budget optimization based on ROAS and CPP targets
- **Access Control**: Only admin users OR users with Marketing Services enabled can access
- Scoring algorithm: 60% ROAS performance + 40% CPP efficiency
- Score-based actions:
  - Score >= 1.2: Budget increase (with momentum bonus)
  - Score 0.8-1.2: Maintain budget
  - Score 0.5-0.8: Budget decrease
  - Score < 0.5: Soft shutdown to minimum budget
- Momentum scaling: +5% extra per consecutive hour above target (max 20%)
- New campaign protection: 48-hour protection period for new campaigns
- Hourly budget change limits (default 15%)
- Full logging of all optimization actions
- Dry-run mode for testing before live execution
- Database tables: `meta_optimization_rules`, `meta_roas_momentum`, `meta_optimization_logs`
- API endpoints: `/api/meta/optimization/*` (requires Marketing Services)

**Neon Database**:
- Serverless PostgreSQL hosting
- Connection via `@neondatabase/serverless` driver
- DATABASE_URL environment variable required

### Key NPM Packages

**Backend**:
- `express`: Web server framework
- `drizzle-orm`: Type-safe ORM
- `@neondatabase/serverless`: Neon database driver
- `bcryptjs`: Password hashing
- `express-session`: Session management
- `zod`: Runtime type validation
- `xlsx`: Excel/CSV file parsing

**Frontend**:
- `react` & `react-dom`: UI framework
- `@tanstack/react-query`: Server state management
- `wouter`: Routing
- `recharts`: Chart visualization
- `sonner`: Toast notifications
- `next-themes`: Theme management
- `date-fns`: Date manipulation
- `html5-qrcode`: QR code scanning
- All `@radix-ui/*` packages: Accessible UI primitives

**Build Tools**:
- `vite`: Frontend build tool and dev server
- `esbuild`: Server bundling
- `typescript`: Type checking
- `tailwindcss`: CSS framework
- `drizzle-kit`: Database migration tool

### Development Environment

**Replit Integration**:
- Custom Vite plugins for Replit environment (`vite-plugin-meta-images`)
- Conditional loading of Replit-specific plugins (cartographer, dev-banner)
- Runtime error overlay for development

**Environment Variables Required**:
- `DATABASE_URL`: Neon PostgreSQL connection string
- `SESSION_SECRET`: Session encryption key (defaults provided for development)
- `NODE_ENV`: Environment mode (development/production)