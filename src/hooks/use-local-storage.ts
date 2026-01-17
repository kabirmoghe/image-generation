import { useState, useEffect, useRef } from 'react';

// Strip large data (like base64 images) from state before persisting to localStorage
// This prevents exceeding the ~5-10MB localStorage limit
function stripLargeData<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  // Handle arrays
  if (Array.isArray(value)) {
    return value.map(item => stripLargeData(item)) as T;
  }

  // Handle objects - look for chat state structure
  const obj = value as Record<string, any>;

  // If this looks like a chat message with images, strip the images
  if (obj.images && Array.isArray(obj.images)) {
    const { images, ...rest } = obj;
    return rest as T;
  }

  // If this has conversations array, process each conversation
  if (obj.conversations && Array.isArray(obj.conversations)) {
    return {
      ...obj,
      conversations: obj.conversations.map((conv: any) => ({
        ...conv,
        messages: conv.messages?.map((msg: any) => {
          if (msg.images) {
            const { images, ...msgRest } = msg;
            return msgRest;
          }
          return msg;
        }),
      })),
    } as T;
  }

  return value;
}

export function useLocalStorage<T>(
  key: string,
  initialValue: T
): [T, (value: T | ((val: T) => T)) => void, boolean] {
  // Start with initialValue for SSR consistency
  const [storedValue, setStoredValue] = useState<T>(initialValue);
  const [isLoaded, setIsLoaded] = useState(false);
  const isInitialized = useRef(false);

  // Keep a ref to the current value to avoid stale closure issues
  const currentValueRef = useRef<T>(initialValue);

  // Load from localStorage after mount (client-side only)
  useEffect(() => {
    if (isInitialized.current) return;
    isInitialized.current = true;

    try {
      const item = window.localStorage.getItem(key);
      if (item) {
        const parsed = JSON.parse(item);
        setStoredValue(parsed);
        currentValueRef.current = parsed;
      }
    } catch (error) {
      console.error(`Error loading ${key} from localStorage:`, error);
    }
    setIsLoaded(true);
  }, [key]);

  // Return a wrapped version of useState's setter function that
  // persists the new value to localStorage
  const setValue = (value: T | ((val: T) => T)) => {
    try {
      // Use ref for current value to avoid stale closure
      const valueToStore = value instanceof Function ? value(currentValueRef.current) : value;

      // Update both state and ref
      setStoredValue(valueToStore);
      currentValueRef.current = valueToStore;

      // Strip large data (like base64 images) before persisting to localStorage
      // to avoid exceeding the ~5-10MB storage limit
      const valueForStorage = stripLargeData(valueToStore);
      window.localStorage.setItem(key, JSON.stringify(valueForStorage));
    } catch (error) {
      console.error(`Error saving ${key} to localStorage:`, error);
    }
  };

  return [storedValue, setValue, isLoaded];
}
