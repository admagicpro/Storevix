import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Store, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useStoreId } from "@/lib/store";

interface StoreNameNudgeModalProps {
  stores: Array<{ id: number; name: string; shopifyUrl?: string | null }>;
}

export function StoreNameNudgeModal({ stores }: StoreNameNudgeModalProps) {
  const { storeId } = useStoreId();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [storeToUpdate, setStoreToUpdate] = useState<{ id: number; name: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (dismissed || !stores || stores.length === 0 || !storeId) return;
    
    const sessionKey = `store_name_nudge_shown_${storeId}`;
    const alreadyShown = sessionStorage.getItem(sessionKey);
    
    if (alreadyShown) return;
    
    const currentStore = stores.find(s => s.id === storeId);
    if (!currentStore) return;
    
    const needsName = isGenericStoreName(currentStore.name);
    
    if (needsName) {
      const shouldShow = Math.random() < 0.4;
      
      if (shouldShow) {
        setTimeout(() => {
          setStoreToUpdate({ id: currentStore.id, name: currentStore.name });
          setNewName("");
          setIsOpen(true);
          sessionStorage.setItem(sessionKey, "true");
        }, 3000);
      }
    }
  }, [stores, storeId, dismissed]);

  const isGenericStoreName = (name: string): boolean => {
    if (!name || name.trim() === "") return true;
    const lowerName = name.toLowerCase().trim();
    
    const genericPatterns = [
      /^my store$/i,
      /^store\s*\d*$/i,
      /^new store$/i,
      /^untitled$/i,
      /^test$/i,
      /^default$/i,
      /^store$/i,
    ];
    
    return genericPatterns.some(pattern => pattern.test(lowerName));
  };

  const updateStoreMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length < 2) {
        throw new Error("Please enter a valid store name (at least 2 characters)");
      }
      
      const res = await fetch(`/api/stores/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName }),
      });
      
      if (!res.ok) throw new Error("Failed to update store name");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stores"] });
      toast.success("Store name updated!");
      setIsOpen(false);
      setStoreToUpdate(null);
      setNewName("");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to update store name");
    }
  });

  const handleSave = () => {
    if (!storeToUpdate || !newName.trim()) return;
    updateStoreMutation.mutate({ id: storeToUpdate.id, name: newName.trim() });
  };

  const handleSkip = () => {
    setIsOpen(false);
    setDismissed(true);
    setStoreToUpdate(null);
    setNewName("");
  };

  if (!storeToUpdate) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open) handleSkip();
    }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-primary" />
            Name Your Store
          </DialogTitle>
          <DialogDescription>
            Give your store a memorable name to easily identify it in the dashboard.
          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          <div className="flex items-center gap-4 p-4 rounded-lg bg-muted/50 border">
            <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
              <Store className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-muted-foreground">Current name</p>
              <p className="font-medium text-sm">{storeToUpdate.name}</p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <label className="text-sm font-medium">
              Enter a new store name
            </label>
            <Input
              type="text"
              placeholder="e.g., My Fashion Store, Electronics Hub"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full"
              data-testid="input-store-name-nudge"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  handleSave();
                }
              }}
            />
            <p className="text-xs text-muted-foreground">
              Choose a name that helps you identify this store quickly.
            </p>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button 
            variant="outline" 
            onClick={handleSkip}
            className="sm:order-1"
            data-testid="button-skip-store-name"
          >
            Skip for now
          </Button>
          <Button 
            onClick={handleSave}
            disabled={!newName.trim() || updateStoreMutation.isPending}
            className="sm:order-2"
            data-testid="button-save-store-name"
          >
            {updateStoreMutation.isPending ? "Saving..." : "Save Name"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
