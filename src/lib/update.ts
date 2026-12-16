import { useSyncExternalStore } from 'react';

// A new version of Kata waits until the user taps Update, so a half-filled form is never lost to
// a reload. main.tsx registers the service worker and offers the update here; UpdateBanner shows it.
let apply: (() => Promise<void>) | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function offerUpdate(fn: () => Promise<void>) { apply = fn; notify(); }
export function dismissUpdate() { apply = null; notify(); }
export const useUpdate = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => apply);
