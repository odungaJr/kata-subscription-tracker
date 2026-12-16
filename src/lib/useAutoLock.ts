import { useEffect } from 'react';
import { lockNow } from './store';

export const AWAY_MS = 60_000; // locked a minute after the app goes to the background
export const IDLE_MS = 5 * 60_000; // or after five minutes on screen with no touch or key

// Background tabs have their timers slowed, so the time away is also checked on coming back.
export function useAutoLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    let hiddenAt = document.hidden ? Date.now() : 0;
    const touched = () => { last = Date.now(); };
    const check = () => {
      const now = Date.now();
      if (document.hidden ? hiddenAt && now - hiddenAt >= AWAY_MS : now - last >= IDLE_MS) lockNow();
    };
    const visibility = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) lockNow();
      hiddenAt = 0; touched();
    };
    const timer = setInterval(check, 10_000);
    for (const e of ['pointerdown', 'keydown', 'scroll'] as const) window.addEventListener(e, touched, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(timer);
      for (const e of ['pointerdown', 'keydown', 'scroll'] as const) window.removeEventListener(e, touched);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [on]);
}
