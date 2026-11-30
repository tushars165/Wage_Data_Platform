import { useCallback, useEffect, useRef } from 'react';
import { trackUsage } from '../services/usage-events';

/** Time without keyboard, mouse or touch input after which the person is counted as away. */
const IDLE_MS = 2 * 60_000;
const TICK_MS = 15_000;

/**
 * Measures active editing time on a report (for the "average time to complete a report" KPI): time while the tab is
 * visible and the person used keyboard, mouse or touch within the last two minutes. Sent as `report_time_spent`
 * when the page is hidden or left, and when `flush()` is called (on submit). Only minutes are sent, nothing typed.
 * `reportId` is undefined until the report has been saved: time keeps adding up and is sent once it has an ID.
 */
export function useEditingTime(reportId: string | undefined): { flush: () => void } {
  const activeMs = useRef(0);
  const lastInput = useRef(Date.now());
  const idRef = useRef(reportId);
  idRef.current = reportId;

  const flush = useCallback(() => {
    const minutes = Math.round(activeMs.current / 6_000) / 10;
    if (!idRef.current || minutes < 0.5) return;
    activeMs.current = 0;
    trackUsage('report_time_spent', { reportId: idRef.current, minutes: Math.min(minutes, 1440) });
  }, []);

  useEffect(() => {
    const onInput = () => { lastInput.current = Date.now(); };
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastInput.current < IDLE_MS) activeMs.current += TICK_MS;
    }, TICK_MS);
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    const inputs = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const;
    inputs.forEach((name) => window.addEventListener(name, onInput, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(tick);
      inputs.forEach((name) => window.removeEventListener(name, onInput));
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, [flush]);

  return { flush };
}
