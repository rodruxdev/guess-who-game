import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** False where the browser can't tell, as in tests. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = globalThis.matchMedia?.(query);
      media?.addEventListener("change", listener);
      return () => media?.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => globalThis.matchMedia?.(query).matches ?? false);
}

/** The same limits as the "small" variant in index.css. */
export const useSmallScreen = (): boolean =>
  useMedia("((width < 820px) or ((height <= 500px) and (width <= 1000px)))");

export const useReducedMotion = (): boolean => useMedia("(prefers-reduced-motion: reduce)");

const onResize = (listener: () => void) => {
  addEventListener("resize", listener);
  return () => removeEventListener("resize", listener);
};

export function useWindowSize(): { width: number; height: number } {
  const width = useSyncExternalStore(onResize, () => innerWidth);
  const height = useSyncExternalStore(onResize, () => innerHeight);
  return { width, height };
}

const isOverlayEntry = (): boolean =>
  (history.state as { overlay?: boolean } | null)?.overlay === true;

/** While something covers the screen, the browser's Back closes it instead of leaving. */
export function useBackToClose(isOpen: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!isOpen) return;
    if (!isOverlayEntry()) history.pushState({ overlay: true }, "");
    const onBack = () => {
      if (!isOverlayEntry()) close.current();
    };
    addEventListener("popstate", onBack);
    return () => {
      removeEventListener("popstate", onBack);
      if (isOverlayEntry()) history.back();
    };
  }, [isOpen]);
}

export function useEscape(isActive: boolean, onEscape: () => void): void {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });
  useEffect(() => {
    if (!isActive) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") escape.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [isActive]);
}

/** Keeps a full-screen element inside what the on-screen keyboard leaves free. */
export function useVisibleArea(element: RefObject<HTMLElement | null>, isActive: boolean): void {
  useEffect(() => {
    const viewport = globalThis.visualViewport;
    const target = element.current;
    if (!isActive || !viewport || !target) return;
    const fit = () => {
      // Zoomed in, the visible part is much smaller than the screen on purpose.
      if (viewport.scale > 1.02) return;
      target.style.setProperty("height", `${viewport.height}px`);
      target.style.setProperty("top", `${viewport.offsetTop}px`);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      target.style.removeProperty("height");
      target.style.removeProperty("top");
    };
  }, [element, isActive]);
}

/** The same value for some time after it arrives, or until it is forgotten. Then null, until another one arrives. */
export function useForSomeTime<T>(value: T, ms: number): readonly [value: T | null, forget: () => void] {
  const [old, setOld] = useState<T | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setOld(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return [value === old ? null : value, () => setOld(value)];
}
