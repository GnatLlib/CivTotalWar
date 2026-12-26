type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown>;

/** Tiny element builder: h('button.primary', { onclick }, 'Go'). */
export function h<K extends keyof HTMLElementTagNameMap>(
  sel: K | `${K}.${string}`,
  attrs: Attrs = {},
  ...kids: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const [tag, ...cls] = sel.split('.');
  const e = document.createElement(tag) as HTMLElementTagNameMap[K];
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'html') e.innerHTML = v as string;
    else if (k === 'class') e.className += ` ${v as string}`;
    else if (k === 'style') e.style.cssText = v as string;
    else if (k in e && k !== 'list') (e as unknown as Attrs)[k] = v;
    else e.setAttribute(k, String(v));
  }
  for (const c of kids.flat())
    if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** Text colour that stays readable on a faction colour. */
export const onColor = (n: number): string => {
  const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? '#14202a' : '#f4efe2';
};

let tip: HTMLElement | null = null;
/** Attach a hover tooltip. The body function runs each time it opens. */
export function tooltip<T extends HTMLElement>(el: T, body: () => Child | Child[]): T {
  const show = (): void => {
    hide();
    tip = h('div.tooltip', { role: 'tooltip' }, body());
    document.getElementById('ui')!.append(tip);
    const r = el.getBoundingClientRect(),
      t = tip.getBoundingClientRect();
    const x = Math.min(window.innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
    const y = r.top - t.height - 8 > 8 ? r.top - t.height - 8 : r.bottom + 8;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  const hide = (): void => {
    tip?.remove();
    tip = null;
  };
  el.addEventListener('pointerenter', show);
  el.addEventListener('pointerleave', hide);
  el.addEventListener('pointerdown', hide);
  return el;
}
export const clearTips = (): void => {
  tip?.remove();
  tip = null;
};
