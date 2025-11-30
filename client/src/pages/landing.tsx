import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { 
  ArrowRight, 
  BarChart3, 
  TrendingUp, 
  Package, 
  Truck, 
  IndianRupee,
  CheckCircle,
  Zap,
  Shield,
  Clock,
  Sun,
  Moon
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) return null;

  const isDark = resolvedTheme === 'dark';

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="h-9 w-9 rounded-lg"
      data-testid="theme-toggle"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-background via-background to-muted/30">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
                <IndianRupee className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="font-display font-bold text-xl">Store Vix</span>
            </div>
            <div className="flex items-center gap-3">
              <ThemeToggle />
              <Link href="/login">
                <Button variant="ghost" data-testid="login-link">Login</Button>
              </Link>
              <Link href="/signup">
                <Button data-testid="signup-link">Get Started</Button>
              </Link>
            </div>
          </div>
        </div>
      </header>
      {/* Hero Section */}
      <section className="pt-32 pb-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium mb-6">
              <Zap className="h-4 w-4" />
              Built for Indian D2C & Dropshipping Brands
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold font-display tracking-tight mb-6">
              Know Your <span className="text-primary">Real Profit</span> on Every Order
            </h1>
            <p className="text-xl text-muted-foreground mb-8">
              Stop guessing. Track actual profit after COGS, shipping, ad spend, and RTOs. 
              The only dashboard that shows you what you really earn from Shopify.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link href="/signup">
                <Button size="lg" className="gap-2 text-lg px-8" data-testid="hero-cta">
                  Start Free <ArrowRight className="h-5 w-5" />
                </Button>
              </Link>
              <p className="text-sm text-muted-foreground">No credit card required</p>
            </div>
          </div>

          {/* Dashboard Preview */}
          <div className="relative max-w-5xl mx-auto">
            <div className="absolute inset-0 bg-gradient-to-r from-primary/20 via-purple-500/20 to-pink-500/20 blur-3xl opacity-30 -z-10" />
            <div className="rounded-xl border border-border/50 bg-card/50 backdrop-blur-sm shadow-2xl overflow-hidden">
              <div className="bg-muted/50 px-4 py-2 border-b border-border/50 flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="h-3 w-3 rounded-full bg-red-500/80" />
                  <div className="h-3 w-3 rounded-full bg-yellow-500/80" />
                  <div className="h-3 w-3 rounded-full bg-green-500/80" />
                </div>
                <span className="text-xs text-muted-foreground ml-2">profitdash.app/dashboard</span>
              </div>
              <div className="p-6 bg-gradient-to-br from-card to-muted/30">
                {/* Simulated Dashboard */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                  <div className="p-4 rounded-lg bg-background/80 border border-border/50">
                    <p className="text-xs text-muted-foreground mb-1">Total Sales</p>
                    <p className="text-2xl font-bold">₹4,85,230</p>
                    <p className="text-xs text-emerald-500">+12.5% vs last week</p>
                  </div>
                  <div className="p-4 rounded-lg bg-background/80 border border-border/50">
                    <p className="text-xs text-muted-foreground mb-1">Net Profit</p>
                    <p className="text-2xl font-bold text-emerald-500">₹1,24,890</p>
                    <p className="text-xs text-muted-foreground">25.7% margin</p>
                  </div>
                  <div className="p-4 rounded-lg bg-background/80 border border-border/50">
                    <p className="text-xs text-muted-foreground mb-1">RTO Loss</p>
                    <p className="text-2xl font-bold text-rose-500">₹18,450</p>
                    <p className="text-xs text-muted-foreground">23 orders</p>
                  </div>
                  <div className="p-4 rounded-lg bg-background/80 border border-border/50">
                    <p className="text-xs text-muted-foreground mb-1">Delivery Rate</p>
                    <p className="text-2xl font-bold">87.3%</p>
                    <p className="text-xs text-emerald-500">+2.1% improvement</p>
                  </div>
                </div>
                
                {/* Simulated Chart */}
                <div className="h-48 bg-background/50 rounded-lg border border-border/50 flex items-end justify-between p-4 gap-2">
                  {[65, 45, 80, 55, 70, 90, 60, 75, 85, 50, 95, 70].map((height, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1">
                      <div 
                        className="w-full bg-primary/80 rounded-t"
                        style={{ height: `${height}%` }}
                      />
                      <span className="text-[10px] text-muted-foreground">{i + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* Problem Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-muted/30">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl font-bold font-display mb-4">
              Shopify Analytics Don't Show Real Profit
            </h2>
            <p className="text-muted-foreground text-lg">
              Revenue looks great, but after COGS, shipping, ads, and RTOs... what's left?
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-6">
            <Card className="bg-card/50 backdrop-blur-sm border-border/50">
              <CardContent className="pt-6">
                <div className="h-12 w-12 rounded-lg bg-rose-500/10 flex items-center justify-center mb-4">
                  <Package className="h-6 w-6 text-rose-500" />
                </div>
                <h3 className="font-semibold text-lg mb-2">Hidden COGS</h3>
                <p className="text-muted-foreground text-sm">
                  Shopify shows revenue, not profit. You need to manually track product costs for each order.
                </p>
              </CardContent>
            </Card>
            
            <Card className="bg-card/50 backdrop-blur-sm border-border/50">
              <CardContent className="pt-6">
                <div className="h-12 w-12 rounded-lg bg-orange-500/10 flex items-center justify-center mb-4">
                  <Truck className="h-6 w-6 text-orange-500" />
                </div>
                <h3 className="font-semibold text-lg mb-2">RTO Losses</h3>
                <p className="text-muted-foreground text-sm">
                  Every RTO costs you shipping both ways plus wasted ad spend. Are you tracking this?
                </p>
              </CardContent>
            </Card>
            
            <Card className="bg-card/50 backdrop-blur-sm border-border/50">
              <CardContent className="pt-6">
                <div className="h-12 w-12 rounded-lg bg-purple-500/10 flex items-center justify-center mb-4">
                  <TrendingUp className="h-6 w-6 text-purple-500" />
                </div>
                <h3 className="font-semibold text-lg mb-2">Ad Spend Mystery</h3>
                <p className="text-muted-foreground text-sm">
                  Meta shows ROAS, but that's based on revenue. What's your real return after all costs?
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>
      {/* Features Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl font-bold font-display mb-4">
              Everything You Need to Track Real Profit
            </h2>
            <p className="text-muted-foreground text-lg">
              Built specifically for Indian D2C brands selling on Shopify
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              {
                icon: BarChart3,
                title: "True Profit Dashboard",
                description: "See actual profit after COGS, shipping, ads, and RTOs. No more spreadsheet chaos."
              },
              {
                icon: Zap,
                title: "Shopify Auto-Sync",
                description: "Orders and products sync automatically every 5 minutes. Always up to date."
              },
              {
                icon: Truck,
                title: "Delivery Status Import",
                description: "Import delivery status from Shiprocket, Pickify, or any courier via CSV."
              },
              {
                icon: IndianRupee,
                title: "COGS Management",
                description: "Set product costs once. Profit calculates automatically for every order."
              },
              {
                icon: Package,
                title: "Packing Scanner",
                description: "Scan order QR codes during packing. Track what's shipped and when."
              },
              {
                icon: Shield,
                title: "RTO Loss Tracking",
                description: "See exactly how much RTOs cost you. Identify problem products and pincodes."
              }
            ].map((feature, i) => (
              <div key={i} className="flex gap-4">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <feature.icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold mb-1">{feature.title}</h3>
                  <p className="text-muted-foreground text-sm">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      {/* How It Works */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-muted/30">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl font-bold font-display mb-4">
              Get Started in 3 Minutes
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto">
            {[
              {
                step: "1",
                title: "Connect Shopify",
                description: "Add your Shopify store URL and API key. We'll sync your orders and products."
              },
              {
                step: "2",
                title: "Set Your Costs",
                description: "Add COGS for products, shipping cost per order, and your ad spend."
              },
              {
                step: "3",
                title: "See Real Profit",
                description: "Dashboard shows true profit/loss for every order. Updated automatically."
              }
            ].map((item, i) => (
              <div key={i} className="text-center">
                <div className="h-12 w-12 rounded-full bg-primary text-primary-foreground font-bold text-xl flex items-center justify-center mx-auto mb-4">
                  {item.step}
                </div>
                <h3 className="font-semibold text-lg mb-2">{item.title}</h3>
                <p className="text-muted-foreground text-sm">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      {/* Pricing Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-muted/30">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-3xl font-bold font-display mb-4">
              Simple, Transparent Pricing
            </h2>
            <p className="text-muted-foreground text-lg">
              Start free for 7 days. No credit card required. Upgrade anytime.
            </p>
          </div>

          <div className="grid md:grid-cols-4 gap-6 max-w-6xl mx-auto">
            {[
              {
                name: "Free",
                price: "₹0",
                period: "Forever",
                description: "Perfect for trying us out",
                features: [
                  "Up to 500 orders",
                  "Basic dashboard",
                  "Manual cost entry",
                  "Community support"
                ],
                cta: "Start Free",
                href: "/signup",
                highlight: false
              },
              {
                name: "Starter",
                price: "₹999",
                period: "/month",
                description: "For growing brands",
                features: [
                  "Up to 5,000 orders",
                  "Advanced analytics",
                  "CSV imports",
                  "Email support",
                  "State & product insights"
                ],
                cta: "Start 7-Day Trial",
                href: "/signup?plan=starter",
                highlight: true
              },
              {
                name: "Pro",
                price: "₹2,499",
                period: "/month",
                description: "For serious sellers",
                features: [
                  "Unlimited orders",
                  "Real-time sync",
                  "Webhook integration",
                  "Priority support",
                  "API access",
                  "Custom reports"
                ],
                cta: "Start 7-Day Trial",
                href: "/signup?plan=pro",
                highlight: false
              },
              {
                name: "Enterprise",
                price: "Custom",
                period: "pricing",
                description: "For large operations",
                features: [
                  "Everything in Pro",
                  "Dedicated support",
                  "Custom integrations",
                  "SLA guarantee",
                  "Team management",
                  "White-label options"
                ],
                cta: "Contact Sales",
                href: "mailto:sales@storevix.com",
                highlight: false
              }
            ].map((plan, i) => (
              <Card 
                key={i} 
                className={`relative flex flex-col ${plan.highlight ? 'lg:scale-105 border-primary shadow-lg' : 'bg-card/50'}`}
                data-testid={`pricing-plan-${plan.name.toLowerCase()}`}
              >
                {plan.highlight && (
                  <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                    <div className="bg-primary text-primary-foreground text-xs font-bold px-3 py-1 rounded-full">
                      POPULAR
                    </div>
                  </div>
                )}
                <CardContent className="pt-6 pb-6 flex flex-col h-full">
                  <div className="mb-6">
                    <h3 className="text-xl font-bold mb-2">{plan.name}</h3>
                    <p className="text-sm text-muted-foreground mb-4">{plan.description}</p>
                    <div className="mb-2">
                      <span className="text-3xl font-bold">{plan.price}</span>
                      <span className="text-muted-foreground ml-2 text-sm">{plan.period}</span>
                    </div>
                  </div>

                  <div className="mb-6 flex-1">
                    <div className="space-y-3">
                      {plan.features.map((feature, j) => (
                        <div key={j} className="flex items-start gap-3">
                          <CheckCircle className="h-5 w-5 text-emerald-500 flex-shrink-0 mt-0.5" />
                          <span className="text-sm">{feature}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <Link href={plan.href}>
                    <Button 
                      className={`w-full ${plan.highlight ? '' : 'variant-outline'}`}
                      variant={plan.highlight ? 'default' : 'outline'}
                      data-testid={`cta-${plan.name.toLowerCase()}`}
                    >
                      {plan.cta} <ArrowRight className="h-4 w-4 ml-2" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="text-center mt-12">
            <p className="text-muted-foreground mb-4">All plans include 7-day free trial</p>
            <div className="flex items-center justify-center gap-8 flex-wrap max-w-2xl mx-auto">
              {[
                "Real-time profit tracking",
                "Shopify auto-sync",
                "RTO analytics",
                "Multi-user access"
              ].map((feature, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <CheckCircle className="h-4 w-4 text-emerald-500" />
                  <span>{feature}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Value Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl font-bold font-display mb-4">
              Stop Losing Money Without Knowing
            </h2>
            <p className="text-muted-foreground text-lg mb-8">
              Most Shopify sellers don't know their real profit until month-end accounting. 
              By then, it's too late to fix problems.
            </p>
            
            <Link href="/signup">
              <Button size="lg" className="gap-2 text-lg px-8" data-testid="bottom-cta">
                Get Started Free <ArrowRight className="h-5 w-5" />
              </Button>
            </Link>
            
            <p className="text-sm text-muted-foreground flex items-center justify-center gap-2 mt-4">
              <Clock className="h-4 w-4" />
              7 days free trial • No credit card required
            </p>
          </div>
        </div>
      </section>
      {/* Footer */}
      <footer className="py-8 px-4 sm:px-6 lg:px-8 border-t border-border/50">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded bg-primary flex items-center justify-center">
              <IndianRupee className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="font-display font-semibold">storevix</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Built for Indian D2C brands
          </p>
        </div>
      </footer>
    </div>
  );
}
