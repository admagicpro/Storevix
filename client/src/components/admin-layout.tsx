import { useState } from "react";
import { useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  LayoutDashboard, 
  Users, 
  Wallet, 
  CreditCard, 
  BarChart3, 
  Settings, 
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Shield,
  LogOut,
  Target,
  TrendingUp
} from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
  activeSection: string;
  onSectionChange: (section: string) => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: any;
  children?: NavItem[];
}

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "users", label: "Users", icon: Users },
  { 
    id: "marketing", 
    label: "Marketing", 
    icon: Wallet,
    children: [
      { id: "marketingAnalytics", label: "Analytics", icon: TrendingUp },
      { id: "metaAds", label: "Meta Ads Manager", icon: Target },
    ]
  },
  { id: "plans", label: "Plans & Billing", icon: CreditCard },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AdminLayout({ children, activeSection, onSectionChange }: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [expandedMenus, setExpandedMenus] = useState<string[]>(["marketing"]); // Marketing expanded by default
  const [, setLocation] = useLocation();

  const toggleMenu = (menuId: string) => {
    setExpandedMenus(prev => 
      prev.includes(menuId) 
        ? prev.filter(id => id !== menuId)
        : [...prev, menuId]
    );
  };

  const isChildActive = (item: NavItem) => {
    return item.children?.some(child => activeSection === child.id) || false;
  };

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <div 
        className={cn(
          "flex flex-col border-r bg-card transition-all duration-300",
          collapsed ? "w-16" : "w-64"
        )}
      >
        {/* Logo/Header */}
        <div className="flex items-center justify-between p-4 border-b">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <Shield className="h-6 w-6 text-red-500" />
              <span className="font-bold text-lg">Admin</span>
            </div>
          )}
          {collapsed && <Shield className="h-6 w-6 text-red-500 mx-auto" />}
          <Button 
            variant="ghost" 
            size="icon" 
            className="h-8 w-8"
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {/* Navigation */}
        <ScrollArea className="flex-1 py-4">
          <nav className="space-y-1 px-2">
            {navItems.map((item) => (
              <div key={item.id}>
                {item.children ? (
                  <>
                    <Button
                      variant={isChildActive(item) ? "secondary" : "ghost"}
                      className={cn(
                        "w-full justify-start gap-3",
                        collapsed && "justify-center px-2",
                        isChildActive(item) && "bg-primary/10 text-primary"
                      )}
                      onClick={() => !collapsed && toggleMenu(item.id)}
                      data-testid={`nav-${item.id}`}
                    >
                      <item.icon className="h-5 w-5 flex-shrink-0" />
                      {!collapsed && (
                        <>
                          <span className="flex-1 text-left">{item.label}</span>
                          <ChevronDown className={cn(
                            "h-4 w-4 transition-transform",
                            expandedMenus.includes(item.id) && "rotate-180"
                          )} />
                        </>
                      )}
                    </Button>
                    {!collapsed && expandedMenus.includes(item.id) && (
                      <div className="ml-4 mt-1 space-y-1 border-l pl-2">
                        {item.children.map((child) => (
                          <Button
                            key={child.id}
                            variant={activeSection === child.id ? "secondary" : "ghost"}
                            className={cn(
                              "w-full justify-start gap-2 h-9 text-sm",
                              activeSection === child.id && "bg-primary/10 text-primary"
                            )}
                            onClick={() => onSectionChange(child.id)}
                            data-testid={`nav-${child.id}`}
                          >
                            <child.icon className="h-4 w-4 flex-shrink-0" />
                            <span>{child.label}</span>
                          </Button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <Button
                    variant={activeSection === item.id ? "secondary" : "ghost"}
                    className={cn(
                      "w-full justify-start gap-3",
                      collapsed && "justify-center px-2",
                      activeSection === item.id && "bg-primary/10 text-primary"
                    )}
                    onClick={() => onSectionChange(item.id)}
                    data-testid={`nav-${item.id}`}
                  >
                    <item.icon className="h-5 w-5 flex-shrink-0" />
                    {!collapsed && <span>{item.label}</span>}
                  </Button>
                )}
              </div>
            ))}
          </nav>
        </ScrollArea>

        {/* Footer */}
        <div className="border-t p-2">
          <Button
            variant="ghost"
            className={cn(
              "w-full justify-start gap-3 text-muted-foreground hover:text-foreground",
              collapsed && "justify-center px-2"
            )}
            onClick={() => setLocation("/dashboard")}
            data-testid="nav-exit-admin"
          >
            <LogOut className="h-5 w-5 flex-shrink-0" />
            {!collapsed && <span>Exit Admin</span>}
          </Button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
