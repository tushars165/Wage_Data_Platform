import { useEffect, type RefObject } from 'react';

/**
 * Copies each column header's text onto its cells as `data-label` so CSS can render tables as stacked cards on small screens.
 * Only adds attributes; React keeps ownership of the table's structure.
 */
export function useResponsiveTables(containerRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let frame = 0;
    const label = () => {
      container.querySelectorAll('table').forEach((table) => {
        const headers = Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent ?? '').trim());
        if (!headers.length) return;
        table.querySelectorAll('tbody tr').forEach((row) => {
          Array.from(row.children).forEach((cell, index) => {
            const text = headers[index] ?? '';
            if (cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text);
          });
        });
      });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(label); };
    label();
    const observer = new MutationObserver(schedule);
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [containerRef]);
}
