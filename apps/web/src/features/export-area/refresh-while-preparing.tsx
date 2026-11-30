'use client';
// While an export is being prepared, the page draws itself again every few seconds, so
// "ready" shows with no reload (T-557: the page is the notice). It stops after ten minutes;
// a person can still reload. With scripts off the page says the same and a reload shows it.
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const everyMs = 3000;
const stopAfterMs = 10 * 60_000;

export function RefreshWhilePreparing() {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - started > stopAfterMs) window.clearInterval(timer);
      else router.refresh();
    }, everyMs);
    return () => window.clearInterval(timer);
  }, [router]);
  return null;
}
