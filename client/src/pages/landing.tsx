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
  Moon,
  ChevronRight,
  Star,
  Sparkles,
  Play
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";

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
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/60 backdrop-blur-xl border-b border-border/40">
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
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Link href="/login">
                <Button variant="ghost" className="hidden sm:flex" data-testid="login-link">Login</Button>
              </Link>
              <Link href="/signup">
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
              <Link href="/signup">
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
              <div className="flex items-center justify-center gap-8 sm:gap-12 flex-wrap">
                {/* Shopify Logo */}
                <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-shadow">
                  <svg className="h-7 w-7" viewBox="0 0 109 124" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M95.8 23.4c-.1-.6-.6-1-1.1-1.1-6.7-.5-13.4-1.1-18.1-3.3-.3-.2-.7-.2-1-.1-.3.1-.6.3-.7.6L68 35.8c-.2.5 0 1.1.5 1.3.5.2 1.1 0 1.3-.5l6.1-14.7c3.9 1.6 9.5 2.1 15.4 2.5.5.4.8 1.1.8 1.8-.1 9.3-3.7 62.8-4.5 73.2l-29.4 8.1c-.6-.4-18.4-16-18.4-16l2.4-85.4c.6-.2 1-.7 1-1.3L42 2.6c0-.4-.2-.7-.5-.9-.3-.2-.7-.3-1.1-.2l-16 4.2c-.5.1-.8.6-.8 1.1l1.1 2.7c-.2.1-.4.3-.5.6L21 95.5c-.1.3 0 .6.2.8l23.2 20.3c.2.2.4.2.6.2.1 0 .2 0 .3-.1l35.9-9.9c.4-.1.7-.5.8-.9.1-.4 4.7-67.6 4.8-81.5 3.8.3 7.4.7 9.2 1.8.2.1.4.2.6.2.6 0 1-.4 1-1 0-1.1-.5-1.7-.8-2z" fill="#95BF47"/>
                    <path d="M69.5 35.8l-6.1 14.7c-.2.5 0 1.1.5 1.3.5.2 1.1 0 1.3-.5l6.1-14.7c-.4-.2-.7-.4-1.1-.6-.3-.1-.5-.2-.7-.2z" fill="#5E8E3E"/>
                    <path d="M68 35.8c-.2.5 0 1.1.5 1.3s1.1 0 1.3-.5l6.1-14.7c-1.6-.7-3.4-1.2-5.4-1.6L68 35.8z" fill="#95BF47"/>
                  </svg>
                  <span className="font-semibold text-[#95BF47]">Shopify</span>
                </div>
                
                {/* Meta Ads Logo */}
                <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-shadow">
                  <svg className="h-7 w-7" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                      <linearGradient id="metaGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#0081FB"/>
                        <stop offset="50%" stopColor="#0064E0"/>
                        <stop offset="100%" stopColor="#0052CC"/>
                      </linearGradient>
                    </defs>
                    <path d="M8.5 18c0-2.5.8-4.8 2.2-6.5 1.6-2 4-3.5 7.3-3.5 3.3 0 5.7 1.5 7.3 3.5 1.4 1.7 2.2 4 2.2 6.5s-.8 4.8-2.2 6.5c-1.6 2-4 3.5-7.3 3.5-3.3 0-5.7-1.5-7.3-3.5-1.4-1.7-2.2-4-2.2-6.5z" fill="url(#metaGradient)"/>
                    <path d="M18 8c6.6 0 12 4.5 12 10s-5.4 10-12 10S6 23.5 6 18 11.4 8 18 8zm0 4c-3.9 0-7 2.7-7 6s3.1 6 7 6 7-2.7 7-6-3.1-6-7-6z" fill="url(#metaGradient)"/>
                    <circle cx="26" cy="10" r="3" fill="#0081FB"/>
                  </svg>
                  <span className="font-semibold bg-gradient-to-r from-[#0081FB] to-[#0052CC] bg-clip-text text-transparent">Meta Ads</span>
                </div>
                
                {/* Shiprocket Logo */}
                <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-shadow">
                  <svg className="h-7 w-7" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M20 4L4 12v16l16 8 16-8V12L20 4z" fill="#7B2D8E"/>
                    <path d="M20 4L4 12l16 8 16-8L20 4z" fill="#9B4DB5"/>
                    <path d="M20 20v16l16-8V12l-16 8z" fill="#5C1D6E"/>
                    <path d="M15 14l10 5v8l-10-5v-8z" fill="white" fillOpacity="0.3"/>
                    <circle cx="20" cy="16" r="4" fill="white"/>
                  </svg>
                  <span className="font-semibold text-[#7B2D8E]">Shiprocket</span>
                </div>
                
                {/* Delhivery Logo */}
                <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800/50 border border-border/50 shadow-sm hover:shadow-md transition-shadow">
                  <svg className="h-7 w-7" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="4" y="12" width="32" height="16" rx="4" fill="#E31E24"/>
                    <path d="M12 18h4v4h-4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z" fill="white"/>
                    <circle cx="32" cy="28" r="4" fill="#E31E24"/>
                    <circle cx="12" cy="28" r="4" fill="#E31E24"/>
                  </svg>
                  <span className="font-semibold text-[#E31E24]">Delhivery</span>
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
                <div className="h-48 bg-gradient-to-br from-background/80 to-muted/20 rounded-xl border border-border/50 flex items-end justify-between p-4 gap-1.5">
                  {[65, 45, 80, 55, 70, 90, 60, 75, 85, 50, 95, 70].map((height, i) => (
                    <motion.div 
                      key={i} 
                      className="flex-1 flex flex-col items-center gap-1"
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: 0.5, delay: 0.8 + (i * 0.05) }}
                      style={{ transformOrigin: 'bottom' }}
                    >
                      <div 
                        className="w-full bg-gradient-to-t from-primary to-purple-500 rounded-t-sm"
                        style={{ height: `${height}%` }}
                      />
                    </motion.div>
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
      <section className="py-24 px-4 sm:px-6 lg:px-8">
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
                icon: IndianRupee,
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
      <section className="py-24 px-4 sm:px-6 lg:px-8 bg-muted/30">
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

      {/* Pricing Section */}
      <section className="py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-3xl mx-auto text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold font-display mb-4">
              Simple, Transparent Pricing
            </h2>
            <p className="text-muted-foreground text-lg">
              Start free for 7 days. No credit card required.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
            {[
              {
                name: "Free",
                price: "₹0",
                period: "forever",
                description: "For trying out",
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
                name: "Pro",
                price: "₹1,999",
                period: "/month",
                description: "For growing brands",
                features: [
                  "Unlimited orders",
                  "Auto Shopify sync",
                  "CSV status import",
                  "ROAS & analytics",
                  "Priority support",
                  "Webhook integration"
                ],
                cta: "Start 7-Day Trial",
                href: "/signup?plan=pro",
                highlight: true
              },
              {
                name: "Enterprise",
                price: "Custom",
                period: "",
                description: "For large operations",
                features: [
                  "Everything in Pro",
                  "Dedicated support",
                  "Custom integrations",
                  "Multi-store support",
                  "Team access",
                  "SLA guarantee"
                ],
                cta: "Contact Sales",
                href: "mailto:hello@storevix.com",
                highlight: false
              }
            ].map((plan, i) => (
              <Card 
                key={i} 
                className={`relative flex flex-col rounded-2xl ${plan.highlight ? 'border-primary shadow-xl shadow-primary/10 scale-105' : 'bg-card/50 border-border/50'}`}
                data-testid={`pricing-plan-${plan.name.toLowerCase()}`}
              >
                {plan.highlight && (
                  <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                    <div className="bg-gradient-to-r from-primary to-purple-600 text-white text-xs font-bold px-4 py-1.5 rounded-full shadow-lg">
                      MOST POPULAR
                    </div>
                  </div>
                )}
                <CardContent className="pt-8 pb-6 flex flex-col h-full">
                  <div className="mb-6">
                    <h3 className="text-xl font-bold mb-1">{plan.name}</h3>
                    <p className="text-sm text-muted-foreground mb-4">{plan.description}</p>
                    <div className="mb-2">
                      <span className="text-4xl font-bold font-display">{plan.price}</span>
                      {plan.period && <span className="text-muted-foreground ml-1">{plan.period}</span>}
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
                      className={`w-full rounded-xl h-12 ${plan.highlight ? 'bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 shadow-lg' : ''}`}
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
              
              <Link href="/signup">
                <Button size="lg" className="gap-2 text-lg px-8 h-14 bg-white text-primary hover:bg-white/90 rounded-xl shadow-xl" data-testid="bottom-cta">
                  Get Started Free <ArrowRight className="h-5 w-5" />
                </Button>
              </Link>
              
              <p className="text-sm text-white/60 flex items-center justify-center gap-2 mt-6">
                <Clock className="h-4 w-4" />
                7 days free trial • No credit card • Setup in 3 minutes
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-4 sm:px-6 lg:px-8 border-t border-border/50">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-purple-600 flex items-center justify-center">
                <TrendingUp className="h-4 w-4 text-white" />
              </div>
              <span className="font-display font-bold text-lg">Storevix</span>
            </div>
            <p className="text-sm text-muted-foreground text-center">
              Built with love for Indian D2C brands
            </p>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <a href="mailto:hello@storevix.com" className="hover:text-foreground transition-colors">Contact</a>
              <span>•</span>
              <a href="#" className="hover:text-foreground transition-colors">Privacy</a>
              <span>•</span>
              <a href="#" className="hover:text-foreground transition-colors">Terms</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
