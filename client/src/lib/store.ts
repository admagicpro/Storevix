import { useState, useEffect } from 'react';

let globalStoreId: number | null = null;
let storePromise: Promise<number> | null = null;

async function fetchMyStore(): Promise<number> {
  const res = await fetch('/api/stores/my-store');
  if (!res.ok) {
    throw new Error('Failed to fetch store');
  }
  const store = await res.json();
  globalStoreId = store.id;
  return store.id;
}

export function useStoreId() {
  const [storeId, setStoreId] = useState<number | null>(globalStoreId);
  const [loading, setLoading] = useState(globalStoreId === null);

  useEffect(() => {
    if (globalStoreId !== null) {
      setStoreId(globalStoreId);
      setLoading(false);
      return;
    }

    // Only fetch once, share the promise
    if (!storePromise) {
      storePromise = fetchMyStore();
    }

    storePromise
      .then((id) => {
        setStoreId(id);
        setLoading(false);
      })
      .catch((error) => {
        console.error('Failed to load store:', error);
        setLoading(false);
      });
  }, []);

  const updateStoreId = (id: number) => {
    globalStoreId = id;
    setStoreId(id);
  };

  return { storeId, setStoreId: updateStoreId, loading };
}

// Reset store cache on logout
export function clearStoreCache() {
  globalStoreId = null;
  storePromise = null;
}
