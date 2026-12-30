import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallPlatform = 'android' | 'ios-safari' | 'ios-chrome' | 'in-app' | 'other';

function detectPlatform(): InstallPlatform {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent || '';
  const lower = ua.toLowerCase();

  // Check embedded in-app browsers first (Zalo, Facebook, Messenger, Instagram, LINE, TikTok)
  if (/zalo|fbav|fban|fb_iab|messenger|instagram|line\/|tiktok|micromessenger/i.test(ua)) {
    return 'in-app';
  }

  // Detect iPhone / iPad (including iPadOS 13+ reporting MacIntel with touch)
  const isIOS =
    /iphone|ipad|ipod/.test(lower) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

  if (isIOS) {
    if (/crios/i.test(ua)) {
      return 'ios-chrome';
    }
    return 'ios-safari';
  }

  if (/android/.test(lower)) {
    return 'android';
  }

  return 'other';
}

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkStandalone());
  const [platform, setPlatform] = useState<InstallPlatform>(() => detectPlatform());

  useEffect(() => {
    setIsInstalled(checkStandalone());
    setPlatform(detectPlatform());

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      setIsInstalled(checkStandalone());
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    mq.addEventListener?.('change', handleDisplayChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      mq.removeEventListener?.('change', handleDisplayChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    platform,
    isIOS: platform === 'ios-safari' || platform === 'ios-chrome',
    install,
  };
}
