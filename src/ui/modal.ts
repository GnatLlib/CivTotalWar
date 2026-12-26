import { audio } from '../audio';
import { clearTips, h } from './dom';
import { icon } from './icons';

export interface ModalAction {
  label: string;
  primary?: boolean;
  danger?: boolean;
  run?: () => void;
}
/** The open dialogs, the one on top last. Only that one hears the keyboard. */
const stack: HTMLElement[] = [];
export const modalOpen = (): boolean => stack.length > 0;

/** Modal dialog. Returns a close function. Set `closable` to allow Escape and the corner button. */
export function modal(o: {
  title: string;
  body: (Node | string)[];
  actions?: ModalAction[];
  closable?: boolean;
  cls?: string;
  onClose?: () => void;
}): () => void {
  clearTips();
  let open = true;
  const prev = document.activeElement as HTMLElement | null;
  const close = (): void => {
    if (!open) return;
    open = false;
    stack.splice(stack.indexOf(wrap), 1);
    window.removeEventListener('keydown', key, true);
    clearTips();
    wrap.remove();
    prev?.focus?.();
    o.onClose?.();
  };
  const box = h(
    'div.modal.panel',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title, class: o.cls ?? '' },
    h(
      'header',
      {},
      h('h2', {}, o.title),
      o.closable ? h('button.sq', { onclick: close, 'aria-label': 'Close', html: icon('close') }) : null,
    ),
    h('div.body', {}, ...o.body),
    o.actions?.length
      ? h(
          'footer',
          {},
          ...o.actions.map((a) =>
            h(
              `button.${a.primary ? 'primary' : a.danger ? 'danger' : 'plain'}`,
              {
                onclick: () => {
                  audio.play('click');
                  close();
                  a.run?.();
                },
              },
              a.label,
            ),
          ),
        )
      : null,
  );
  const wrap = h(
    'div.modal-wrap',
    {
      onpointerdown: (e: Event) => {
        if (e.target === wrap && o.closable) close();
      },
    },
    box,
  );
  const key = (e: KeyboardEvent): void => {
    if (wrap !== stack.at(-1)) return;
    if (e.key === 'Escape' && o.closable) {
      e.preventDefault();
      close();
    }
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll<HTMLElement>('button:not(:disabled),input,select')];
      if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
    e.stopPropagation();
  };
  window.addEventListener('keydown', key, true);
  document.getElementById('ui')!.append(wrap);
  stack.push(wrap);
  (box.querySelector<HTMLElement>('footer .primary') ?? box.querySelector<HTMLElement>('button'))?.focus();
  return close;
}
export const ask = (title: string, text: string, yes: string, no: string, danger = false): Promise<boolean> =>
  new Promise((res) =>
    modal({
      title,
      body: [h('p', {}, text)],
      actions: [
        { label: no, run: () => res(false) },
        { label: yes, primary: !danger, danger, run: () => res(true) },
      ],
    }),
  );
