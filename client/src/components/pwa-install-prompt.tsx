import { useState, useEffect } from "react";
import { X, Download, Share, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

registerServiceWorker();

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const checkStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(checkStandalone);

    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(ios);

    const wasDismissed = localStorage.getItem("pwa-prompt-dismissed");
    if (wasDismissed) {
      const dismissedTime = parseInt(wasDismissed, 10);
      if (Date.now() - dismissedTime < 7 * 24 * 60 * 60 * 1000) {
        setDismissed(true);
        return;
      }
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setTimeout(() => setShowPrompt(true), 2000);
    };

    window.addEventListener("beforeinstallprompt", handler);

    if (ios && !checkStandalone) {
      setTimeout(() => setShowPrompt(true), 3000);
    }

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setShowPrompt(false);
      }
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    setDismissed(true);
    localStorage.setItem("pwa-prompt-dismissed", Date.now().toString());
  };

  if (isStandalone || dismissed || !showPrompt) {
    return null;
  }

  return (
    <div
      className={cn(
        "fixed bottom-0 left-0 right-0 z-50 p-4 md:hidden",
        "animate-in slide-in-from-bottom duration-300"
      )}
      data-testid="pwa-install-prompt"
    >
      <div className="bg-gradient-to-r from-primary/95 to-primary rounded-2xl p-4 shadow-2xl border border-primary-foreground/10 backdrop-blur-lg">
        <button
          onClick={handleDismiss}
          className="absolute top-2 right-2 p-1.5 rounded-full hover:bg-white/20 transition-colors"
          aria-label="Dismiss"
          data-testid="pwa-dismiss"
        >
          <X className="h-4 w-4 text-white" />
        </button>

        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 w-12 h-12 bg-white rounded-xl flex items-center justify-center shadow-lg">
            <span className="text-2xl font-bold text-primary">S</span>
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-white font-semibold text-base">
              Install Storevix
            </h3>
            <p className="text-white/80 text-sm mt-0.5">
              Add to home screen for quick access
            </p>
          </div>
        </div>

        {isIOS ? (
          <div className="mt-4 bg-white/10 rounded-xl p-3">
            <p className="text-white/90 text-sm flex items-center gap-2">
              <span className="flex-shrink-0">Tap</span>
              <Share className="h-4 w-4 flex-shrink-0" />
              <span>then</span>
              <span className="bg-white/20 px-2 py-0.5 rounded flex items-center gap-1">
                <Plus className="h-3.5 w-3.5" />
                Add to Home Screen
              </span>
            </p>
          </div>
        ) : (
          <Button
            onClick={handleInstall}
            className="w-full mt-4 bg-white text-primary hover:bg-white/90 font-semibold h-11 rounded-xl shadow-lg"
            data-testid="pwa-install-button"
          >
            <Download className="h-4 w-4 mr-2" />
            Install App
          </Button>
        )}
      </div>
    </div>
  );
}
