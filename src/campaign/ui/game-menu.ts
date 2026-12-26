/** The in-game menu. */

import { audio } from '../../audio';
import { volumeControls } from '../../audio/controls';
import { load, save } from '../../save';
import { h } from '../../ui/dom';
import { modal } from '../../ui/modal';
import type { CampaignUi } from './context';

export function gameMenu(ui: CampaignUi): void {
  let close = (): void => {};
  const b = (t: string, f: () => void): HTMLElement =>
    h(
      'button.plain',
      {
        onclick: () => {
          audio.play('click');
          f();
        },
      },
      t,
    );
  const old = load('manual');
  close = modal({
    title: 'Menu',
    cls: 'gamemenu',
    closable: true,
    body: [
      h(
        'div.stack',
        {},
        b('Save game', () => {
          ui.toast(
            save('manual', ui.s)
              ? `Saved at turn ${ui.s.turn}.`
              : 'Could not save: browser storage is full or blocked.',
          );
          close();
        }),
        old
          ? b(`Load saved game (turn ${old.turn})`, () => {
              close();
              ui.host.restart(old);
            })
          : null,
        b('Show or hide hex grid', () => ui.view.toggleGrid()),
        b('How to play', () => ui.host.help()),
        b(ui.adviceOff ? 'Show tips' : 'Hide tips', () => {
          ui.adviceOff = !ui.adviceOff;
          localStorage.setItem('hexarch.advice', ui.adviceOff ? 'off' : 'on');
          close();
          ui.refresh();
        }),
        volumeControls(),
        b('Quit to main menu', () => {
          save('auto', ui.s);
          close();
          ui.host.quit();
        }),
      ),
    ],
  });
}
