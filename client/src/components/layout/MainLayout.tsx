import { ReactNode, useRef } from "react";
import { AppSidebar } from "./AppSidebar";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";
import { useLocation } from "wouter";

interface MainLayoutProps {
  children: ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [, setLocation] = useLocation();

  const handleQuickUpload = () => {
    setLocation('/import-csv');
  };

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <main className="flex-1 overflow-auto">
        <div className="h-16 border-b bg-card flex items-center justify-between px-8">
          <h1 className="font-display font-semibold text-lg">Dashboard</h1>
          <div className="flex items-center gap-4">
             <Button 
               variant="outline" 
               size="sm" 
               className="gap-2"
               onClick={handleQuickUpload}
               data-testid="header-csv-upload"
             >
               <Upload className="w-4 h-4" />
               Update via CSV
             </Button>
             <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs">
                JS
             </div>
          </div>
        </div>
        <div className="p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
