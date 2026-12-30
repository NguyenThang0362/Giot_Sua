import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { getLastReloadBuildId, setLastReloadBuildId } from '../lib/storage';

interface UseAutoUpdateOptions {
  /** True when user is actively editing a form, sheet, or running a live timer */
  isBusy: boolean;
}

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export function useAutoUpdate({ isBusy }: UseAutoUpdateOptions) {
  const [updatePending, setUpdatePending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [latestBuildId, setLatestBuildId] = useState<string>(__APP_BUILD_ID__);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const pendingBuildIdRef = useRef<string | null>(null);
  const isBusyRef = useRef(isBusy);
  isBusyRef.current = isBusy;

  const performSafeReload = useCallback((targetBuildId?: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (isBusyRef.current) {
      setUpdatePending(true);
      return;
    }
    if (targetBuildId) {
      if (getLastReloadBuildId() === targetBuildId) {
        // Prevent infinite reload loops on the same build ID
        setUpdatePending(false);
        return;
      }
      setLastReloadBuildId(targetBuildId);
    }
    window.location.reload();
  }, []);

  const checkForNewVersion = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    setChecking(true);
    try {
      // Layer 1: Ask browser / iOS Safari to re-check sw.js immediately
      if (registrationRef.current) {
        await registrationRef.current.update().catch(() => {});
      }

      // Layer 2: Fetch uncached version.json with real timestamp cache-buster
      const res = await fetch(`./version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      setLastCheckedAt(Date.now());
      if (res.ok) {
        const data = (await res.json()) as { buildId?: string };
        if (data.buildId && data.buildId !== __APP_BUILD_ID__) {
          setLatestBuildId(data.buildId);
          pendingBuildIdRef.current = data.buildId;
          setUpdatePending(true);
          if (!isBusyRef.current) {
            performSafeReload(data.buildId);
          }
          return true;
        }
      }
      return false;
    } catch {
      return false;
    } finally {
      setChecking(false);
    }
  }, [performSafeReload]);

  // Register Service Worker with autoUpdate
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let hadController = Boolean(navigator.serviceWorker.controller);
    let controllerChangedHandled = false;
    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (controllerChangedHandled) return;
      controllerChangedHandled = true;
      setUpdatePending(true);
      if (!isBusyRef.current) {
        performSafeReload(pendingBuildIdRef.current || undefined);
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    try {
      registerSW({
        immediate: true,
        onRegisteredSW(_swUrl, r) {
          if (r) {
            registrationRef.current = r;
            void r.update().catch(() => {});
          }
        },
        onNeedRefresh() {
          setUpdatePending(true);
          if (!isBusyRef.current) {
            performSafeReload(pendingBuildIdRef.current || undefined);
          }
        },
      });
    } catch {
      // Ignore registration failure in restricted environments
    }

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, [performSafeReload]);

  // Layer 3: Actively poll on wake, bfcache restore (iOS Safari), reconnect & interval
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') {
        void checkForNewVersion();
      }
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted || document.visibilityState === 'visible') {
        void checkForNewVersion();
      }
    };
    const onOnline = () => {
      void checkForNewVersion();
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForNewVersion();
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
      window.clearInterval(interval);
    };
  }, [checkForNewVersion]);

  // Layer 4: Safe reload once mom finishes saving/closing sheet or timer stops
  useEffect(() => {
    if (updatePending && !isBusy) {
      const t = window.setTimeout(() => {
        performSafeReload(pendingBuildIdRef.current || undefined);
      }, 450);
      return () => window.clearTimeout(t);
    }
  }, [updatePending, isBusy, performSafeReload]);

  return {
    buildId: __APP_BUILD_ID__,
    buildTime: __APP_BUILD_TIME__,
    latestBuildId,
    updatePending,
    checking,
    lastCheckedAt,
    checkForNewVersion,
    applyUpdateNow: () => performSafeReload(pendingBuildIdRef.current || undefined),
  };
}
