/** The diplomacy dialog and the table of scores. */

import { audio } from '../../audio';
import { h, hex } from '../../ui/dom';
import { ask, modal } from '../../ui/modal';
import { peaceScore, tradeScore } from '../ai';
import { citiesOf, civOf, declareWar, makePeace, militaryPower, rel, score, tileFaction } from '../rules';
import type { CampaignUi } from './context';

/** You have met a nation once you have seen its land or troops. */
export function met(ui: CampaignUi, f: number): boolean {
  const s = ui.s,
    met = (s.met ??= []);
  if (
    !met.includes(f) &&
    (s.tiles.some((_, i) => s.explored[i] && tileFaction(s, i) === f) ||
      s.armies.some((a) => a.owner === f && ui.view.visible[a.tile]))
  )
    met.push(f);
  return met.includes(f);
}

export function scores(ui: CampaignUi): HTMLElement {
  const s = ui.s,
    l = s.factions
      .filter((f) => f.id !== s.raiders)
      .map((f) => ({ f, v: score(s, f.id) }))
      .sort((a, b) => b.v - a.v);
  const known = (f: number): boolean => ui.over || f === 0 || !s.factions[f].alive || met(ui, f);
  return h(
    'table.scores',
    {},
    h(
      'thead',
      {},
      h('tr', {}, h('th', {}, 'Nation'), h('th', {}, 'Cities'), h('th', {}, 'Techs'), h('th', {}, 'Score')),
    ),
    h(
      'tbody',
      {},
      ...l.map(({ f, v }) =>
        h(
          'tr',
          { class: f.alive ? '' : 'dead' },
          h(
            'td',
            {},
            h('i.dot', { style: `--c:${known(f.id) ? hex(civOf(s, f.id).color) : 'var(--line)'}` }),
            known(f.id) ? civOf(s, f.id).name : 'Unknown nation',
          ),
          h('td.num', {}, citiesOf(s, f.id).length),
          h('td.num', {}, f.techs.length),
          h('td.num', {}, v),
        ),
      ),
    ),
  );
}

export function diplomacy(ui: CampaignUi): void {
  const s = ui.s,
    me = militaryPower(s, 0);
  let close = (): void => {};
  const again = (): void => {
    close();
    ui.refresh();
    diplomacy(ui);
  };
  const cards = s.factions
    .filter((f) => f.id && f.id !== s.raiders)
    .map((f) => {
      const civ = civOf(s, f.id);
      if (!f.alive)
        return h(
          'div.nation.dead',
          { style: `--c:${hex(civ.color)}` },
          h('h3', {}, civ.name),
          h('p', {}, 'Destroyed'),
        );
      if (!met(ui, f.id))
        return h('div.nation', {}, h('h3', {}, 'Unknown nation'), h('p', {}, 'You have not met them yet.'));
      const r = rel(s, 0, f.id),
        ratio = militaryPower(s, f.id) / Math.max(1, me);
      const mood = r.war
        ? 'At war'
        : r.opinion < -15
          ? 'Hostile'
          : r.opinion < 5
            ? 'Wary'
            : r.opinion < 25
              ? 'Cordial'
              : 'Friendly';
      return h(
        'div.nation',
        { style: `--c:${hex(civ.color)}` },
        h('h3', {}, civ.name),
        h('p', {}, `${civ.leader} · ${civ.perk}`),
        h(
          'p',
          {},
          `${mood}${r.trade ? ', trade pact' : ''}. Their army is ${ratio > 1.4 ? 'much stronger than' : ratio > 1.1 ? 'stronger than' : ratio > 0.8 ? 'a match for' : 'weaker than'} yours.`,
        ),
        h(
          'div.actions',
          {},
          r.war
            ? h(
                'button.plain',
                {
                  onclick: () => {
                    if (peaceScore(s, f.id, 0) > 0.2) {
                      makePeace(s, 0, f.id);
                      audio.play('horn');
                      again();
                    } else ui.toast(`${civ.leader} refuses. Try again when the war is going worse for them.`);
                  },
                },
                'Propose peace',
              )
            : [
                r.trade
                  ? null
                  : h(
                      'button.plain',
                      {
                        onclick: () => {
                          if (tradeScore(s, f.id, 0) > 0.3) {
                            r.trade = true;
                            audio.play('coin');
                            again();
                          } else ui.toast(`${civ.leader} is not ready to trade with you yet.`);
                        },
                      },
                      'Offer trade pact',
                    ),
                h(
                  'button.danger',
                  {
                    onclick: () => {
                      close();
                      void ask(
                        `Declare war on ${civ.name}?`,
                        'Your armies may then enter their land. They will remember it.',
                        'Declare war',
                        'Stay at peace',
                        true,
                      ).then((y) => {
                        if (y) {
                          declareWar(s, 0, f.id);
                          audio.play('war');
                          ui.refresh();
                        }
                      });
                    },
                  },
                  'Declare war',
                ),
              ],
        ),
      );
    });
  close = modal({
    title: 'Diplomacy',
    cls: 'diplo',
    closable: true,
    body: [h('div.nations', {}, ...cards), scores(ui)],
  });
}
