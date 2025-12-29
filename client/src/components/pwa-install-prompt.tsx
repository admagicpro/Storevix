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
  // Disabled force install popup - allow mobile users to access the app directly
  return <>{children}</>;
}

export function PWAInstallPrompt() {
  return null;
}
