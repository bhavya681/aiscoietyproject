"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type SidebarScrollOptions = {
  storageKey: string;
  open?: boolean;
};

/**
 * Keeps the independently scrollable navigation useful after client
 * navigation, layout remounts and mobile drawer reopenings.
 */
export function useSidebarScroll({ storageKey, open = true }: SidebarScrollOptions) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const node = navRef.current;
    if (!node) return;

    try {
      const stored = Number(window.sessionStorage.getItem(storageKey));
      if (Number.isFinite(stored) && stored >= 0) node.scrollTop = stored;
    } catch {
      // Storage can be unavailable in private browsing; scrolling still works.
    }
  }, [storageKey]);

  useEffect(() => {
    const node = navRef.current;
    if (!node) return;

    let frame = 0;
    const savePosition = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        try {
          window.sessionStorage.setItem(storageKey, String(node.scrollTop));
        } catch {
          // Ignore storage failures and keep the current in-memory position.
        }
      });
    };

    node.addEventListener("scroll", savePosition, { passive: true });
    return () => {
      node.removeEventListener("scroll", savePosition);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    const node = navRef.current;
    if (!node) return;

    const frame = window.requestAnimationFrame(() => {
      const active = node.querySelector<HTMLElement>('[data-sidebar-active="true"]');
      if (!active) return;

      const containerRect = node.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const topInset = 8;
      const bottomInset = 8;
      let delta = 0;

      if (activeRect.top < containerRect.top + topInset) {
        delta = activeRect.top - (containerRect.top + topInset);
      } else if (activeRect.bottom > containerRect.bottom - bottomInset) {
        delta = activeRect.bottom - (containerRect.bottom - bottomInset);
      }

      if (delta !== 0) {
        const nextTop = Math.max(
          0,
          Math.min(node.scrollHeight - node.clientHeight, node.scrollTop + delta),
        );
        node.scrollTo({ top: nextTop, behavior: "smooth" });
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname, search, open]);

  return navRef;
}

