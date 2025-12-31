import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { 
  ArrowRight, 
  BarChart3, 
  TrendingUp, 
  Package, 
  Truck, 
  DollarSign,
  CheckCircle,
  Zap,
  Shield,
  Clock,
  Sun,
  Moon,
  ChevronRight,
  Star,
  Sparkles,
  Play
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChatWidget } from "@/components/chat-widget";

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
      className="h-9 w-9 rounded-full"
      data-testid="theme-toggle"
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function AnimatedCounter({ value, prefix = "", suffix = "" }: { value: string; prefix?: string; suffix?: string }) {
  return (
    <span className="tabular-nums">
      {prefix}{value}{suffix}
    </span>
  );
}

function FloatingCard({ children, delay = 0, className = "" }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export default function Landing() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-slate-50/50 to-white dark:from-background dark:via-background dark:to-background overflow-hidden">
      {/* Modern Animated Background */}
      <div className="fixed inset-0 -z-10">
        {/* Light mode: subtle gradient mesh */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.15),rgba(255,255,255,0))] dark:bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.3),rgba(0,0,0,0))]" />
        <div className="absolute top-0 -left-40 w-[500px] h-[500px] bg-gradient-to-br from-primary/10 via-purple-400/10 to-pink-400/10 dark:from-primary/20 dark:via-purple-500/20 dark:to-pink-500/20 rounded-full blur-3xl" />
        <div className="absolute top-1/4 -right-40 w-[400px] h-[400px] bg-gradient-to-bl from-blue-400/10 via-indigo-400/10 to-purple-400/10 dark:from-purple-500/20 dark:via-indigo-500/15 dark:to-blue-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-1/4 w-[600px] h-[400px] bg-gradient-to-tr from-emerald-400/5 via-teal-400/5 to-cyan-400/5 dark:from-emerald-500/10 dark:via-teal-500/10 dark:to-cyan-500/10 rounded-full blur-3xl" />
        {/* Subtle dot pattern for light mode */}
        <div className="absolute inset-0 dark:hidden" style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(0,0,0,0.03) 1px, transparent 0)', backgroundSize: '32px 32px' }} />
      </div>

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-xl border-b border-border/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-primary/25">
                  <TrendingUp className="h-5 w-5 text-white" />
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 h-3 w-3 bg-emerald-500 rounded-full border-2 border-background" />
              </div>
              <span className="font-display font-bold text-xl tracking-tight">Storevix</span>
            </div>
            <nav className="hidden md:flex items-center gap-1">
              <a href="#features" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-features">Features</a>
              <a href="#how-it-works" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-how-it-works">How It Works</a>
              <a href="#pricing" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-pricing">Pricing</a>
              <Link href="/blog" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-blog">Blog</Link>
            </nav>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Link href="/login">
                <Button variant="ghost" className="hidden sm:flex" data-testid="login-link">Login</Button>
              </Link>
              <Link href="/login">
                <Button className="gap-2 bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 shadow-lg shadow-primary/25" data-testid="signup-link">
                  Start Free <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-28 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 relative">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-4xl mx-auto mb-16">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-primary/10 via-purple-500/10 to-pink-500/10 border border-primary/20 text-sm font-medium mb-8"
            >
              <Sparkles className="h-4 w-4 text-primary" />
              <span className="bg-gradient-to-r from-primary to-purple-600 bg-clip-text text-transparent">Built for Indian D2C & Dropshipping Brands</span>
            </motion.div>
            
            <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="text-4xl sm:text-5xl lg:text-7xl font-bold font-display tracking-tight mb-6 leading-tight"
            >
              Know Your{" "}
              <span className="relative">
                <span className="bg-gradient-to-r from-primary via-purple-500 to-pink-500 bg-clip-text text-transparent">Real Profit</span>
                <svg className="absolute -bottom-2 left-0 w-full" viewBox="0 0 300 12" fill="none">
                  <path d="M2 10C50 4 150 2 298 8" stroke="url(#gradient)" strokeWidth="3" strokeLinecap="round"/>
                  <defs>
                    <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#6366f1"/>
                      <stop offset="50%" stopColor="#a855f7"/>
                      <stop offset="100%" stopColor="#ec4899"/>
                    </linearGradient>
                  </defs>
                </svg>
              </span>
              <br />on Every Order
            </motion.h1>
            
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="text-lg sm:text-xl text-muted-foreground mb-10 max-w-2xl mx-auto"
            >
              Stop guessing. Track actual profit after COGS, shipping, ad spend, and RTOs. 
              The only dashboard that shows you what you <span className="text-foreground font-medium">really</span> earn from Shopify.
            </motion.p>
            
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="flex flex-col sm:flex-row items-center justify-center gap-4"
            >
              <Link href="/login">
                <Button size="lg" className="gap-2 text-lg px-8 h-14 bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 shadow-xl shadow-primary/25 rounded-xl" data-testid="hero-cta">
                  Start Free Trial <ArrowRight className="h-5 w-5" />
                </Button>
              </Link>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle className="h-4 w-4 text-emerald-500" />
                <span>No credit card required</span>
              </div>
            </motion.div>

            {/* Trust badges */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.5 }}
              className="flex items-center justify-center gap-6 mt-12 flex-wrap"
            >
              {["500+ Brands", "₹10Cr+ Tracked", "99.9% Uptime"].map((badge, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Star className="h-4 w-4 text-yellow-500 fill-yellow-500" />
                  <span>{badge}</span>
                </div>
              ))}
            </motion.div>

            {/* Integration Logos */}
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.6 }}
              className="mt-16"
            >
              <p className="text-sm text-muted-foreground mb-6">Seamlessly integrates with</p>
              <div className="flex items-center justify-center gap-3 sm:gap-5 flex-wrap max-w-4xl mx-auto">
                {/* Shopify Logo */}
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <svg className="h-6 w-6" viewBox="0 0 256 292" xmlns="http://www.w3.org/2000/svg">
                    <path d="M223.774 57.34c-.201-1.46-1.48-2.268-2.537-2.357-1.055-.088-23.383-1.743-23.383-1.743s-15.507-15.395-17.209-17.099c-1.703-1.703-5.029-1.185-6.32-.805-.19.056-3.388 1.043-8.678 2.68-5.18-14.906-14.322-28.604-30.405-28.604-.444 0-.901.018-1.358.044C129.31 3.407 123.644.779 118.75.779c-37.465 0-55.364 46.835-60.976 70.635-14.558 4.511-24.9 7.718-26.221 8.133-8.126 2.549-8.383 2.805-9.45 10.462C21.3 95.806.038 260.235.038 260.235l165.678 31.042 89.77-19.42S223.973 58.8 223.774 57.34zM156.49 40.848l-14.019 4.339c.005-.988.01-1.96.01-3.023 0-9.264-1.286-16.723-3.349-22.636 8.287 1.04 13.806 10.469 17.358 21.32zm-27.638 8.544c-11.502 3.533-24.04 7.47-36.652 11.357 7.082-27.136 20.45-40.242 32.065-45.184 4.54 8.91 4.66 22.464 4.587 33.827zm-16.576-50.168c2.084 0 4.13.652 6.107 1.932-15.394 7.238-31.852 25.481-38.834 61.921-10.087 3.123-19.98 6.186-28.936 8.96 7.997-27.147 24.668-72.813 61.663-72.813z" fill="#95BF47"/>
                    <path d="M221.237 54.983c-1.055-.088-23.383-1.743-23.383-1.743s-15.507-15.395-17.209-17.099c-.637-.634-1.496-.96-2.394-1.072l-12.527 255.166 89.762-19.418s-31.982-216.577-32.182-218.026c-.201-1.448-1.48-2.267-2.537-2.357-.53.649.47.55.47.549z" fill="#5E8E3E"/>
                    <path d="M135.242 104.585l-11.083 32.926s-9.722-5.155-21.548-5.155c-17.415 0-18.287 10.927-18.287 13.677 0 15.013 39.14 20.795 39.14 55.993 0 27.694-17.548 45.536-41.238 45.536-28.41 0-42.956-17.68-42.956-17.68l7.605-25.123s14.943 12.838 27.565 12.838c8.243 0 11.596-6.49 11.596-11.232 0-19.616-32.127-20.49-32.127-52.727 0-27.129 19.472-53.382 58.778-53.382 15.145 0 22.555 4.329 22.555 4.329z" fill="#FFF"/>
                  </svg>
                  <span className="font-semibold text-[#95BF47] text-sm">Shopify</span>
                </div>
                
                {/* Meta Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/meta.png" alt="Meta" className="h-5 object-contain" />
                </div>
                
                {/* Shiprocket Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/shiprocket.png" alt="Shiprocket" className="h-6 object-contain" />
                </div>
                
                {/* Delhivery Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/delhivery.png" alt="Delhivery" className="h-5 object-contain" />
                </div>
                
                {/* BlueDart Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/bluedart.png" alt="BlueDart" className="h-5 object-contain" />
                </div>
                
                {/* Shadowfax Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/shadowfax.png" alt="Shadowfax" className="h-5 object-contain" />
                </div>
                
                {/* Ecom Express Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/ecomexpress.png" alt="Ecom Express" className="h-6 object-contain" />
                </div>
                
                {/* iThink Logistics Logo */}
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-all hover:scale-105">
                  <img src="/logos/ithink.png" alt="iThink Logistics" className="h-4 object-contain" />
                </div>
              </div>
            </motion.div>
          </div>

          {/* Dashboard Preview */}
          <motion.div 
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.4 }}
            className="relative max-w-5xl mx-auto"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-primary/30 via-purple-500/30 to-pink-500/30 blur-3xl opacity-40 -z-10 scale-110" />
            <div className="rounded-2xl border border-border/50 bg-card/80 backdrop-blur-sm shadow-2xl overflow-hidden">
              <div className="bg-muted/50 px-4 py-3 border-b border-border/50 flex items-center gap-3">
                <div className="flex gap-2">
                  <div className="h-3 w-3 rounded-full bg-rose-500" />
                  <div className="h-3 w-3 rounded-full bg-amber-500" />
                  <div className="h-3 w-3 rounded-full bg-emerald-500" />
                </div>
                <div className="flex-1 flex justify-center">
                  <div className="px-4 py-1 rounded-md bg-background/50 text-xs text-muted-foreground">
                    storevix.com/dashboard
                  </div>
                </div>
              </div>
              <div className="p-6 bg-gradient-to-br from-card via-card to-muted/20">
                {/* Simulated Dashboard */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                  <FloatingCard delay={0.5} className="p-4 rounded-xl bg-gradient-to-br from-background to-muted/30 border border-border/50 shadow-sm">
                    <p className="text-xs text-muted-foreground mb-1">Total Revenue</p>
                    <p className="text-2xl font-bold font-display">₹4,85,230</p>
                    <div className="flex items-center gap-1 mt-1">
                      <TrendingUp className="h-3 w-3 text-emerald-500" />
                      <p className="text-xs text-emerald-500 font-medium">+12.5%</p>
                    </div>
                  </FloatingCard>
                  <FloatingCard delay={0.6} className="p-4 rounded-xl bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 border border-emerald-500/20 shadow-sm">
                    <p className="text-xs text-muted-foreground mb-1">Net Profit</p>
                    <p className="text-2xl font-bold font-display text-emerald-600 dark:text-emerald-400">₹1,24,890</p>
                    <p className="text-xs text-muted-foreground mt-1">25.7% margin</p>
                  </FloatingCard>
                  <FloatingCard delay={0.7} className="p-4 rounded-xl bg-gradient-to-br from-background to-muted/30 border border-border/50 shadow-sm">
                    <p className="text-xs text-muted-foreground mb-1">Orders</p>
                    <p className="text-2xl font-bold font-display">847</p>
                    <p className="text-xs text-muted-foreground mt-1">This month</p>
                  </FloatingCard>
                  <FloatingCard delay={0.8} className="p-4 rounded-xl bg-gradient-to-br from-background to-muted/30 border border-border/50 shadow-sm">
                    <p className="text-xs text-muted-foreground mb-1">ROAS</p>
                    <p className="text-2xl font-bold font-display">3.2x</p>
                    <div className="flex items-center gap-1 mt-1">
                      <TrendingUp className="h-3 w-3 text-emerald-500" />
                      <p className="text-xs text-emerald-500 font-medium">+0.4x</p>
                    </div>
                  </FloatingCard>
                </div>
                
                {/* Simulated Chart */}
                <div className="h-48 bg-gradient-to-br from-background/80 to-muted/20 rounded-xl border border-border/50 flex items-end justify-around p-4 pb-6 gap-2">
                  {[65, 45, 80, 55, 70, 90, 60, 75, 85, 50, 95, 70].map((height, i) => (
                    <motion.div 
                      key={i} 
                      className="flex-1 max-w-8 bg-gradient-to-t from-primary to-purple-500 rounded-t-md"
                      initial={{ height: 0 }}
                      animate={{ height: `${height * 1.3}px` }}
                      transition={{ duration: 0.6, delay: 0.8 + (i * 0.06), ease: "easeOut" }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Problem Section */}
      <section className="py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50/80 to-white dark:from-muted/30 dark:to-background relative">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(0,0,0,0.02)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:40px_40px]" />
        <div className="max-w-7xl mx-auto relative">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-sm font-medium mb-6">
              The Problem
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              Shopify Shows Revenue,<br />Not Real Profit
            </h2>
            <p className="text-muted-foreground text-lg">
              Your dashboard says ₹5 lakh revenue. But after all costs, what's actually left?
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-6 max-w-4xl mx-auto">
            {[
              {
                icon: Package,
                color: "rose",
                title: "COGS Mystery",
                description: "Shopify doesn't track product costs. You're flying blind on actual margins."
              },
              {
                icon: Truck,
                color: "orange",
                title: "RTO Black Hole",
                description: "Every RTO = double shipping + wasted ads. Are you even tracking this?"
              },
              {
                icon: TrendingUp,
                color: "purple",
                title: "Fake ROAS",
                description: "Meta shows 3x ROAS on revenue. Real ROAS on profit? Often below 1x."
              }
            ].map((item, i) => (
              <Card key={i} className="bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-lg transition-shadow">
                <CardContent className="pt-6">
                  <div className={`h-12 w-12 rounded-xl bg-${item.color}-500/10 flex items-center justify-center mb-4`}>
                    <item.icon className={`h-6 w-6 text-${item.color}-500`} />
                  </div>
                  <h3 className="font-semibold text-lg mb-2">{item.title}</h3>
                  <p className="text-muted-foreground text-sm">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-24 px-4 sm:px-6 lg:px-8 scroll-mt-20">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-sm font-medium mb-6">
              The Solution
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              Everything You Need for True Profit
            </h2>
            <p className="text-muted-foreground text-lg">
              Built specifically for Indian D2C brands on Shopify
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[
              {
                icon: BarChart3,
                title: "Real Profit Dashboard",
                description: "See actual profit after COGS, shipping, ads, and RTOs. No more spreadsheet chaos.",
                gradient: "from-primary to-purple-500"
              },
              {
                icon: Zap,
                title: "Auto Shopify Sync",
                description: "Orders sync automatically. Always up to date without lifting a finger.",
                gradient: "from-amber-500 to-orange-500"
              },
              {
                icon: Truck,
                title: "7-Status Tracking",
                description: "Created, Manifested, In Transit, NDR, Delivered, RTO, Cancelled - all tracked.",
                gradient: "from-emerald-500 to-teal-500"
              },
              {
                icon: DollarSign,
                title: "COGS Management",
                description: "Set product costs once. Profit calculates automatically for every order.",
                gradient: "from-rose-500 to-pink-500"
              },
              {
                icon: Package,
                title: "CSV Status Import",
                description: "Import delivery status from Shiprocket, Pickify, or any courier via CSV.",
                gradient: "from-blue-500 to-cyan-500"
              },
              {
                icon: Shield,
                title: "RTO Loss Analytics",
                description: "See exactly how much RTOs cost you. Identify problem products and states.",
                gradient: "from-violet-500 to-purple-500"
              }
            ].map((feature, i) => (
              <div key={i} className="group relative p-6 rounded-2xl bg-gradient-to-br from-muted/50 to-muted/20 border border-border/50 hover:border-primary/30 transition-all hover:shadow-lg">
                <div className={`h-12 w-12 rounded-xl bg-gradient-to-br ${feature.gradient} flex items-center justify-center mb-4 shadow-lg`}>
                  <feature.icon className="h-6 w-6 text-white" />
                </div>
                <h3 className="font-semibold text-lg mb-2">{feature.title}</h3>
                <p className="text-muted-foreground text-sm">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-24 px-4 sm:px-6 lg:px-8 bg-muted/30 scroll-mt-20">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              Setup in Under 3 Minutes
            </h2>
            <p className="text-muted-foreground text-lg">
              No complex integrations. Just connect and start tracking.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto">
            {[
              {
                step: "1",
                title: "Connect Shopify",
                description: "Add your store URL and API key. We'll sync everything automatically."
              },
              {
                step: "2",
                title: "Set Your Costs",
                description: "Add product COGS, fixed shipping cost, and ad spend per order."
              },
              {
                step: "3",
                title: "See Real Profit",
                description: "Dashboard shows true profit/loss for every order. Updated in real-time."
              }
            ].map((item, i) => (
              <div key={i} className="text-center relative">
                {i < 2 && (
                  <div className="hidden md:block absolute top-6 left-[60%] w-[80%] border-t-2 border-dashed border-primary/30" />
                )}
                <div className="h-12 w-12 rounded-full bg-gradient-to-br from-primary to-purple-600 text-white font-bold text-xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-primary/25 relative z-10">
                  {item.step}
                </div>
                <h3 className="font-semibold text-lg mb-2">{item.title}</h3>
                <p className="text-muted-foreground text-sm">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonials Section */}
      <section className="py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-sm font-medium mb-6">
              Trusted by D2C Founders
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              What Indian Brands Say
            </h2>
            <p className="text-muted-foreground text-lg">
              Join 500+ D2C founders who've stopped guessing and started knowing
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {[
              {
                quote: "Finally, a tool that shows me exactly where my money goes. Found out 3 products were actually losing money. Stopped selling them, profit up 40%.",
                author: "Rahul S.",
                role: "Fashion D2C Brand",
                location: "Mumbai",
                metric: "+40% Profit"
              },
              {
                quote: "Our RTO rate was 28%. After seeing state-wise analytics, we optimized COD restrictions for high-RTO zones. RTO dropped to 18% in 2 months.",
                author: "Priya M.",
                role: "Beauty & Skincare",
                location: "Bangalore",
                metric: "-10% RTO"
              },
              {
                quote: "Spent ₹2L/month on Meta ads, thought we were 3x ROAS. Storevix showed real profit ROAS was 1.2x. Restructured campaigns, now genuinely profitable.",
                author: "Vikram K.",
                role: "Electronics Accessories",
                location: "Delhi",
                metric: "Real ROAS"
              }
            ].map((testimonial, i) => (
              <Card key={i} className="bg-card/50 backdrop-blur-sm border-border/50 hover:shadow-lg transition-shadow" data-testid={`testimonial-${i}`}>
                <CardContent className="pt-6">
                  <div className="flex items-center gap-1 mb-4">
                    {[1,2,3,4,5].map((star) => (
                      <Star key={star} className="h-4 w-4 text-yellow-500 fill-yellow-500" />
                    ))}
                  </div>
                  <p className="text-sm mb-6 leading-relaxed">"{testimonial.quote}"</p>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-sm">{testimonial.author}</p>
                      <p className="text-xs text-muted-foreground">{testimonial.role}</p>
                      <p className="text-xs text-muted-foreground">{testimonial.location}</p>
                    </div>
                    <div className="px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                      {testimonial.metric}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-8 max-w-4xl mx-auto">
            {[
              { value: "500+", label: "Active Brands" },
              { value: "₹10Cr+", label: "Revenue Tracked" },
              { value: "25L+", label: "Orders Analyzed" },
              { value: "99.9%", label: "Uptime SLA" }
            ].map((stat, i) => (
              <div key={i} className="text-center">
                <p className="text-3xl sm:text-4xl font-bold font-display bg-gradient-to-r from-primary to-purple-600 bg-clip-text text-transparent">
                  {stat.value}
                </p>
                <p className="text-sm text-muted-foreground mt-1">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-24 px-4 sm:px-6 lg:px-8 bg-muted/30 scroll-mt-20">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              Simple, Transparent Pricing
            </h2>
            <p className="text-muted-foreground text-lg">
              Pay only for the orders you sync. Start free, scale as you grow.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
            {[
              {
                name: "Free",
                priceInr: "₹0",
                priceUsd: "$0",
                period: "/month",
                description: "Try it out",
                orderLimit: "100 orders/month",
                features: [
                  "Full dashboard access",
                  "Shopify auto-sync",
                  "CSV status import",
                  "Basic analytics"
                ],
                cta: "Start Free",
                href: "/signup",
                highlight: false
              },
              {
                name: "Basic",
                priceInr: "₹999",
                priceUsd: "$10",
                period: "/month",
                description: "For small stores",
                orderLimit: "400 orders/month",
                features: [
                  "Everything in Free",
                  "Product insights",
                  "State analytics",
                  "Email support"
                ],
                cta: "Get Started",
                href: "/signup?plan=basic",
                highlight: false
              },
              {
                name: "Growth",
                priceInr: "₹2,499",
                priceUsd: "$25",
                period: "/month",
                description: "For growing brands",
                orderLimit: "1,500 orders/month",
                features: [
                  "Everything in Basic",
                  "Advanced analytics",
                  "ROAS calculations",
                  "Priority support"
                ],
                cta: "Start Free Trial",
                href: "/signup?plan=growth",
                highlight: true,
                popular: true
              },
              {
                name: "Pro",
                priceInr: "₹4,999",
                priceUsd: "$50",
                period: "/month",
                description: "For scaling operations",
                orderLimit: "5,000 orders/month",
                fairUsage: true,
                features: [
                  "Everything in Growth",
                  "Multi-store support",
                  "Webhook integration",
                  "Dedicated support"
                ],
                cta: "Start Free Trial",
                href: "/signup?plan=pro",
                highlight: false
              }
            ].map((plan, i) => (
              <Card 
                key={i} 
                className={`relative flex flex-col rounded-2xl ${plan.highlight ? 'border-primary shadow-xl shadow-primary/10 lg:scale-105 z-10' : 'bg-card/50 border-border/50'}`}
                data-testid={`pricing-plan-${plan.name.toLowerCase()}`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                    <div className="bg-gradient-to-r from-primary to-purple-600 text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg">
                      MOST POPULAR
                    </div>
                  </div>
                )}
                <CardContent className="pt-8 pb-6 flex flex-col h-full">
                  <div className="mb-4">
                    <h3 className="text-lg font-bold mb-1">{plan.name}</h3>
                    <p className="text-xs text-muted-foreground mb-3">{plan.description}</p>
                    <div className="mb-1">
                      <span className="text-3xl font-bold font-display">{plan.priceInr}</span>
                      <span className="text-muted-foreground text-sm ml-1">{plan.period}</span>
                      {plan.priceUsd !== "$0" && (
                        <span className="text-muted-foreground text-sm ml-2">({plan.priceUsd})</span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-primary">
                      {plan.orderLimit}
                      {plan.fairUsage && <span className="text-xs text-muted-foreground ml-1">(fair usage)</span>}
                    </div>
                  </div>

                  <div className="mb-4 flex-1">
                    <div className="space-y-2">
                      {plan.features.map((feature, j) => (
                        <div key={j} className="flex items-start gap-2">
                          <CheckCircle className="h-4 w-4 text-emerald-500 flex-shrink-0 mt-0.5" />
                          <span className="text-xs">{feature}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <Link href={plan.href}>
                    <Button 
                      className={`w-full rounded-xl h-10 text-sm ${plan.highlight ? 'bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 shadow-lg' : ''}`}
                      variant={plan.highlight ? 'default' : 'outline'}
                      data-testid={`cta-${plan.name.toLowerCase()}`}
                    >
                      {plan.cta} <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
          
          <div className="text-center mt-8 space-y-2">
            <p className="text-xs text-muted-foreground">
              Billed securely via Shopify Billing. Charged monthly through your Shopify account.
            </p>
            <p className="text-sm text-muted-foreground">
              Need more than 5,000 orders/month? <Link href="/contact" className="text-primary underline">Contact us</Link> for a custom plan.
            </p>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          <div className="relative rounded-3xl bg-gradient-to-br from-primary via-purple-600 to-pink-600 p-12 text-center overflow-hidden">
            <div className="absolute inset-0 bg-grid-pattern opacity-10" />
            <div className="relative z-10">
              <h2 className="text-3xl sm:text-4xl font-bold font-display text-white mb-4">
                Stop Losing Money Without Knowing
              </h2>
              <p className="text-white/80 text-lg mb-8 max-w-xl mx-auto">
                Most Shopify sellers don't know their real profit until month-end. 
                By then, it's too late to fix problems.
              </p>
              
              <Link href="/login">
                <Button size="lg" className="gap-2 text-lg px-8 h-14 bg-white text-primary hover:bg-white/90 rounded-xl shadow-xl" data-testid="bottom-cta">
                  Get Started Free <ArrowRight className="h-5 w-5" />
                </Button>
              </Link>
              
              <p className="text-sm text-white/60 flex items-center justify-center gap-2 mt-6">
                <Clock className="h-4 w-4" />
                Free up to 100 orders • No credit card • Setup in 3 minutes
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-4 sm:px-6 lg:px-8 border-t border-border/50">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col items-center gap-6">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center">
                <TrendingUp className="h-4 w-4 text-white" />
              </div>
              <span className="font-display font-bold text-lg">Storevix</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <Link href="/blog" className="hover:text-foreground transition-colors" data-testid="footer-blog">Blog</Link>
              <Link href="/refund-policy" className="hover:text-foreground transition-colors" data-testid="footer-refund">Cancellation & Refunds</Link>
              <Link href="/terms" className="hover:text-foreground transition-colors" data-testid="footer-terms">Terms & Conditions</Link>
              <Link href="/shipping-policy" className="hover:text-foreground transition-colors" data-testid="footer-shipping">Shipping</Link>
              <Link href="/privacy-policy" className="hover:text-foreground transition-colors" data-testid="footer-privacy">Privacy Policy</Link>
              <Link href="/contact" className="hover:text-foreground transition-colors" data-testid="footer-contact">Contact Us</Link>
            </div>
            <p className="text-sm text-muted-foreground text-center">
              &copy; {new Date().getFullYear()} Storevix. Built with love for Indian D2C brands.
            </p>
            <p className="text-xs text-muted-foreground text-center">
              Proprietor: <strong>DROPZO TECHNOLOGIES</strong>
            </p>
          </div>
        </div>
      </footer>

      {/* Chat Widget */}
      <ChatWidget context="landing" />
    </div>
  );
}
