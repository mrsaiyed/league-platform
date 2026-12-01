'use client';
// While the schedule is being generated, the page draws itself again every few seconds, so the
// generated draft shows with no reload. It stops after ten minutes: a request whose job was
// lost stays waiting, and the page still offers "Generate again". With scripts off the page
// says the same and "Check again" (a plain link) shows it.
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const everyMs = 3000;
const stopAfterMs = 10 * 60_000;

export function RefreshWhileGenerating() {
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
