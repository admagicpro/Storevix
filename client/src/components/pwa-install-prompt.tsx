import { useState, useEffect } from "react";
import { Download, Share, SquarePlus, ArrowUp, Smartphone, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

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

export function usePWAInstallStatus() {
  const [isStandalone, setIsStandalone] = useState(true);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    const checkStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(checkStandalone);
    setIsChecking(false);
  }, []);

  return { isInstalled: isStandalone, isChecking };
}

export function PWAInstallGate({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const checkStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(checkStandalone);

    const ua = navigator.userAgent;
    const ios = (/iPad|iPhone|iPod/.test(ua) || 
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && 
      !(window as any).MSStream;
    setIsIOS(ios);

    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const hasSmallScreen = window.innerWidth <= 1024;
    const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
    const mobile = (isTouchDevice && isCoarsePointer && hasSmallScreen) || uaMobile || ios;
    setIsMobile(mobile);

    setIsChecking(false);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
      setInstalling(false);
    }
  };

  if (isChecking) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (isStandalone || !isMobile) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-background/95 flex flex-col" data-testid="pwa-install-gate">
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-primary rounded-2xl flex items-center justify-center shadow-2xl mb-6">
          <span className="text-4xl font-bold text-white">S</span>
        </div>

        <h1 className="text-2xl font-bold text-foreground mb-2">
          Install Storevix
        </h1>
        <p className="text-muted-foreground mb-8 max-w-xs">
          Add Storevix to your home screen for the best experience and quick access
        </p>

        {isIOS ? (
          <div className="w-full max-w-sm space-y-4">
            <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
              <h3 className="font-semibold text-foreground text-left">
                Follow these steps:
              </h3>
              
              <div className="flex items-start gap-4">
                <div className="flex-shrink-0 w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                  <span className="text-primary font-bold">1</span>
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium text-foreground">Tap the Share button</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Look for the <Share className="inline h-4 w-4 mx-1" /> icon at the bottom of Safari
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="flex-shrink-0 w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                  <span className="text-primary font-bold">2</span>
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium text-foreground">Scroll & tap "Add to Home Screen"</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Find <SquarePlus className="inline h-4 w-4 mx-1" /> Add to Home Screen in the menu
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="flex-shrink-0 w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                  <span className="text-primary font-bold">3</span>
                </div>
                <div className="flex-1 text-left">
                  <p className="font-medium text-foreground">Tap "Add" to confirm</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    The app will appear on your home screen
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-primary animate-bounce mt-4">
              <ArrowUp className="h-5 w-5 rotate-180" />
              <span className="text-sm font-medium">Share button is below</span>
              <ArrowUp className="h-5 w-5 rotate-180" />
            </div>
          </div>
        ) : (
          <div className="w-full max-w-sm space-y-4">
            <Button
              onClick={handleInstall}
              disabled={!deferredPrompt || installing}
              className="w-full h-14 text-lg font-semibold rounded-xl shadow-lg"
              data-testid="pwa-install-button"
            >
              {installing ? (
                <>Installing...</>
              ) : (
                <>
                  <Download className="h-5 w-5 mr-2" />
                  Install App
                </>
              )}
            </Button>

            {!deferredPrompt && (
              <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                <h3 className="font-semibold text-foreground text-left">
                  Manual installation:
                </h3>
                
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                    <span className="text-primary font-bold">1</span>
                  </div>
                  <div className="flex-1 text-left">
                    <p className="font-medium text-foreground">Open browser menu</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Tap the three dots (⋮) in Chrome
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                    <span className="text-primary font-bold">2</span>
                  </div>
                  <div className="flex-1 text-left">
                    <p className="font-medium text-foreground">Tap "Add to Home screen"</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Or "Install app" if available
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 flex items-center gap-2 text-muted-foreground text-sm">
          <Smartphone className="h-4 w-4" />
          <span>Works like a native app</span>
        </div>
      </div>

      <div className="p-6 border-t border-border bg-card/50">
        <div className="flex items-center justify-center gap-6 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span>Fast access</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span>No app store</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            <span>Full screen</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PWAInstallPrompt() {
  return null;
}
