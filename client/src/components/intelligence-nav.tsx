import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { MapPin, Package, PackageSearch, Rocket } from "lucide-react";

const navItems = [
  { href: "/intelligence/states", label: "States", icon: MapPin },
  { href: "/intelligence/products", label: "Products", icon: Package },
  { href: "/intelligence/inventory", label: "Inventory", icon: PackageSearch },
  { href: "/intelligence/potential", label: "Potential", icon: Rocket },
];

export function IntelligenceNav() {
  const [location] = useLocation();
  
  return (
    <div className="flex items-center gap-1 p-1 bg-muted/50 rounded-lg w-fit" data-testid="intelligence-nav">
      {navItems.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href}>
          <button
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
              location === href
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-background/50"
            )}
            data-testid={`nav-${label.toLowerCase()}`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        </Link>
      ))}
    </div>
  );
}
