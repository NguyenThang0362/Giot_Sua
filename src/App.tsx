import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Baby,
  Droplets,
  Home,
  Snowflake,
  Clock,
  Settings,
  Sun,
  Moon,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FamilyGate } from './components/FamilyGate';
import { DashboardView } from './components/DashboardView';
import { StashView } from './components/StashView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { QuickLogSheet } from './components/QuickLogSheet';
import { Toast } from './components/Toast';
import { useRealClock } from './hooks/useRealClock';
import { useTheme } from './hooks/useTheme';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import { useOverlayBackClose } from './hooks/useOverlayBackClose';
import {
  addStashBag,
  clearMonthlyOverride,
  createCareLogAtomic,
  deleteCareLogAtomic,
  deleteStashBag,
  drawFromBagAndMergeAtomic,
  markStashBagUsed,
  mergeCareLogsAtomic,
  restoreCareLogAtomic,
  restoreStashBag,
  saveMonthlyOverride,
  subscribeFamily,
  subscribeLogs,
  subscribeStash,
  thawStashBag,
  undoMergeCareLogsAtomic,
  updateCareLog,
  updateFamilyProfile,
  updateStashBagVolume,
} from './lib/familyService';
import {
  clearCachedFamily,
  clearFamilyId,
  getActiveDirectTimer,
  getCachedFamily,
  getSavedCaregiver,
  getSavedFamilyId,
  saveActiveDirectTimer,
  saveCachedFamily,
  saveFamilyId,
} from './lib/storage';
import type {
  ActiveDirectTimer,
  AppTab,
  CareLog,
  FamilyDoc,
  FeedSide,
  LogType,
  MonthlyOverride,
  StashBag,
  StashStorage,
  ToastMessage,
} from './lib/types';
import { getDayKey } from './lib/time';

function GiotSuaApp() {
  const { nowMs } = useRealClock();
  const isOnline = useOnlineStatus();

  const [familyId, setFamilyId] = useState<string>(() => getSavedFamilyId());
  const [family, setFamily] = useState<FamilyDoc | null>(() => {
    const savedId = getSavedFamilyId();
    return savedId ? getCachedFamily(savedId) : null;
  });
  const [logs, setLogs] = useState<CareLog[]>([]);
  const [stash, setStash] = useState<StashBag[]>([]);
  const [loadingFamily, setLoadingFamily] = useState<boolean>(() => {
    const savedId = getSavedFamilyId();
    return Boolean(savedId) && !getCachedFamily(savedId);
  });
  const [syncPending, setSyncPending] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryKey, setSyncRetryKey] = useState(0);

  const [tab, setTab] = useState<AppTab>('dashboard');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetInitialType, setSheetInitialType] = useState<LogType>('feed_bottle');
  const [editingLog, setEditingLog] = useState<CareLog | null>(null);
  const [activeTimer, setActiveTimer] = useState<ActiveDirectTimer | null>(() =>
    getActiveDirectTimer()
  );

  // Lifted filter states so swiping back restores exact sub-view context
  const todayKey = getDayKey(nowMs);
  const prevTodayRef = useRef<string>(todayKey);
  const [historyFilterType, setHistoryFilterType] = useState<'all' | 'feed' | 'pump'>('all');
  const [historySelectedDay, setHistorySelectedDay] = useState<string>(todayKey);
  const [stashFilter, setStashFilter] = useState<'chilled' | 'frozen'>('chilled');

  // Auto-advance History selected day across midnight when viewing the previous default day
  useEffect(() => {
    const prevToday = prevTodayRef.current;
    if (todayKey !== prevToday) {
      setHistorySelectedDay((cur) => (cur === prevToday ? todayKey : cur));
      prevTodayRef.current = todayKey;
    }
  }, [todayKey]);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);
  const mainRef = useRef<HTMLElement | null>(null);
  const currentTabRef = useRef<AppTab>('dashboard');
  currentTabRef.current = tab;
  const tabScrollRef = useRef<Record<AppTab, number>>({
    dashboard: 0,
    stash: 0,
    history: 0,
    settings: 0,
  });
  const historyInitializedRef = useRef(false);

  const restoreScrollPosition = useCallback((targetY: number) => {
    const apply = () => {
      if (mainRef.current) {
        mainRef.current.scrollTop = targetY;
      }
    };
    window.requestAnimationFrame(() => {
      apply();
      window.requestAnimationFrame(apply);
    });
    // One extra pass for async layout (e.g. Recharts in HistoryView)
    window.setTimeout(() => {
      if (mainRef.current && Math.abs(mainRef.current.scrollTop - targetY) > 8 && targetY > 0) {
        apply();
      }
    }, 80);
  }, []);

  const navigateToTab = useCallback(
    (nextTab: AppTab) => {
      const prevTab = currentTabRef.current;
      const curScroll = mainRef.current?.scrollTop ?? 0;

      if (nextTab === prevTab) {
        if (mainRef.current && curScroll > 0) {
          mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      tabScrollRef.current[prevTab] = curScroll;
      const curState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      // Stamp current history entry with its exact scroll position before leaving
      window.history.replaceState(
        { ...curState, __gsTab: prevTab, __gsScrollY: curScroll },
        ''
      );
      const nextDepth = (typeof curState.__gsDepth === 'number' ? curState.__gsDepth : 0) + 1;
      window.history.pushState(
        { __gsTab: nextTab, __gsDepth: nextDepth, __gsScrollY: 0 },
        ''
      );
      setTab(nextTab);
      restoreScrollPosition(0);
    },
    [restoreScrollPosition]
  );

  // Initialize baseline history entry and handle edge-swipe Back between tabs
  useEffect(() => {
    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      const curState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      if (!curState.__gsTab) {
        window.history.replaceState(
          { ...curState, __gsTab: 'dashboard', __gsDepth: 0, __gsScrollY: 0 },
          ''
        );
      }
    }

    const handlePopState = (ev: PopStateEvent) => {
      const state = ev.state;
      if (!state || typeof state !== 'object') return;
      const targetTab = state.__gsTab as AppTab | undefined;
      if (!targetTab || !['dashboard', 'stash', 'history', 'settings'].includes(targetTab)) {
        return;
      }
      // Closing an overlay on the same tab: keep tab & exact scroll position untouched
      if (targetTab === currentTabRef.current) {
        return;
      }
      // Save current tab scroll in case user swipes forward
      tabScrollRef.current[currentTabRef.current] = mainRef.current?.scrollTop ?? 0;
      const targetScroll =
        typeof state.__gsScrollY === 'number'
          ? state.__gsScrollY
          : tabScrollRef.current[targetTab] ?? 0;
      setTab(targetTab);
      restoreScrollPosition(targetScroll);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [restoreScrollPosition]);

  const handleCloseSheet = useCallback(() => {
    setSheetOpen(false);
    setEditingLog(null);
  }, []);

  useOverlayBackClose(sheetOpen, handleCloseSheet, 'quick-log');

  const { mode: themeMode, setMode: setThemeMode, cycleMode, isDark } = useTheme(
    nowMs,
    family?.nightStartHour,
    family?.nightEndHour
  );

  // Layer 4 auto-update guard: never interrupt mom while sheet or live nursing timer is active
  const autoUpdate = useAutoUpdate({
    isBusy: sheetOpen || Boolean(activeTimer),
  });

  const showToast = useCallback(
    (
      text: string,
      opts?: { tone?: ToastMessage['tone']; undoLabel?: string; onUndo?: () => void }
    ) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const id = Date.now();
      setToast({ id, text, tone: opts?.tone, undoLabel: opts?.undoLabel, onUndo: opts?.onUndo });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, opts?.onUndo ? 5500 : 3200);
    },
    []
  );

  // Subscribe to Firestore family doc, logs & stash
  useEffect(() => {
    if (!familyId) {
      setFamily(null);
      setLogs([]);
      setStash([]);
      setLoadingFamily(false);
      setFatalError(null);
      return;
    }

    const cached = getCachedFamily(familyId);
    if (cached) {
      setFamily(cached);
      setLoadingFamily(false);
    } else {
      setLoadingFamily(true);
    }
    setFatalError(null);
    setSyncError(null);
    let logsPending = false;
    let stashPending = false;

    const unsubFamily = subscribeFamily(
      familyId,
      (docData, meta) => {
        if (!docData) {
          // Critical fix: NEVER kick the user back to FamilyGate due to a cold/stale local cache miss!
          // Wait until Firestore server authoritatively confirms the document does not exist.
          if (meta.fromCache || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            return;
          }
          clearCachedFamily();
          setFamily(null);
          setLoadingFamily(false);
          setFatalError('Không tìm thấy dữ liệu cho Mã Gia Đình này.');
          return;
        }
        setFamily(docData);
        saveCachedFamily(docData);
        setLoadingFamily(false);
        setFatalError(null);
        setSyncError(null);
      },
      () => {
        setLoadingFamily(false);
        setSyncError('Tạm mất kết nối đồng bộ. Dữ liệu trên máy vẫn được giữ nguyên.');
      }
    );

    const unsubLogs = subscribeLogs(
      familyId,
      (items, pending) => {
        setLogs(items);
        logsPending = pending;
        setSyncPending(logsPending || stashPending);
        setSyncError(null);
      },
      () => setSyncError('Không thể cập nhật danh sách cữ lúc này. Bạn có thể thử lại.'),
      500
    );

    const unsubStash = subscribeStash(
      familyId,
      (items, pending) => {
        setStash(items);
        stashPending = pending;
        setSyncPending(logsPending || stashPending);
        setSyncError(null);
      },
      () => setSyncError('Không thể cập nhật kho sữa lúc này. Bạn có thể thử lại.'),
      500
    );

    return () => {
      unsubFamily();
      unsubLogs();
      unsubStash();
    };
  }, [familyId, syncRetryKey]);

  const handleEnterFamily = (docData: FamilyDoc) => {
    saveFamilyId(docData.familyId);
    saveCachedFamily(docData);
    setFamilyId(docData.familyId);
    setFamily(docData);
    setTab('dashboard');
    tabScrollRef.current = { dashboard: 0, stash: 0, history: 0, settings: 0 };
    window.history.replaceState({ __gsTab: 'dashboard', __gsDepth: 0, __gsScrollY: 0 }, '');
    setFatalError(null);
  };

  const handleLeaveFamily = () => {
    clearFamilyId();
    clearCachedFamily();
    setFamilyId('');
    setFamily(null);
    setLogs([]);
    setStash([]);
    setTab('dashboard');
    tabScrollRef.current = { dashboard: 0, stash: 0, history: 0, settings: 0 };
    window.history.replaceState({ __gsTab: 'dashboard', __gsDepth: 0, __gsScrollY: 0 }, '');
    setFatalError(null);
    saveActiveDirectTimer(null);
    setActiveTimer(null);
  };

  const handleOpenQuickLog = (type: LogType) => {
    setEditingLog(null);
    setSheetInitialType(type);
    setSheetOpen(true);
  };

  const handleEditLog = (log: CareLog) => {
    setEditingLog(log);
    setSheetInitialType(log.type);
    setSheetOpen(true);
  };

  const handleStartTimer = (side: FeedSide) => {
    const t: ActiveDirectTimer = { startedAtMs: nowMs, side };
    saveActiveDirectTimer(t);
    setActiveTimer(t);
  };

  const handleStopTimer = (): number => {
    if (!activeTimer) return 15;
    const mins = Math.max(1, Math.round((nowMs - activeTimer.startedAtMs) / 60000));
    saveActiveDirectTimer(null);
    setActiveTimer(null);
    return mins;
  };

  const handleCancelTimer = () => {
    saveActiveDirectTimer(null);
    setActiveTimer(null);
  };

  const handleSaveCreate = async (payload: {
    type: LogType;
    happenedAt: number;
    amountMl: number;
    leftMl: number;
    rightMl: number;
    durationMin: number;
    side: FeedSide;
    milkSource: CareLog['milkSource'];
    caregiver: string;
    note: string;
    consumeStashBagId?: string;
    consumeBagSnapshot?: StashBag | null;
    keepBagRemaining?: boolean;
    updateStashVolumeMl?: number;
    saveToStashStorage?: StashStorage | null;
  }) => {
    if (!familyId) return;
    const result = await createCareLogAtomic(familyId, payload);
    const offlineSuffix = result.usedOfflineFallback
      ? ' · Đang ngoại tuyến, sẽ đồng bộ sau'
      : '';
    if (payload.type === 'pump') {
      const stashMsg = result.createdBagId
        ? payload.saveToStashStorage === 'frozen'
          ? ' · Đã cất ngăn đông'
          : ' · Đã cất ngăn mát'
        : '';
      const amtText = payload.amountMl === 0 ? 'cữ hút (chưa ghi ml)' : `hút ${payload.amountMl} ml`;
      showToast(`Đã lưu ${amtText}${stashMsg}`, { tone: 'success' });
    } else if (payload.type === 'feed_direct') {
      showToast(`Đã lưu ti mẹ trực tiếp ${payload.durationMin} phút`, { tone: 'success' });
    } else {
      const bagMsg = result.consumedBagId
        ? result.bagClosed
          ? ' · Đã đóng túi kho'
          : result.remainingMl > 0
          ? ` · Túi còn ${result.remainingMl} ml`
          : ` · Túi giữ ${result.bagUsedMl} + ? ml`
        : '';
      showToast(`Đã lưu bé bú ${payload.amountMl} ml${bagMsg}${offlineSuffix}`, {
        tone: result.usedOfflineFallback ? 'warning' : 'success',
      });
    }
  };

  const handleSaveEdit = async (
    logId: string,
    payload: {
      happenedAt: number;
      amountMl: number;
      leftMl: number;
      rightMl: number;
      durationMin: number;
      side: FeedSide;
      milkSource: CareLog['milkSource'];
      caregiver: string;
      note: string;
    }
  ) => {
    if (!familyId) return;
    await updateCareLog(familyId, logId, payload, editingLog, stash);
    showToast('Đã cập nhật bản ghi', { tone: 'success' });
  };

  const handleDeleteLog = async (log: CareLog) => {
    if (!familyId) return;
    const { restoredBag, removedBag, previousBagSnapshots } = await deleteCareLogAtomic(
      familyId,
      log,
      stash
    );
    const extra = restoredBag
      ? previousBagSnapshots.length >= 2
        ? ` · Đã hoàn trả ${previousBagSnapshots.length} túi`
        : ' · Đã hoàn trả vào kho'
      : removedBag
      ? ' · Đã gỡ túi chưa dùng'
      : '';
    showToast(`Đã xóa cữ${extra}`, {
      tone: 'neutral',
      undoLabel: 'Hoàn tác',
      onUndo: () => {
        void restoreCareLogAtomic(
          familyId,
          log,
          restoredBag || removedBag ? previousBagSnapshots : null
        );
      },
    });
  };

  const handleAddStashBag = async (input: {
    volumeMl: number;
    storage: StashStorage;
    pumpedAt: number;
    note: string;
  }) => {
    if (!familyId) return;
    await addStashBag(familyId, input);
    const label = input.volumeMl === 0 ? 'túi chưa ghi ml' : `túi ${input.volumeMl} ml`;
    showToast(
      `Đã thêm ${label} vào ${input.storage === 'frozen' ? 'ngăn đông' : 'ngăn mát'}`,
      { tone: 'success' }
    );
  };

  const handleUpdateBagVolume = async (
    bag: StashBag,
    volumeMl: number,
    mode: 'total' | 'remaining' = 'total'
  ) => {
    if (!familyId) return;
    await updateStashBagVolume(familyId, bag.id, volumeMl, { mode, bag });
    showToast(
      volumeMl === 0
        ? 'Đã đặt lại túi thành chưa ghi ml'
        : mode === 'remaining'
        ? `Đã cập nhật còn lại ${volumeMl} ml`
        : `Đã cập nhật tổng ${volumeMl} ml cho túi sữa`,
      { tone: 'success' }
    );
  };

  const handleRestoreBag = async (bag: StashBag) => {
    if (!familyId) return;
    const outcome = await restoreStashBag(familyId, bag);
    if (outcome === 'full') {
      showToast('Đã khôi phục nguyên túi về kho', { tone: 'success' });
    } else if (outcome === 'open_remaining') {
      showToast('Đã mở lại túi với phần sữa còn dư', { tone: 'success' });
    } else {
      showToast('Đã mở lại dạng đang dở (+ ?) — không xóa cữ bú cũ', { tone: 'success' });
    }
  };

  const handleThawBag = async (bag: StashBag) => {
    if (!familyId) return;
    await thawStashBag(familyId, bag.id, nowMs);
    const label = bag.volumeMl === 0 ? 'túi (chưa ghi ml)' : `túi ${bag.volumeMl} ml`;
    showToast(`Đã chuyển ${label} sang ngăn mát (dùng trong 24g)`, {
      tone: 'success',
    });
  };

  const handleDrawFromBag = async (
    bag: StashBag,
    input: {
      amountMl: number;
      keepBagRemaining: boolean;
      happenedAt: number;
      mergeIntoLog?: CareLog | null;
    }
  ) => {
    if (!familyId) return;
    if (input.mergeIntoLog) {
      const merged = await drawFromBagAndMergeAtomic(
        familyId,
        bag,
        input.mergeIntoLog,
        input
      );
      const offlineSuffix = merged.usedOfflineFallback
        ? ' · Đang ngoại tuyến, sẽ đồng bộ sau'
        : '';
      const bagMsg = merged.bagClosed
        ? ' · Đã đóng túi kho'
        : merged.remainingMl > 0
        ? ` · Túi còn ${merged.remainingMl} ml`
        : ` · Túi giữ ${merged.bagUsedMl} + ? ml`;
      showToast(`Đã gộp thành 1 cữ ${merged.totalMl} ml${bagMsg}${offlineSuffix}`, {
        tone: merged.usedOfflineFallback ? 'warning' : 'success',
      });
      return;
    }

    const result = await createCareLogAtomic(familyId, {
      type: 'feed_bottle',
      happenedAt: input.happenedAt,
      amountMl: input.amountMl,
      leftMl: 0,
      rightMl: 0,
      durationMin: 0,
      side: 'both',
      milkSource: bag.storage === 'frozen' ? 'frozen' : 'chilled',
      caregiver: getSavedCaregiver(),
      note: bag.note ? `Túi kho: ${bag.note.slice(0, 140)}` : 'Lấy từ kho sữa',
      consumeStashBagId: bag.id,
      consumeBagSnapshot: bag,
      keepBagRemaining: input.keepBagRemaining,
    });
    const offlineSuffix = result.usedOfflineFallback
      ? ' · Đang ngoại tuyến, sẽ đồng bộ sau'
      : '';
    const bagMsg = result.bagClosed
      ? ' · Đã đóng túi kho'
      : result.remainingMl > 0
      ? ` · Túi còn ${result.remainingMl} ml`
      : ` · Túi giữ ${result.bagUsedMl} + ? ml`;
    showToast(`Đã ghi bé bú ${input.amountMl} ml${bagMsg}${offlineSuffix}`, {
      tone: result.usedOfflineFallback ? 'warning' : 'success',
    });
  };

  const handleMergeLogs = async (earlier: CareLog, later: CareLog) => {
    if (!familyId) return;
    try {
      const { mergedLog, removedLog, previousEarlier } = await mergeCareLogsAtomic(
        familyId,
        earlier,
        later
      );
      showToast(`Đã gộp thành 1 cữ ${mergedLog.amountMl} ml`, {
        tone: 'success',
        undoLabel: 'Hoàn tác',
        onUndo: () => {
          void undoMergeCareLogsAtomic(familyId, previousEarlier, removedLog);
        },
      });
    } catch (err) {
      showToast(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Không thể gộp hai cữ này. Vui lòng thử lại.',
        { tone: 'danger' }
      );
    }
  };

  const handleUseBag = async (bag: StashBag, alsoLogFeed: boolean, volumeMl?: number) => {
    if (!familyId) return;
    const finalMl = typeof volumeMl === 'number' ? volumeMl : bag.volumeMl;
    await markStashBagUsed(familyId, bag, {
      alsoLogFeed,
      happenedAt: nowMs,
      caregiver: getSavedCaregiver(),
      volumeMl: finalMl,
    });
    const label = finalMl === 0 ? 'túi' : `túi ${finalMl} ml`;
    showToast(
      alsoLogFeed
        ? `Đã trừ ${label} & ghi cữ bé bú`
        : `Đã đánh dấu dùng hết ${label}`,
      { tone: 'success' }
    );
  };

  const handleDeleteBag = async (bag: StashBag) => {
    if (!familyId) return;
    await deleteStashBag(familyId, bag.id);
    const label = bag.volumeMl === 0 ? 'túi chưa ghi ml' : `túi ${bag.volumeMl} ml`;
    showToast(`Đã xóa ${label}`, { tone: 'neutral' });
  };

  const handleUpdateProfile = async (patch: {
    babyName?: string;
    birthDate?: string;
    nightStartHour?: number;
    nightEndHour?: number;
    caregivers?: string[];
  }) => {
    if (!familyId) return;
    await updateFamilyProfile(familyId, patch);
    showToast('Đã lưu thông tin', { tone: 'success' });
  };

  const handleSaveMonthlyOverride = async (monthKey: string, override: MonthlyOverride) => {
    if (!familyId) return;
    await saveMonthlyOverride(familyId, monthKey, override);
    showToast('Đã lưu mức chỉnh tay cho tháng này', { tone: 'success' });
  };

  const handleClearMonthlyOverride = async (monthKey: string) => {
    if (!familyId) return;
    await clearMonthlyOverride(familyId, monthKey);
    showToast('Đã khôi phục về gợi ý tự động theo tháng tuổi', { tone: 'success' });
  };

  const handleManualCheckUpdate = async () => {
    const found = await autoUpdate.checkForNewVersion();
    if (!found) {
      showToast('Bạn đang dùng phiên bản mới nhất.', { tone: 'success' });
    } else {
      showToast('Đã tìm thấy bản mới, đang cập nhật an toàn...', { tone: 'neutral' });
    }
    return found;
  };

  // No family joined yet
  if (!familyId || fatalError?.includes('Không tìm thấy dữ liệu')) {
    return (
      <FamilyGate
        nowMs={nowMs}
        isOnline={isOnline}
        themeMode={themeMode}
        isDark={isDark}
        onCycleTheme={() => {
          const next = cycleMode();
          showToast(
            next === 'auto'
              ? 'Giao diện: Tự động theo giờ'
              : next === 'dark'
              ? 'Giao diện: Đêm ấm dịu mắt'
              : 'Giao diện: Ngày dịu'
          );
        }}
        onEnterFamily={handleEnterFamily}
      />
    );
  }

  if (loadingFamily || !family) {
    return (
      <div className="h-dvh overflow-hidden flex flex-col items-center justify-center bg-[var(--background)] text-[var(--muted)] gap-3 p-6">
        <Droplets className="w-7 h-7 text-[var(--primary)] animate-pulse" />
        <p className="text-sm">Đang đồng bộ dữ liệu gia đình...</p>
      </div>
    );
  }

  const navItems: { id: AppTab; label: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'Tổng quan', icon: Home },
    { id: 'stash', label: 'Kho sữa', icon: Snowflake },
    { id: 'history', label: 'Lịch sử', icon: Clock },
    { id: 'settings', label: 'Cài đặt', icon: Settings },
  ];

  return (
    <div className="h-dvh overflow-hidden bg-[var(--background)] text-[var(--foreground)] flex flex-col">
      {/* Compact Pinned Header (48px) */}
      <header className="shrink-0 z-30 bg-[var(--background)]/92 backdrop-blur-md border-b border-[var(--border)] pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigateToTab('dashboard')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Droplets className="w-5 h-5 text-[var(--primary)] shrink-0" />
            <span className="font-display text-base font-bold tracking-tight">Giọt Sữa</span>
          </button>

          {/* Desktop 1-line navigation */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
                className={`py-1.5 border-b-2 transition whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'border-[var(--primary)] text-[var(--foreground)] font-semibold'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isOnline && (
              <span
                className="flex items-center gap-1 text-xs font-medium text-[var(--warning)] pr-1 whitespace-nowrap"
                title="Đang ngoại tuyến — Dữ liệu lưu tạm trên máy"
              >
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Ngoại tuyến</span>
              </span>
            )}
            {isOnline && syncPending && (
              <span className="flex items-center gap-1 text-xs text-[var(--muted)] pr-1 whitespace-nowrap">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                const next = cycleMode();
                showToast(
                  next === 'auto'
                    ? 'Giao diện: Tự động theo giờ'
                    : next === 'dark'
                    ? 'Giao diện: Đêm ấm dịu mắt'
                    : 'Giao diện: Ngày dịu'
                );
              }}
              aria-label="Chuyển chế độ sáng đêm"
              className="min-h-[40px] px-2.5 rounded-xl text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-subtle)] flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Moon className="w-4 h-4 text-[var(--primary)] shrink-0" />
              ) : (
                <Sun className="w-4 h-4 text-[var(--primary)] shrink-0" />
              )}
              <span className="hidden sm:inline">
                {themeMode === 'auto' ? 'Tự động' : isDark ? 'Đêm ấm' : 'Sáng'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Independent Scrollable Main Content */}
      <main ref={mainRef} className="flex-1 min-h-0 w-full overflow-y-auto overscroll-y-contain">
        <div className="w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 pb-6 lg:pb-12">
        {syncError && (
          <div className="mb-3 rounded-2xl border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-4 py-2.5 flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--warning)] leading-snug">{syncError}</p>
            <button
              type="button"
              onClick={() => {
                setSyncError(null);
                setSyncRetryKey((k) => k + 1);
              }}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)] whitespace-nowrap shrink-0"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Desktop quick-log toolbar */}
        <div className="hidden lg:flex items-center justify-end gap-3 mb-5">
          <button
            type="button"
            onClick={() => handleOpenQuickLog('feed_bottle')}
            className="min-h-[44px] px-5 rounded-2xl bg-[var(--primary)] text-[#FFF9F2] text-sm font-semibold flex items-center gap-2 hover:bg-[var(--primary-hover)] active:scale-[0.99] transition whitespace-nowrap"
          >
            <Baby className="w-4 h-4" />
            <span>Ghi Bé Bú</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenQuickLog('pump')}
            className="min-h-[44px] px-5 rounded-2xl bg-[var(--accent)] text-[#FFF9F2] text-sm font-semibold flex items-center gap-2 hover:bg-[var(--accent-hover)] active:scale-[0.99] transition whitespace-nowrap"
          >
            <Droplets className="w-4 h-4" />
            <span>Ghi Hút Sữa</span>
          </button>
        </div>

        {tab === 'dashboard' && (
          <DashboardView
            family={family}
            logs={logs}
            stash={stash}
            nowMs={nowMs}
            activeTimer={activeTimer}
            onOpenQuickLog={handleOpenQuickLog}
            onEditLog={handleEditLog}
            onOpenStash={() => navigateToTab('stash')}
            onOpenHistory={() => navigateToTab('history')}
            onOpenSettings={() => navigateToTab('settings')}
          />
        )}

        {tab === 'stash' && (
          <StashView
            stash={stash}
            logs={logs}
            nowMs={nowMs}
            caregiver={getSavedCaregiver()}
            filter={stashFilter}
            onChangeFilter={setStashFilter}
            onAddBag={handleAddStashBag}
            onUpdateBagVolume={handleUpdateBagVolume}
            onThawBag={handleThawBag}
            onDrawFromBag={handleDrawFromBag}
            onUseBag={handleUseBag}
            onRestoreBag={handleRestoreBag}
            onDeleteBag={handleDeleteBag}
          />
        )}

        {tab === 'history' && (
          <HistoryView
            family={family}
            logs={logs}
            stash={stash}
            nowMs={nowMs}
            isDark={isDark}
            filterType={historyFilterType}
            onChangeFilterType={setHistoryFilterType}
            selectedDay={historySelectedDay}
            onChangeSelectedDay={setHistorySelectedDay}
            onEditLog={handleEditLog}
            onMergeLogs={handleMergeLogs}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            family={family}
            nowMs={nowMs}
            themeMode={themeMode}
            onChangeTheme={setThemeMode}
            buildId={autoUpdate.buildId}
            checkingUpdate={autoUpdate.checking}
            updatePending={autoUpdate.updatePending}
            lastCheckedAt={autoUpdate.lastCheckedAt}
            onCheckUpdate={handleManualCheckUpdate}
            onApplyUpdateNow={autoUpdate.applyUpdateNow}
            onUpdateProfile={handleUpdateProfile}
            onSaveMonthlyOverride={handleSaveMonthlyOverride}
            onClearMonthlyOverride={handleClearMonthlyOverride}
            onLeaveFamily={handleLeaveFamily}
          />
        )}
        </div>
      </main>

      {/* Docked Mobile Bottom Tab Bar (56px) */}
      <nav
        aria-label="Điều hướng chính"
        className="lg:hidden shrink-0 z-40 bg-[var(--background)]/94 backdrop-blur-md border-t border-[var(--border)] pb-safe"
      >
        <div className="grid grid-cols-4 h-[56px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition ${
                  active ? 'text-[var(--primary)] font-semibold' : 'text-[var(--muted)]'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10.5px] leading-none whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Bottom Sheet Quick Logger */}
      <QuickLogSheet
        open={sheetOpen}
        initialType={sheetInitialType}
        editingLog={editingLog}
        family={family}
        logs={logs}
        nowMs={nowMs}
        activeTimer={activeTimer}
        onStartTimer={handleStartTimer}
        onStopTimer={handleStopTimer}
        onCancelTimer={handleCancelTimer}
        onClose={handleCloseSheet}
        onOpenStash={() => {
          handleCloseSheet();
          navigateToTab('stash');
        }}
        onSaveCreate={handleSaveCreate}
        onSaveEdit={handleSaveEdit}
        onDeleteLog={handleDeleteLog}
      />

      {/* Calm Toast */}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GiotSuaApp />
    </ErrorBoundary>
  );
}
