import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  LayoutDashboard, 
  BarChart3, 
  ShoppingCart, 
  Package, 
  Settings, 
  Upload, 
  Zap,
  ChevronRight,
  ChevronLeft,
  X,
  CheckCircle,
  Sparkles
} from "lucide-react";
import { cn } from "@/lib/utils";

interface TourStep {
  title: string;
  description: string;
  icon: any;
  highlight?: string;
}

const tourSteps: TourStep[] = [
  {
    title: "Welcome to Storevix!",
    description: "Let's take a quick tour to help you understand how to track your Shopify store's real profit. This will only take a minute!",
    icon: Sparkles,
  },
  {
    title: "Dashboard Overview",
    description: "Your dashboard shows all key metrics at a glance - Total Revenue, Net Profit, RTO Losses, Delivery Rate, and more. Each card is clickable for detailed insights.",
    icon: LayoutDashboard,
    highlight: "dashboard",
  },
  {
    title: "Analytics Deep-Dive",
    description: "The Analytics page shows you which products and states are profitable or causing losses. Sort by delivery rate or net profit to identify problem areas.",
    icon: BarChart3,
    highlight: "analytics",
  },
  {
    title: "Orders Management",
    description: "View all your orders with their current status - Delivered, RTO, In Transit, NDR, etc. Sync orders from Shopify with one click.",
    icon: ShoppingCart,
    highlight: "orders",
  },
  {
    title: "Product COGS",
    description: "Set the Cost of Goods Sold (COGS) for each product. This is crucial for accurate profit calculations. Products without COGS use the fallback value.",
    icon: Package,
    highlight: "products",
  },
  {
    title: "Update Delivery Status",
    description: "Import CSV files from your shipping provider (Shiprocket, Delhivery, etc.) to update order statuses. Map columns once and save for future imports.",
    icon: Upload,
    highlight: "import-csv",
  },
  {
    title: "Integrate Your Services",
    description: "In Integrations, connect at least ONE service: Shopify for orders, Meta Ads for marketing costs, or a Shipping provider for delivery status. This enables automatic syncing and accurate profit tracking.",
    icon: Zap,
    highlight: "integrations",
  },
  {
    title: "Configure Costs",
    description: "Set your fixed shipping cost, fallback COGS, and ad spend per order in Settings. These values are used when calculating profit for each order.",
    icon: Settings,
    highlight: "settings",
  },
  {
    title: "You're All Set!",
    description: "Connect at least one integration (Shopify, Meta Ads, or Shipping), then configure your costs. Import delivery statuses via CSV to see accurate profit calculations. Happy selling!",
    icon: CheckCircle,
  },
];

interface OnboardingTourProps {
  onComplete: () => void;
  onSkip: () => void;
}

export default function OnboardingTour({ onComplete, onSkip }: OnboardingTourProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const step = tourSteps[currentStep];
  const Icon = step.icon;
  const isLastStep = currentStep === tourSteps.length - 1;
  const isFirstStep = currentStep === 0;

  const handleNext = () => {
    if (isLastStep) {
      onComplete();
    } else {
      setCurrentStep(prev => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirstStep) {
      setCurrentStep(prev => prev - 1);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <Card className="w-full max-w-md border-0 shadow-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white">
        <CardHeader className="pb-2 relative">
          <Button
            variant="ghost"
            size="icon"
            onClick={onSkip}
            className="absolute right-2 top-2 h-8 w-8 text-slate-400 hover:text-white hover:bg-slate-700"
            data-testid="tour-skip-button"
          >
            <X className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-3 pr-8">
            <div className={cn(
              "h-12 w-12 rounded-xl flex items-center justify-center",
              isFirstStep ? "bg-gradient-to-br from-indigo-500 to-purple-600" :
              isLastStep ? "bg-gradient-to-br from-emerald-500 to-green-600" :
              "bg-gradient-to-br from-blue-500 to-indigo-600"
            )}>
              <Icon className="h-6 w-6 text-white" />
            </div>
            <div>
              <CardTitle className="text-lg">{step.title}</CardTitle>
              <p className="text-xs text-slate-400 mt-0.5">
                Step {currentStep + 1} of {tourSteps.length}
              </p>
            </div>
          </div>
        </CardHeader>
        
        <CardContent className="pt-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            {step.description}
          </p>
          
          {step.highlight && (
            <div className="mt-4 p-3 bg-slate-800/50 rounded-lg border border-slate-700">
              <p className="text-xs text-slate-400">
                <span className="text-indigo-400 font-medium">Tip:</span> Look for the "{step.title.replace(' Deep-Dive', '').replace(' Management', '').replace(' COGS', '').replace('Connect ', '').replace('Configure ', '').replace('Update ', '')}" option in the sidebar menu.
              </p>
            </div>
          )}

          {/* Progress dots */}
          <div className="flex items-center justify-center gap-1.5 mt-6">
            {tourSteps.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentStep(idx)}
                className={cn(
                  "h-2 rounded-full transition-all",
                  idx === currentStep 
                    ? "w-6 bg-indigo-500" 
                    : idx < currentStep 
                    ? "w-2 bg-emerald-500" 
                    : "w-2 bg-slate-600 hover:bg-slate-500"
                )}
                data-testid={`tour-dot-${idx}`}
              />
            ))}
          </div>
        </CardContent>

        <CardFooter className="flex items-center justify-between pt-2">
          <Button
            variant="ghost"
            onClick={handlePrev}
            disabled={isFirstStep}
            className="text-slate-400 hover:text-white hover:bg-slate-700 disabled:opacity-30"
            data-testid="tour-prev-button"
          >
            <ChevronLeft className="h-4 w-4 mr-1" />
            Back
          </Button>
          
          <div className="flex items-center gap-2">
            {!isLastStep && (
              <Button
                variant="ghost"
                onClick={onSkip}
                className="text-slate-400 hover:text-white hover:bg-slate-700"
                data-testid="tour-skip-text"
              >
                Skip tour
              </Button>
            )}
            <Button
              onClick={handleNext}
              className={cn(
                "min-w-[100px]",
                isLastStep 
                  ? "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700" 
                  : "bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700"
              )}
              data-testid="tour-next-button"
            >
              {isLastStep ? (
                <>
                  Get Started
                  <CheckCircle className="h-4 w-4 ml-1" />
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </>
              )}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
