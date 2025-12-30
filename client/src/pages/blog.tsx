import { Link, useRoute } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, ArrowRight, TrendingUp, Calendar, Clock, User, ChevronRight } from "lucide-react";

const blogPosts = [
  {
    id: "profit-tracking-guide",
    title: "Why 90% of Indian D2C Founders Don't Know Their Real Profit",
    excerpt: "Shopify shows revenue, not profit. Here's why that's costing you lakhs and how to fix it.",
    author: "Storevix Team",
    date: "December 28, 2024",
    readTime: "8 min read",
    category: "Profit Analytics",
    featured: true,
  },
  {
    id: "rto-guide",
    title: "The Complete Guide to Reducing RTO in Indian E-commerce",
    excerpt: "RTOs can kill your margins. Learn proven strategies to reduce return-to-origin rates and protect your profit.",
    author: "Storevix Team", 
    date: "December 25, 2024",
    readTime: "12 min read",
    category: "Operations",
    featured: false,
  },
  {
    id: "cogs-setup",
    title: "How to Set Up COGS Tracking for Your Shopify Store",
    excerpt: "Step-by-step guide to tracking Cost of Goods Sold and calculating true profit margins.",
    author: "Storevix Team",
    date: "December 20, 2024",
    readTime: "6 min read",
    category: "Getting Started",
    featured: false,
  },
];

function BlogArticle({ articleId }: { articleId: string }) {
  const post = blogPosts.find(p => p.id === articleId);
  
  if (!post) {
    return (
      <div className="max-w-4xl mx-auto text-center py-20">
        <h1 className="text-2xl font-bold mb-4">Article Not Found</h1>
        <p className="text-muted-foreground mb-6">The article you're looking for doesn't exist.</p>
        <Link href="/blog">
          <Button>Back to Blog</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <Link href="/blog">
        <Button variant="ghost" className="mb-8 gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Blog
        </Button>
      </Link>

      <article className="prose prose-lg dark:prose-invert max-w-none">
        <div className="mb-8">
          <span className="inline-block px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium mb-4">
            {post.category}
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold font-display mb-6 !mt-0">
            {post.title}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-8">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4" />
              <span>{post.author}</span>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              <span>{post.date}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4" />
              <span>{post.readTime}</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-primary/10 via-purple-500/10 to-pink-500/10 p-8 mb-12 border border-primary/20">
          <p className="text-lg font-medium !my-0">
            "We did ₹50 lakhs in revenue last month but I have no idea if we actually made money."
          </p>
          <p className="text-sm text-muted-foreground mt-2 !mb-0">
            — Every D2C founder at some point
          </p>
        </div>

        <p className="lead text-xl text-muted-foreground">
          If you're running a D2C brand in India, chances are you've experienced this exact feeling. 
          Your Shopify dashboard shows impressive revenue numbers, but when you check your bank balance, 
          something doesn't add up.
        </p>

        <h2>The Revenue Illusion</h2>
        <p>
          Shopify is great at showing you how much money came in. But it's terrible at telling you 
          what you actually kept. Here's what's missing from that beautiful revenue chart:
        </p>

        <ul>
          <li><strong>Cost of Goods Sold (COGS)</strong> - What you paid for the product</li>
          <li><strong>Shipping costs</strong> - Both forward and RTO shipping</li>
          <li><strong>Ad spend attribution</strong> - How much you spent to get that order</li>
          <li><strong>RTO losses</strong> - The silent profit killer</li>
          <li><strong>Payment gateway fees</strong> - 2-3% that disappears on every order</li>
        </ul>

        <h2>The RTO Problem No One Talks About</h2>
        <p>
          In India, the average RTO rate for D2C brands is <strong>25-30%</strong>. That means for every 
          10 orders you ship, 2-3 come back. But here's what makes it worse:
        </p>

        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-6 my-8">
          <h3 className="text-rose-600 dark:text-rose-400 !mt-0">The True Cost of an RTO</h3>
          <ul className="!mb-0">
            <li>Forward shipping cost: ₹80</li>
            <li>Return shipping cost: ₹80</li>
            <li>Product damage/quality check: ₹20-50</li>
            <li>Ad spend wasted: ₹150-300</li>
            <li><strong>Total loss per RTO: ₹330-510</strong></li>
          </ul>
        </div>

        <p>
          If you're doing 1000 orders/month with a 25% RTO rate, you're losing <strong>₹82,500 to ₹1.27 lakhs every month</strong> 
          just on RTOs. Are you tracking this? Most founders aren't.
        </p>

        <h2>The Meta Ads ROAS Trap</h2>
        <p>
          Your Meta Ads dashboard says you're getting 3x ROAS. Sounds great, right? But that 3x is 
          calculated on <em>revenue</em>, not profit. When you factor in:
        </p>

        <ul>
          <li>40% COGS (average for dropshipping)</li>
          <li>15% shipping and handling</li>
          <li>25% RTO rate</li>
          <li>3% payment gateway fees</li>
        </ul>

        <p>
          Your "3x ROAS" might actually be <strong>0.8x on profit</strong>. You're losing money on 
          every rupee you spend on ads.
        </p>

        <h2>How to Fix This: Track Real Profit</h2>
        <p>
          The solution isn't complicated. You need a system that:
        </p>

        <ol>
          <li><strong>Syncs with Shopify</strong> to get all your orders automatically</li>
          <li><strong>Tracks COGS</strong> for each product</li>
          <li><strong>Calculates shipping costs</strong> including RTO reverse logistics</li>
          <li><strong>Attributes ad spend</strong> to individual orders</li>
          <li><strong>Shows profit/loss by status</strong> - Delivered = Profit, RTO = Loss</li>
        </ol>

        <h2>What We Built at Storevix</h2>
        <p>
          We built Storevix specifically for Indian D2C brands because we saw this problem firsthand. 
          Our founders ran D2C brands and couldn't find a single tool that showed actual profit.
        </p>

        <p>Here's what you get:</p>

        <div className="grid sm:grid-cols-2 gap-4 my-8 not-prose">
          {[
            { title: "Real Profit Dashboard", desc: "See profit after all costs, not just revenue" },
            { title: "7-Status Order Tracking", desc: "Track every order from created to delivered/RTO" },
            { title: "COGS Management", desc: "Set product costs once, track forever" },
            { title: "RTO Loss Analytics", desc: "See exactly how much RTOs are costing you" },
            { title: "State-wise Performance", desc: "Identify high-RTO zones and optimize" },
            { title: "Product Profitability", desc: "Know which products actually make money" },
          ].map((item, i) => (
            <div key={i} className="p-4 rounded-lg bg-muted/50 border border-border/50">
              <h4 className="font-semibold mb-1">{item.title}</h4>
              <p className="text-sm text-muted-foreground">{item.desc}</p>
            </div>
          ))}
        </div>

        <h2>The Bottom Line</h2>
        <p>
          If you don't know your real profit, you can't make good business decisions. You might be 
          scaling a losing product. You might be spending on ads that don't work. You might be 
          shipping to zones that destroy your margins.
        </p>

        <p>
          <strong>Revenue is vanity. Profit is sanity.</strong>
        </p>

        <div className="not-prose mt-12 p-8 rounded-2xl bg-gradient-to-br from-primary via-purple-600 to-pink-600 text-white text-center">
          <h3 className="text-2xl font-bold font-display mb-4">Ready to See Your Real Profit?</h3>
          <p className="text-white/80 mb-6 max-w-md mx-auto">
            Start free with up to 100 orders/month. No credit card required.
          </p>
          <Link href="/login">
            <Button size="lg" className="bg-white text-primary hover:bg-white/90 gap-2">
              Start Free Trial <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </article>
    </div>
  );
}

function BlogList() {
  const featuredPost = blogPosts.find(p => p.featured);
  const otherPosts = blogPosts.filter(p => !p.featured);

  return (
    <div className="max-w-6xl mx-auto">
      <div className="text-center mb-16">
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold font-display mb-4">
          Storevix Blog
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Insights, guides, and strategies for Indian D2C founders to maximize profit and scale smarter.
        </p>
      </div>

      {featuredPost && (
        <Link href={`/blog/${featuredPost.id}`}>
          <Card className="mb-12 overflow-hidden hover:shadow-xl transition-shadow cursor-pointer group" data-testid="featured-post">
            <div className="grid md:grid-cols-2 gap-0">
              <div className="bg-gradient-to-br from-primary via-purple-600 to-pink-600 p-8 md:p-12 flex items-center">
                <div className="text-white">
                  <span className="inline-block px-3 py-1 rounded-full bg-white/20 text-sm font-medium mb-4">
                    Featured
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold font-display mb-4 group-hover:underline">
                    {featuredPost.title}
                  </h2>
                  <p className="text-white/80 mb-6">{featuredPost.excerpt}</p>
                  <div className="flex items-center gap-4 text-sm text-white/60">
                    <span>{featuredPost.date}</span>
                    <span>•</span>
                    <span>{featuredPost.readTime}</span>
                  </div>
                </div>
              </div>
              <div className="bg-muted/30 p-8 md:p-12 flex items-center justify-center">
                <div className="text-center">
                  <TrendingUp className="h-24 w-24 text-primary/20 mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground">Click to read full article</p>
                </div>
              </div>
            </div>
          </Card>
        </Link>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {otherPosts.map((post) => (
          <Link key={post.id} href={`/blog/${post.id}`}>
            <Card className="h-full hover:shadow-lg transition-shadow cursor-pointer group" data-testid={`post-${post.id}`}>
              <CardContent className="p-6">
                <span className="inline-block px-2 py-1 rounded-full bg-muted text-xs font-medium mb-3">
                  {post.category}
                </span>
                <h3 className="font-semibold text-lg mb-2 group-hover:text-primary transition-colors">
                  {post.title}
                </h3>
                <p className="text-sm text-muted-foreground mb-4">{post.excerpt}</p>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{post.date}</span>
                  <span>{post.readTime}</span>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="text-center mt-16 p-8 rounded-2xl bg-muted/30 border border-border/50">
        <h3 className="text-xl font-bold font-display mb-2">Want more insights?</h3>
        <p className="text-muted-foreground mb-4">
          Join 500+ D2C founders getting weekly profit tips.
        </p>
        <Link href="/login">
          <Button className="gap-2">
            Start Using Storevix <ChevronRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
}

export default function Blog() {
  const [match, params] = useRoute("/blog/:id");
  const articleId = params?.id;
  const isArticle = match && articleId;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/50 bg-background/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/">
              <div className="flex items-center gap-3 cursor-pointer">
                <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary via-purple-500 to-pink-500 flex items-center justify-center">
                  <TrendingUp className="h-5 w-5 text-white" />
                </div>
                <span className="font-display font-bold text-xl">Storevix</span>
              </div>
            </Link>
            <div className="flex items-center gap-4">
              <Link href="/blog">
                <Button variant="ghost">Blog</Button>
              </Link>
              <Link href="/login">
                <Button>Get Started</Button>
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="py-12 px-4 sm:px-6 lg:px-8">
        {isArticle && articleId ? <BlogArticle articleId={articleId} /> : <BlogList />}
      </main>

      <footer className="py-12 px-4 sm:px-6 lg:px-8 border-t border-border/50">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} Storevix. Built for Indian D2C brands.
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            Proprietor: <strong>DROPZO TECHNOLOGIES</strong>
          </p>
        </div>
      </footer>
    </div>
  );
}
