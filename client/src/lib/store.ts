import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export interface StoreInfo {
  id: number;
  name: string;
  shopifyUrl: string | null;
}

let globalStoreId: number | null = null;
let globalStores: StoreInfo[] = [];
let storePromise: Promise<{ storeId: number; stores: StoreInfo[] }> | null = null;

async function fetchMyStores(): Promise<{ storeId: number; stores: StoreInfo[] }> {
  const res = await fetch('/api/stores/my-stores');
  if (!res.ok) {
    throw new Error('Failed to fetch stores');
  }
  const data = await res.json();
  const stores = data.stores || [];
  let activeStoreId = data.activeStoreId;
  
  // If no active store set but stores exist, use first one
  if (!activeStoreId && stores.length > 0) {
    activeStoreId = stores[0].id;
  }
  
  // If still no store, create one via my-store endpoint
  if (!activeStoreId || stores.length === 0) {
    const storeRes = await fetch('/api/stores/my-store');
    if (storeRes.ok) {
      const store = await storeRes.json();
      activeStoreId = store.id;
      stores.push({ id: store.id, name: store.name, shopifyUrl: store.shopifyUrl });
    }
  }
  
  globalStoreId = activeStoreId;
  globalStores = stores;
  return { storeId: activeStoreId, stores };
}

export function useStoreId() {
  const [storeId, setStoreIdState] = useState<number | null>(globalStoreId);
  const [stores, setStores] = useState<StoreInfo[]>(globalStores);
  const [loading, setLoading] = useState(globalStoreId === null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (globalStoreId !== null) {
      setStoreIdState(globalStoreId);
      setStores(globalStores);
      setLoading(false);
      return;
    }

    if (!storePromise) {
      storePromise = fetchMyStores();
    }

    storePromise
      .then(({ storeId, stores }) => {
        setStoreIdState(storeId);
        setStores(stores);
        setLoading(false);
      })
      .catch((error) => {
        console.error('Failed to load stores:', error);
        setLoading(false);
      });
  }, []);

  const updateStoreId = useCallback((id: number) => {
    globalStoreId = id;
    setStoreIdState(id);
  }, []);

  const switchStore = useCallback(async (newStoreId: number) => {
    try {
      const res = await fetch('/api/stores/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId: newStoreId }),
      });
      
      if (res.ok) {
        globalStoreId = newStoreId;
        setStoreIdState(newStoreId);
        // Invalidate all store-specific queries
        queryClient.invalidateQueries();
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to switch store:', error);
      return false;
    }
  }, [queryClient]);

  const addStore = useCallback(async (name: string, shopifyUrl?: string, shopifyAccessToken?: string) => {
    try {
      const res = await fetch('/api/stores/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, shopifyUrl, shopifyAccessToken }),
      });
      
      if (res.ok) {
        const newStore = await res.json();
        const newStoreInfo = { id: newStore.id, name: newStore.name, shopifyUrl: newStore.shopifyUrl };
        // Refresh global state from server to ensure sync
        const result = await fetchMyStores();
        setStoreIdState(result.storeId);
        setStores(result.stores);
        queryClient.invalidateQueries();
        return newStore;
      }
      return null;
    } catch (error) {
      console.error('Failed to add store:', error);
      return null;
    }
  }, [queryClient]);

  const refreshStores = useCallback(async () => {
    storePromise = null;
    const result = await fetchMyStores();
    setStoreIdState(result.storeId);
    setStores(result.stores);
    return result;
  }, []);

  const renameStore = useCallback(async (storeIdToRename: number, newName: string) => {
    try {
      const res = await fetch(`/api/stores/${storeIdToRename}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      });
      
      if (res.ok) {
        // Update local state
        const updatedStores = stores.map(s => 
          s.id === storeIdToRename ? { ...s, name: newName } : s
        );
        globalStores = updatedStores;
        setStores(updatedStores);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to rename store:', error);
      return false;
    }
  }, [stores]);

  const currentStore = stores.find(s => s.id === storeId);

  return { 
    storeId, 
    setStoreId: updateStoreId, 
    stores, 
    currentStore,
    switchStore, 
    addStore,
    renameStore,
    refreshStores,
    loading 
  };
}

export function clearStoreCache() {
  globalStoreId = null;
  globalStores = [];
  storePromise = null;
}
