/** The volume sliders, shared by the main menu and the in-game menu. */

import { audio } from '../audio';
import { h } from '../ui/dom';

function slider(label: string, value: number, set: (v: number) => void, after?: () => void): HTMLElement {
  return h(
    'label.volume',
    {},
    h('span', {}, label),
    h('input', {
      type: 'range',
      min: '0',
      max: '1',
      step: '0.05',
      value: String(value),
      oninput: (e: Event) => set(Number((e.target as HTMLInputElement).value)),
      onchange: after,
    }),
  );
}
export const volumeControls = (): HTMLElement =>
  h(
    'div.volumes',
    {},
    slider(
      'Effects',
      audio.volume,
      (v) => audio.setVolume(v),
      // Let go of the slider to hear how loud that is.
      () => audio.play('coin'),
    ),
    slider('Music', audio.music, (v) => audio.setMusic(v)),
  );
