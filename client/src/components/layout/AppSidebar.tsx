import { Link, useLocation } from "wouter";
import { 
  LayoutDashboard, 
  ShoppingBag, 
  Link2, 
  FileInput, 
  PackageCheck, 
  Settings, 
  Tag,
  Store,
  Sparkles
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/" },
  { icon: ShoppingBag, label: "Orders", href: "/orders" },
  { icon: Sparkles, label: "AI Targeting", href: "/targeting-intelligence" },
  { icon: Link2, label: "Integrations", href: "/integrations" },
  { icon: FileInput, label: "Update Status", href: "/import-csv" },
  { icon: PackageCheck, label: "Packing Scanner", href: "/packing-scanner" },
  { icon: Tag, label: "Products", href: "/products" },
  { icon: Settings, label: "Cost Settings", href: "/settings" },
];

export function AppSidebar() {
  const [location] = useLocation();

  return (
    <div className="w-64 border-r bg-sidebar min-h-screen flex flex-col">
      <div className="h-16 flex items-center px-6 border-b">
        <Store className="w-6 h-6 text-primary mr-2" />
        <span className="font-bold font-display text-lg">ProfitDash</span>
      </div>

      <div className="flex-1 py-4 flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const isActive = location === item.href;
          return (
            <Link 
              key={item.href} 
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-6 py-3 text-sm font-medium transition-colors cursor-pointer",
                isActive 
                  ? "bg-primary/10 text-primary border-r-2 border-primary" 
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <item.icon className="w-5 h-5" />
              {item.label}
            </Link>
          );
        })}
      </div>

      <div className="p-4 border-t">
        <div className="bg-card p-4 rounded-lg border shadow-sm">
          <p className="text-xs text-muted-foreground mb-1">Current Plan</p>
          <p className="font-bold text-sm">Pro Plan</p>
        </div>
      </div>
    </div>
  );
}
