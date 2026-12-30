import { useEffect, useRef } from 'react';

/**
 * Đồng bộ trạng thái đóng/mở của Bottom Sheet / Modal với nút hoặc cử chỉ vuốt Back
 * trên điện thoại (Android & iOS PWA) mà không làm thoát app hay mất vị trí cuộn.
 * An toàn với React StrictMode (chỉ gọi history.back() khi trạng thái chuyển từ mở -> đóng).
 */
export function useOverlayBackClose(
  isOpen: boolean,
  onClose: () => void,
  overlayId: string
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const pushedRef = useRef(false);
  const closedByPopRef = useRef(false);
  const wasOpenRef = useRef(false);

  // Push / pop history entry when open state transitions
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      closedByPopRef.current = false;
      const currentState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      if (currentState.__gsOverlay !== overlayId) {
        window.history.pushState(
          { ...currentState, __gsOverlay: overlayId },
          ''
        );
      }
      pushedRef.current = true;
    } else if (!isOpen && wasOpenRef.current) {
      if (
        pushedRef.current &&
        !closedByPopRef.current &&
        window.history.state?.__gsOverlay === overlayId
      ) {
        pushedRef.current = false;
        window.history.back();
      } else {
        pushedRef.current = false;
        closedByPopRef.current = false;
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, overlayId]);

  // Listen for edge-swipe / hardware Back button while open
  useEffect(() => {
    if (!isOpen) return;

    const handlePopState = () => {
      if (pushedRef.current && window.history.state?.__gsOverlay !== overlayId) {
        closedByPopRef.current = true;
        pushedRef.current = false;
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, overlayId]);
}
