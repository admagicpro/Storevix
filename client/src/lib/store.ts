import { useState, useEffect } from 'react';

let globalStoreId = 1;

export function useStoreId() {
  const [storeId, setStoreId] = useState(globalStoreId);

  const updateStoreId = (id: number) => {
    globalStoreId = id;
    setStoreId(id);
  };

  return { storeId, setStoreId: updateStoreId };
}
