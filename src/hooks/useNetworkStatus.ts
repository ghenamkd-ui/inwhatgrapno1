import { useCallback, useEffect, useState } from 'react';

export const NETWORK_OFFLINE_EVENT = 'inwhatgrap:network-offline';
export const NETWORK_ONLINE_EVENT = 'inwhatgrap:network-online';

export function useNetworkStatus() {
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [serverUnreachable, setServerUnreachable] = useState<boolean>(false);
  const [checkingConnection, setCheckingConnection] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setBrowserOnline(true);
      setServerUnreachable(false);
    };

    const handleOffline = () => {
      setBrowserOnline(false);
    };

    const handleNetOffline = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setBrowserOnline(false);
      }
      setServerUnreachable(true);
    };

    const handleNetOnline = () => {
      setBrowserOnline(true);
      setServerUnreachable(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(NETWORK_OFFLINE_EVENT, handleNetOffline);
    window.addEventListener(NETWORK_ONLINE_EVENT, handleNetOnline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(NETWORK_OFFLINE_EVENT, handleNetOffline);
      window.removeEventListener(NETWORK_ONLINE_EVENT, handleNetOnline);
    };
  }, []);

  const retryConnection = useCallback(async (): Promise<boolean> => {
    const navOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    setBrowserOnline(navOnline);
    if (!navOnline) {
      return false;
    }

    setCheckingConnection(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        setServerUnreachable(false);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
      setCheckingConnection(false);
    }
  }, []);

  const isOffline = !browserOnline || serverUnreachable;

  return {
    browserOnline,
    serverUnreachable,
    isOffline,
    checkingConnection,
    setServerUnreachable,
    retryConnection,
  };
}
