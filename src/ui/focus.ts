/**
 * Tab and Shift+Tab inside a dialog. The dialog's own handling stops at every button; this one skips those that
 * are out of sight and those a group reaches with the arrow keys (`tabIndex` −1).
 */
export function moveTab(box: Element, e: KeyboardEvent): void {
  const all = [...box.querySelectorAll<HTMLElement>('button:not(:disabled),input,select')].filter(
    (x) => x.tabIndex >= 0 && x.getClientRects().length > 0,
  );
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!all.length) return;
  const i = all.indexOf(document.activeElement as HTMLElement);
  all[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + all.length) % all.length].focus();
}
