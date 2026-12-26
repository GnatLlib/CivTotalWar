import type * as THREE from 'three';
import { audio } from '../audio';
import type { BattleOutcome, BattleSetup } from '../battle/types';
import { clamp } from '../core/noise';
import { BUILDING } from '../data/buildings';
import { TECH, TECHS } from '../data/techs';
import { IMPROVEMENT, RESOURCE, TERRAIN } from '../data/terrain';
import { ARMY_CAP, UNITS } from '../data/units';
import { clearSave, load, save } from '../save';
import { clearTips, h, hex, onColor, tooltip } from '../ui/dom';
import { icon, unitIcon } from '../ui/icons';
import { ask, modal, modalOpen } from '../ui/modal';
import { peaceScore, tradeScore } from './ai';
import { applyOutcome, autoResolve, buildSetup, odds } from './encounter';
import {
  armiesOf, armyAt, armyById, armyMen, armyUpkeep, atWar, availableBuildings, availableUnits, buyCost, buyItem, canFound, canImprove, canResearch, citiesOf, cityAt, cityById, cityReport, cityTiles, civOf, declareWar,
  detach, factionReport, findPath, foundCity, gridOf, hasResource, IMPROVE_COST, improve, improvementFor, itemCost, itemName, log, makePeace, maxMp, militaryPower, militia, orderMove, reachable, rejoin, rel, removeArmy, score, SETTLER_COST, setResearch, stepCost, tileFaction, tileYields, unitCost, visibleTiles,
} from './rules';
import { endTurn } from './turn';
import type { Army, City, Encounter, GameState, MoveResult, QueueItem } from './types';
import { CampaignView } from './view';

export interface CampaignHost {
  battle(setup: BattleSetup): Promise<BattleOutcome>;
  quit(): void;
  restart(s: GameState): void;
  help(): void;
}
type Sel = { kind: 'army' | 'city' | 'tile'; id: number } | null;

const n1 = (v: number): string => (Math.abs(v) < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString());
const signed = (v: number): string => (v >= 0 ? '+' : '−') + n1(Math.abs(v));
const yieldRow = (y: { food: number; prod: number; gold: number }): HTMLElement =>
  h('span.yields', {}, ...(['food', 'prod', 'gold'] as const).filter((k) => y[k] > 0).map((k) => h('span', { class: `y-${k}`, html: `${icon(k)}<b class="num">${n1(y[k])}</b>` })));

/** Campaign mode: map input, panels, dialogs and the turn loop. */
export class CampaignScreen {
  readonly view: CampaignView;
  private readonly root = h('div.camp-ui');
  private readonly top = h('header.topbar');
  private readonly side = h('section.sidepanel.panel', { 'aria-live': 'polite' });
  private readonly feed = h('div.feed');
  private readonly research = h('button.research.panel');
  private readonly tileInfo = h('div.tileinfo.panel', { hidden: true });
  private readonly map = h('canvas.minimap', { width: 230, height: 150 });
  private readonly endBtn = h('button.endturn');
  private readonly advice = h('div.advice.panel');
  private readonly status = h('div.status', { role: 'status' });
  private sel: Sel = null;
  private readonly picked = new Set<number>();
  private hover = -1;
  private busy = false;
  private tab: 'unit' | 'building' = 'unit';
  private mapT = 0;
  private logSeen = 0;
  private adviceOff = localStorage.getItem('hexarch.advice') === 'off';
  private readonly off: (() => void)[] = [];
  private over = false;

  constructor(readonly s: GameState, private readonly canvas: HTMLElement, private readonly host: CampaignHost) {
    this.view = new CampaignView(s, canvas, (kind, id, button) => this.label(kind, id, button));
    this.root.append(this.top, this.research, this.advice, this.feed, this.side, h('div.corner', {}, this.tileInfo, h('div.map-wrap.panel', {}, this.map)), h('div.endwrap', {}, this.status, this.endBtn));
    document.getElementById('ui')!.append(this.root);
    this.logSeen = s.log.length;
    this.bind();
    const first = armiesOf(s, 0).find((a) => a.kind === 'settler') ?? armiesOf(s, 0)[0];
    const home = citiesOf(s, 0)[0]?.tile ?? first?.tile ?? 0;
    const g = gridOf(s);
    this.view.rig.jump(g.cx[home], g.cz[home], 13);
    if (first && s.turn === 1) this.select({ kind: 'army', id: first.id });
    else this.refresh();
  }
  get scene(): THREE.Scene { return this.view.scene; }
  get camera(): THREE.Camera { return this.view.rig.camera; }
  private get me() { return this.s.factions[0]; }

  // ---------- selection ----------

  private select(sel: Sel, focus = false): void {
    this.sel = sel;
    this.picked.clear();
    const tile = !sel ? -1 : sel.kind === 'army' ? armyById(this.s, sel.id)!.tile : sel.kind === 'city' ? cityById(this.s, sel.id)!.tile : -1;
    this.view.selected = sel && sel.kind !== 'tile' ? sel.id : 0;
    if (focus && tile >= 0) this.view.focus(tile);
    this.refresh();
  }
  private army(): Army | null { const a = this.sel?.kind === 'army' ? armyById(this.s, this.sel.id) : null; return a ?? null; }
  private label(kind: 'city' | 'army', id: number, button: number): void {
    if (this.busy || modalOpen()) return;
    const tile = kind === 'city' ? cityById(this.s, id)!.tile : armyById(this.s, id)!.tile;
    if (button === 2) { void this.order(tile); return; }
    audio.play('click');
    this.select({ kind, id });
  }
  private clickTile(t: number): void {
    const s = this.s;
    if (t < 0 || !s.explored[t]) { this.select(null); return; }
    const vis = this.view.visible[t] === 1;
    const things: Sel[] = [];
    const c = cityAt(s, t);
    if (c) things.push({ kind: 'city', id: c.id });
    if (vis) for (const a of s.armies.filter((x) => x.tile === t && (x.owner === 0 || !c))) things.push({ kind: 'army', id: a.id });
    if (!c) things.push({ kind: 'tile', id: t });
    const i = things.findIndex((x) => x!.kind === this.sel?.kind && x!.id === this.sel.id);
    const next = things[(i + 1) % things.length];
    audio.play('click');
    this.select(next);
  }

  // ---------- orders ----------

  private async order(dest: number): Promise<void> {
    const s = this.s;
    let a = this.army();
    if (!a || a.owner !== 0 || this.busy || dest < 0 || dest === a.tile) return;
    const vis = this.view.visible[dest] === 1;
    // Attacking someone you are at peace with needs a declaration first.
    const owner = cityAt(s, dest)?.owner ?? (vis ? s.armies.find((x) => x.tile === dest)?.owner : undefined) ?? (s.explored[dest] ? tileFaction(s, dest) : -1);
    if (a.kind === 'army' && owner > 0 && owner !== s.raiders && !atWar(s, 0, owner)) {
      const civ = civOf(s, owner);
      if (!(await ask(`Declare war on ${civ.name}?`, `${civ.name} has closed its borders to your armies. Entering means war${rel(s, 0, owner).trade ? ' and ends your trade pact' : ''}.`, 'Declare war', 'Stay at peace', true))) return;
      declareWar(s, 0, owner);
      audio.play('war');
      this.refresh();
    }
    let parent: Army | null = null;
    if (a.kind === 'army' && this.picked.size && this.picked.size < a.regs.length) {
      const b = detach(s, a, [...this.picked]);
      if (b) { parent = a; a = b; }
    }
    const before = a.tile, r = orderMove(s, a, dest, true);
    if (!r) {
      if (parent) rejoin(s, a, parent);
      this.toast(a.mp <= 0 && !findPath(s, a, dest, true) ? 'No way there.' : 'That army cannot go there.');
      this.refresh();
      return;
    }
    if (parent && a.tile === before && !r.encounter) {
      a.path = [];
      rejoin(s, a, parent);
      this.toast(r.note ?? 'No movement left this turn.');
      this.refresh();
      return;
    }
    if (parent) { this.sel = { kind: 'army', id: a.id }; this.view.selected = a.id; this.picked.clear(); }
    audio.play('march');
    await this.finishMove(a, before, r);
    if (parent && s.armies.includes(parent) && s.armies.includes(a) && a.tile === parent.tile) rejoin(s, a, parent);
    if (!s.armies.includes(a)) {
      const into = armyAt(s, dest);
      this.select(into && into.owner === 0 ? { kind: 'army', id: into.id } : null);
    } else this.refresh();
    this.checkEnd();
  }
  private async finishMove(a: Army, _from: number, r: MoveResult): Promise<void> {
    this.busy = true;
    this.view.clearOverlays();
    this.view.refresh();
    if (r.steps.length) await this.view.walk(a, r.steps, 5);
    if (r.note) this.toast(r.note);
    if (r.encounter) await this.fight(r.encounter);
    this.busy = false;
    this.view.refresh();
  }

  /** Pre-battle choice, the battle itself if wanted, and the aftermath. */
  private async fight(e: Encounter): Promise<void> {
    const s = this.s, setup = buildSetup(s, e);
    if (setup.player === -1) { applyOutcome(s, e, setup, autoResolve(s, setup)); return; }
    if (!setup.sides[1].units.length) {
      applyOutcome(s, e, setup, { winner: 0, men: Object.fromEntries(setup.sides[0].units.map((u) => [u.regId, u.men])), kills: [0, 0], losses: [0, 0], generalDead: [false, false], auto: true });
      this.view.refresh();
      return;
    }
    this.view.focus(e.tile, 10);
    const choice = await this.preBattle(setup);
    if (choice === 'leave') return;
    let o: BattleOutcome;
    if (choice === 'fight') {
      this.view.setHidden(true);
      this.root.hidden = true;
      o = await this.host.battle(setup);
      this.root.hidden = false;
      this.view.setHidden(false);
    } else o = autoResolve(s, setup);
    applyOutcome(s, e, setup, o);
    this.view.refresh();
    if (o.auto) await this.autoReport(setup, o);
  }
  private preBattle(setup: BattleSetup): Promise<'fight' | 'auto' | 'leave'> {
    const [a, d] = odds(setup), me = setup.player as 0 | 1, share = (me === 0 ? a : d) / (a + d);
    const word = share > 0.68 ? 'You should win easily' : share > 0.55 ? 'The odds favour you' : share > 0.45 ? 'An even fight' : share > 0.32 ? 'The odds are against you' : 'You are badly outmatched';
    audio.play('horn', 0.7);
    const col = (i: 0 | 1): HTMLElement => {
      const sd = setup.sides[i], groups = new Map<string, { n: number; men: number }>();
      for (const u of sd.units) { const g = groups.get(u.type) ?? { n: 0, men: 0 }; g.n++; g.men += u.men; groups.set(u.type, g); }
      return h('div.army-col', { style: `--c:${hex(sd.color)}` }, h('h3', {}, sd.name), h('p', {}, sd.general ? `${sd.general.name}, rank ${sd.general.level}` : 'No general'),
        h('ul', {}, ...[...groups].map(([t, g]) => h('li', {}, h('span', { html: unitIcon(t) }), h('span', {}, `${g.n > 1 ? `${g.n} × ` : ''}${UNITS[t].name}`), h('b.num', {}, g.men)))));
    };
    const notes = [setup.city?.walls ? 'Walls: break the gates, or bring catapults.' : '', setup.hills && !setup.city ? 'The defender holds the high ground.' : '', setup.forest && !setup.city ? 'Woods slow cavalry and hide men from arrows.' : ''].filter(Boolean).join(' ');
    return new Promise((res) => {
      const m = setup.sides[me], f = setup.sides[1 - me];
      modal({
        title: setup.title, cls: 'prebattle',
        body: [h('div.cols', {}, col(me), col((1 - me) as 0 | 1)), h('div.powerbar', { style: `--a:${hex(m.color)};--b:${hex(f.color)}` }, h('i', { style: `width:${share * 100}%` })), h('p.odds', {}, `${word}. ${notes}`)],
        actions: [...(me === 0 ? [{ label: 'Withdraw', run: () => res('leave' as const) }] : []), { label: 'Auto-resolve', run: () => res('auto') }, { label: 'Fight the battle', primary: true, run: () => res('fight') }],
      });
    });
  }
  private autoReport(setup: BattleSetup, o: BattleOutcome): Promise<void> {
    const me = setup.player as 0 | 1, won = o.winner === me;
    audio.play(won ? 'win' : 'lose', 0.6);
    return new Promise((res) => modal({
      title: won ? 'Victory' : 'Defeat', body: [h('p', {}, `${won ? 'You carry the day.' : 'Your troops are beaten.'} You lose ${o.losses[me]} men, the enemy ${o.losses[1 - me]}.`)],
      actions: [{ label: 'Continue', primary: true, run: () => res() }],
    }));
  }

  // ---------- turn ----------

  private needs(): { text: string; go: () => void } | null {
    const s = this.s, me = this.me;
    if (citiesOf(s, 0).length && !me.research && TECHS.some((t) => canResearch(me, t.id))) return { text: 'Choose research', go: () => this.techTree() };
    const c = citiesOf(s, 0).find((x) => !x.queue.length);
    if (c) return { text: 'Choose production', go: () => this.select({ kind: 'city', id: c.id }, true) };
    const a = this.idle()[0];
    if (a) return { text: a.kind === 'settler' ? 'Move settlers' : a.kind === 'scout' ? 'Move scouts' : 'Move an army', go: () => this.select({ kind: 'army', id: a.id }, true) };
    return null;
  }
  private idle(): Army[] {
    return armiesOf(this.s, 0).filter((a) => a.mp > 0 && !a.resting && !a.path.length && !(a.kind === 'army' && cityAt(this.s, a.tile)));
  }
  private next(): void {
    const l = this.idle();
    if (!l.length) return;
    const i = l.findIndex((a) => this.sel?.kind === 'army' && a.id === this.sel.id);
    this.select({ kind: 'army', id: l[(i + 1) % l.length].id }, true);
  }
  private async end(): Promise<void> {
    if (this.busy || this.over) return;
    this.busy = true;
    this.select(null);
    this.root.classList.add('waiting');
    this.endBtn.disabled = true;
    const s = this.s, from = this.logSeen;
    await endTurn(s, {
      move: async (a, _f, r) => {
        this.view.visible = visibleTiles(s, 0);
        this.status.textContent = `${civOf(s, a.owner).name} ${a.owner === 0 ? 'is' : 'are'} on the move`.replace(/^(\w+) are/, '$1 is');
        await this.view.walk(a, r.steps, a.owner === 0 ? 7 : 9);
      },
      fight: async (e) => { this.view.refresh(); await this.fight(e); this.view.refresh(); },
      peaceOffer: (f) => ask(`${civOf(s, f).leader} of ${civOf(s, f).name} offers peace`, 'They ask to end the war and restore the old borders.', 'Accept peace', 'Fight on'),
    });
    this.status.textContent = '';
    this.root.classList.remove('waiting');
    this.endBtn.disabled = false;
    this.busy = false;
    this.logSeen = Math.min(from, s.log.length);
    if (!save('auto', s) && s.turn % 10 === 0) this.toast('Autosave failed: browser storage is full or blocked.');
    this.view.refresh();
    this.refresh();
    if (s.factions.some((f) => f.id && f.alive && atWar(s, 0, f.id) && rel(s, 0, f.id).since === s.turn - 1 && f.id !== s.raiders)) audio.play('war', 0.8);
    this.checkEnd();
  }
  private checkEnd(): void {
    const w = this.s.winner;
    if (!w || this.over) return;
    this.over = true;
    clearSave('auto');
    const won = w.faction === 0, civ = civOf(this.s, w.faction);
    audio.play(won ? 'win' : 'lose');
    const how = { conquest: won ? 'Every rival capital answers to you.' : 'Your people have lost their last city.', scholarship: `${civ.name} completes the Enlightenment.`, score: `${this.s.maxTurns} turns have passed. ${civ.name} leads the known world.` }[w.how];
    modal({ title: won ? 'You have won' : `${civ.name} wins`, body: [h('p', {}, how), this.scores()], actions: [{ label: 'Main menu', primary: true, run: () => this.host.quit() }] });
  }

  // ---------- panels ----------

  refresh(): void {
    if (this.sel?.kind === 'army' && !armyById(this.s, this.sel.id)) this.sel = null;
    if (this.sel?.kind === 'city' && !cityById(this.s, this.sel.id)) this.sel = null;
    this.view.selected = this.sel && this.sel.kind !== 'tile' ? this.sel.id : 0;
    for (const f of this.s.factions) if (f.id && f.id !== this.s.raiders && f.alive) this.met(f.id);
    clearTips();
    this.renderTop();
    this.renderResearch();
    this.renderSide();
    this.renderFeed();
    this.renderEnd();
    this.renderAdvice();
    this.overlays();
    this.drawMap();
  }
  private overlays(): void {
    const a = this.army(), c = this.sel?.kind === 'city' ? cityById(this.s, this.sel.id) : null;
    this.view.clearOverlays();
    if (this.busy) return;
    if (a && a.owner === 0) {
      const r = reachable(this.s, a);
      this.view.showReach(r.move, r.attack);
      if (a.path.length) this.view.showPath(a.tile, a.path, false);
    } else if (c && c.owner === 0) this.view.showWorked(cityTiles(this.s, c), cityReport(this.s, c).worked);
  }
  private renderTop(): void {
    const s = this.s, civ = civOf(s, 0), r = factionReport(s, 0);
    const stat = (ic: string, main: string, sub: string, tip: () => (Node | string)[], cls = ''): HTMLElement => tooltip(h('div.stat', { class: cls }, h('span', { html: icon(ic) }), h('b.num', {}, main), h('small.num', {}, sub)), tip);
    const btn = (ic: string, label: string, f: () => void): HTMLElement => h('button.top', { onclick: () => { audio.play('click'); if (!this.busy) f(); }, html: `${icon(ic)}<span>${label}</span>` });
    this.top.replaceChildren(
      h('div.brand', { style: `--c:${hex(civ.color)};--t:${onColor(civ.color)}` }, h('i.crest', { html: icon('shield') }), h('b', {}, civ.name)),
      stat('gold', Math.floor(this.me.gold).toString(), signed(r.gold), () => [h('b', {}, 'Gold per turn'), h('div', {}, `Cities ${signed(r.cityGold)}`), h('div', {}, `Trade ${signed(r.trade)}`), h('div', {}, `Army upkeep ${signed(-r.upkeep)}`)], `y-gold${r.gold < 0 ? ' neg' : ''}`),
      stat('sci', signed(r.sci), '', () => ['Science per turn, from people and libraries'], 'y-sci'),
      stat('infantry', String(armiesOf(s, 0).reduce((n, a) => n + a.regs.length, 0)), '', () => [`Regiments under arms. Upkeep ${n1(armyUpkeep(s, 0))} gold per turn; the first 3 gold are free.`]),
      h('span.grow'),
      stat('hourglass', `Turn ${Math.min(s.turn, s.maxTurns)}`, `of ${s.maxTurns}`, () => ['On the last turn the highest score wins']),
      btn('sci', 'Research', () => this.techTree()), btn('handshake', 'Diplomacy', () => this.diplomacy()), btn('menu', 'Menu', () => this.menu()),
    );
  }
  private renderResearch(): void {
    const me = this.me, id = me.research, sci = factionReport(this.s, 0).sci;
    this.research.onclick = () => { if (!this.busy) this.techTree(); };
    if (!id) { this.research.replaceChildren(h('span', { html: icon('sci') }), h('div', {}, h('b', {}, 'No research'), h('small', {}, 'Choose what to study'))); return; }
    const p = me.progress[id] ?? 0, t = TECH[id];
    this.research.replaceChildren(h('span', { html: icon('sci') }), h('div', {}, h('b', {}, t.name), h('small', {}, sci > 0 ? `${Math.max(1, Math.ceil((t.cost - p) / sci))} turns` : 'Stalled'), h('span.bar', {}, h('i', { style: `transform:scaleX(${clamp(p / t.cost, 0, 1)})` }))));
  }
  private renderFeed(): void {
    const items = this.s.log.slice(this.logSeen).filter((l) => l.kind !== 'info' || l.tile >= 0).slice(-7);
    this.feed.replaceChildren(...items.map((l) => h('button.note', { class: l.kind, onclick: () => { if (l.tile >= 0) this.view.focus(l.tile, 11); } }, l.text)));
  }
  private renderEnd(): void {
    const n = this.needs();
    this.endBtn.onclick = () => { if (this.busy) return; audio.play('click'); if (n) n.go(); else void this.end(); };
    this.endBtn.classList.toggle('need', !!n);
    this.endBtn.replaceChildren(h('b', {}, n ? n.text : 'End turn'), h('small', {}, n ? 'Shift+Enter ends the turn anyway' : 'Enter'));
  }
  private renderAdvice(): void {
    const s = this.s, mine = citiesOf(s, 0), a = armiesOf(s, 0);
    let t = '';
    if (!mine.length) t = 'Your settlers are selected. Choose Found city to settle here, or right-click a tile to move first. Rivers of food and nearby hills make a strong capital.'.replace('Rivers of food', 'Fertile land');
    else if (s.turn < 4) t = 'Right-click a highlighted tile to move an army. Send scouts out to find ruins and good land.';
    else if (s.turn < 9 && mine.length < 2) t = 'Queue settlers once your capital reaches 2 population. More cities mean more of everything.';
    else if (s.turn < 16) t = 'Click a tile inside your borders to build a farm, mine or pasture on it for gold.';
    else if (s.turn < 26 && a.some((x) => x.regs.length > 5)) t = 'To split an army, pick some regiment cards, then right-click where they should go.';
    this.advice.hidden = this.adviceOff || !t;
    this.advice.replaceChildren(h('p', {}, t), h('button.link', { onclick: () => { this.adviceOff = true; localStorage.setItem('hexarch.advice', 'off'); this.renderAdvice(); } }, 'Hide tips'));
  }

  private renderSide(): void {
    const p = this.side, sel = this.sel;
    const keep = p.dataset.for === `${sel?.kind}${sel?.id}` ? p.scrollTop : 0;
    p.dataset.for = `${sel?.kind}${sel?.id}`;
    p.hidden = !sel;
    this.root.classList.toggle('has-side', !!sel);
    if (!sel) return;
    if (sel.kind === 'army') this.armyPanel(armyById(this.s, sel.id)!);
    else if (sel.kind === 'city') this.cityPanel(cityById(this.s, sel.id)!);
    else this.tilePanel(sel.id);
    p.scrollTop = keep;
  }
  private head(title: string, sub: string, color?: number): HTMLElement {
    return h('header', { style: color !== undefined ? `--c:${hex(color)}` : '' }, h('div', {}, h('h2', {}, title), h('p', {}, sub)), h('button.sq', { onclick: () => this.select(null), 'aria-label': 'Close panel', html: icon('close') }));
  }
  private armyPanel(a: Army): void {
    const s = this.s, civ = civOf(s, a.owner), mine = a.owner === 0;
    const act = (label: string, key: string, f: () => void, o: { primary?: boolean; off?: string | null } = {}): HTMLElement => {
      const b = h(`button.${o.primary ? 'primary' : 'plain'}`, { onclick: () => { audio.play('click'); f(); }, disabled: !!o.off }, label, h('kbd', {}, key));
      return o.off ? h('span', {}, b, h('small.why', {}, o.off)) : b;
    };
    if (a.kind !== 'army') {
      this.side.replaceChildren(this.head(a.kind === 'settler' ? 'Settlers' : 'Scouts', mine ? `${n1(a.mp)} of ${maxMp(a)} movement` : civ.name, civ.color),
        h('p', {}, a.kind === 'settler' ? 'They can found a new city, at least 3 tiles from any other.' : 'Fast, unarmed explorers. They may cross closed borders.'),
        ...(mine ? [h('div.actions', {}, a.kind === 'settler' ? act('Found city', 'B', () => this.found(a), { primary: true, off: canFound(s, 0, a.tile) }) : null, act('Skip turn', 'Space', () => this.rest(a)))] : []));
      return;
    }
    const gen = a.general;
    const cards = a.regs.map((r) => {
      const d = UNITS[r.type];
      const el = h('button.ucard', { style: `--c:${hex(civ.color)}`, 'aria-pressed': this.picked.has(r.id), 'aria-label': `${d.name}, ${r.men} men`, onclick: () => { if (!mine) return; if (this.picked.has(r.id)) this.picked.delete(r.id); else this.picked.add(r.id); audio.play('click'); this.renderSide(); } },
        h('span.glyph', { html: unitIcon(r.type) }), h('span.num.men', {}, r.men), h('span.bar', {}, h('i', { style: `transform:scaleX(${r.men / d.men})` })), r.xp >= 1 ? h('span.xp', {}, '›'.repeat(Math.min(3, Math.ceil(r.xp / 3)))) : null);
      el.classList.toggle('on', this.picked.has(r.id));
      return tooltip(el, () => [h('b', {}, d.name), h('div', {}, d.desc), h('div.num', {}, `Attack ${d.atk} · Defence ${d.def} · Armour ${d.armor}${d.range ? ` · Range ${d.range}` : ''}`), h('div.num', {}, `Upkeep ${d.upkeep} · Experience ${Math.floor(r.xp)}`)]);
    });
    const c = cityAt(s, a.tile);
    this.side.replaceChildren(
      this.head(a.owner === s.raiders ? 'Raiders' : `${gen.name}’s army`, `${mine ? `Rank ${gen.level} general · ${n1(a.mp)} of ${maxMp(a)} movement` : civ.name} · ${armyMen(a)} men`, civ.color),
      h('div.cards', {}, ...cards),
      mine ? h('p.hint', {}, this.picked.size && this.picked.size < a.regs.length ? `${this.picked.size} picked. Right-click a tile to send only them.` : `${a.regs.length} of ${ARMY_CAP} regiments. Move onto another army to merge.`) : h('p.hint', {}, atWar(s, 0, a.owner) ? 'At war with you.' : 'At peace with you.'),
      ...(mine ? [h('div.actions', {}, act(a.resting ? 'Stand to' : 'Hold here', 'Space', () => this.rest(a)), a.path.length ? act('Cancel march', 'X', () => { a.path = []; this.refresh(); }) : null,
        this.picked.size ? act('Disband picked', '', () => void this.disband(a)) : null, c && c.owner === 0 ? act('Open city', 'C', () => this.select({ kind: 'city', id: c.id })) : null)] : []),
    );
  }
  private async disband(a: Army): Promise<void> {
    const n = this.picked.size;
    if (!(await ask('Disband regiments?', `${n} ${n === 1 ? 'regiment' : 'regiments'} will go home for good. This lowers upkeep.`, 'Disband', 'Keep them', true))) return;
    a.regs = a.regs.filter((r) => !this.picked.has(r.id));
    this.picked.clear();
    if (!a.regs.length) removeArmy(this.s, a);
    this.view.refresh();
    this.refresh();
  }
  private rest(a: Army): void {
    a.resting = !a.resting;
    a.path = [];
    if (a.resting && a.kind !== 'army') { a.resting = false; a.mp = 0; }
    if (a.resting || a.mp === 0) { const l = this.idle(); if (l.length) { this.next(); return; } }
    this.refresh();
  }
  private found(a: Army): void {
    const c = foundCity(this.s, a);
    if (!c) return;
    audio.play('horn', 0.6);
    log(this.s, `${c.name} is founded.`, 'good', c.tile);
    this.view.refresh();
    this.select({ kind: 'city', id: c.id });
  }

  private cityPanel(c: City): void {
    const s = this.s, mine = c.owner === 0, civ = civOf(s, c.owner), r = cityReport(s, c);
    const ga = armyAt(s, c.tile), vis = this.view.visible[c.tile] === 1;
    const head = this.head(c.name, `${c.palace ? 'Capital of ' : ''}${civ.name} · population ${c.pop}`, civ.color);
    const garrison = h('div.row', {}, h('span', { html: icon('shield') }), h('span', {}, `Town watch: ${militia(c)} regiments at ${Math.round(c.guard * 100)}%${c.buildings.includes('walls') ? ', behind walls' : ''}`));
    if (!mine) {
      this.side.replaceChildren(head, vis ? garrison : h('p.hint', {}, 'Last seen from afar.'), vis && ga ? h('p', {}, `Garrison: ${ga.regs.length} regiments under ${ga.general.name}.`) : '', h('p.hint', {}, atWar(s, 0, c.owner) ? 'Attack with an army by right-clicking the city.' : 'You are at peace.'));
      return;
    }
    const y = (k: string, v: number, tip: string): HTMLElement => tooltip(h('span', { class: `y-${k}`, html: `${icon(k)}<b class="num">${n1(v)}</b>` }), () => tip);
    const it = c.queue[0], cost = it ? itemCost(s, c, it) : 0, buy = buyCost(s, c);
    const focus = h('div.seg', { role: 'group', 'aria-label': 'Citizen focus' }, ...(['balanced', 'food', 'prod', 'gold'] as const).map((f) => h('button', { class: c.focus === f ? 'on' : '', 'aria-pressed': c.focus === f, onclick: () => { c.focus = f; audio.play('click'); this.refresh(); } }, { balanced: 'Balanced', food: 'Food', prod: 'Production', gold: 'Gold' }[f])));
    const turns = (left: number): string => { const t = Math.max(1, Math.ceil(left / r.prod)); return `${t} ${t === 1 ? 'turn' : 'turns'}`; };
    const add = (q: QueueItem, e: MouseEvent): void => { if (e.shiftKey || !c.queue.length) c.queue.push(q); else c.queue[0] = q; audio.play('click'); this.view.refresh(); this.refresh(); };
    const item = (q: QueueItem, ic: string, price: number, desc: string, warn = ''): HTMLElement => tooltip(h('button.build', { onclick: (e: MouseEvent) => add(q, e), class: it && it.id === q.id ? 'on' : '' }, h('span', { html: ic }), h('b', {}, itemName(q)), warn ? h('em', {}, warn) : null, h('small.num', {}, turns(price - (c.queue.length ? 0 : c.prod)))), () => [h('b', {}, itemName(q)), h('div', {}, desc), h('div.num', {}, `${price} production`)]);
    const list = this.tab === 'unit'
      ? [item({ kind: 'unit', id: 'settler' }, icon('settler'), SETTLER_COST, 'Founds a new city. Uses 1 population.', c.pop < 2 ? 'needs 2 pop' : ''), item({ kind: 'unit', id: 'scout' }, icon('scout'), 18, 'Fast explorer.'),
        ...availableUnits(s, 0).map((d) => item({ kind: 'unit', id: d.id }, unitIcon(d.id), unitCost(s, c, d), `${d.desc} Attack ${d.atk}, defence ${d.def}, armour ${d.armor}${d.range ? `, range ${d.range}` : ''}. Upkeep ${d.upkeep}.`, d.needs && !hasResource(s, 0, d.needs) ? `no ${d.needs}: +50%` : ''))]
      : availableBuildings(s, c).map((b) => item({ kind: 'building', id: b.id }, icon(b.id === 'walls' ? 'wall' : 'building'), b.cost, `${b.desc}${b.upkeep ? `. Upkeep ${b.upkeep}` : ''}`));
    const tabBtn = (t: 'unit' | 'building', label: string): HTMLElement => h('button', { class: this.tab === t ? 'on' : '', 'aria-pressed': this.tab === t, onclick: () => { this.tab = t; audio.play('click'); this.renderSide(); } }, label);
    this.side.replaceChildren(
      head,
      h('div.yields.big', {}, y('food', r.food, 'Food; each citizen eats 2'), y('prod', r.prod, 'Production'), y('gold', r.gold, 'Gold after building upkeep'), y('sci', r.sci, 'Science'), y('culture', r.culture, 'Culture claims new tiles')),
      c.unrest ? h('p.warn', {}, `Unrest for ${c.unrest} more turns. Output is reduced and nothing can be bought.`) : '',
      h('p.hint', {}, r.surplus > 0 ? `Grows in ${r.growIn} ${r.growIn === 1 ? 'turn' : 'turns'}` : r.surplus === 0 ? 'Not growing: food only just feeds the city' : 'Starving: switch focus to food'),
      focus,
      h('div.prod', {}, it
        ? [h('div', {}, h('b', {}, itemName(it)), h('small', {}, turns(cost - c.prod)), h('span.bar', {}, h('i', { style: `transform:scaleX(${clamp(c.prod / cost, 0, 1)})` }))),
          tooltip(h('button.plain', { disabled: this.me.gold < buy || c.unrest > 0, onclick: () => { if (buyItem(s, c)) { audio.play('coin'); this.view.refresh(); this.refresh(); } else this.toast(it.id === 'settler' ? 'Settlers need 2 population and an empty staging tile.' : 'The garrison is full. Move it out first.'); } }, h('span', { html: icon('gold') }), `Buy ${buy}`), () => 'Finish it now with gold')]
        : h('p', {}, 'Nothing in production. Choose below.')),
      c.queue.length > 1 ? h('ol.queue', {}, ...c.queue.slice(1).map((q, i) => h('li', {}, itemName(q), h('button.link', { onclick: () => { c.queue.splice(i + 1, 1); this.refresh(); }, 'aria-label': `Remove ${itemName(q)}` }, 'Remove')))) : '',
      h('div.seg', {}, tabBtn('unit', 'Recruit'), tabBtn('building', 'Build')),
      h('div.buildlist', {}, ...(list.length ? list : [h('p.hint', {}, 'Nothing left to build here. New technologies unlock more buildings.')])),
      h('p.hint', {}, 'Click replaces the current item. Shift-click adds to the queue.'),
      garrison,
      ga ? h('div.actions', {}, h('button.plain', { onclick: () => this.select({ kind: 'army', id: ga.id }) }, `Garrison: ${ga.regs.length} regiments`)) : '',
      c.buildings.length ? h('p.built', {}, `Built: ${c.buildings.map((b) => BUILDING[b].name).join(', ')}`) : '',
      h('label.check', {}, h('input', { type: 'checkbox', checked: this.me.autoImprove, onchange: (e: Event) => { this.me.autoImprove = (e.target as HTMLInputElement).checked; } }), 'Spend spare gold on tile improvements automatically'),
    );
  }
  private tileDesc(t: number): { name: string; notes: string[] } {
    const s = this.s, x = s.tiles[t];
    const name = x.mountain ? 'Mountain' : `${TERRAIN[x.t].name}${x.hill ? ' hills' : ''}${x.forest ? ', forest' : ''}`;
    const f = tileFaction(s, t), notes: string[] = [];
    if (x.res) notes.push(RESOURCE[x.res].name);
    if (x.imp) notes.push(x.impTurns ? `${IMPROVEMENT[x.imp].name} (${x.impTurns} turns left)` : IMPROVEMENT[x.imp].name);
    if (x.camp) notes.push('Raider camp');
    if (x.ruin) notes.push('Ancient ruins');
    if (f >= 0) notes.push(civOf(s, f).name);
    return { name, notes };
  }
  private tilePanel(t: number): void {
    const s = this.s, d = this.tileDesc(t), x = s.tiles[t], c = canImprove(s, 0, t), cost = stepCost(s, t, 0);
    const own = tileFaction(s, t) === 0, imp = improvementFor(x);
    this.side.replaceChildren(
      this.head(d.name, d.notes.join(' · ') || 'Unclaimed land'), yieldRow(tileYields(s, t)),
      h('p.hint', {}, cost === Infinity ? 'Armies cannot cross this.' : `Costs ${cost} movement to enter.`),
      own && imp && !x.imp
        ? h('div.actions', {}, h('button.primary', { disabled: !c.ok, onclick: () => { if (improve(s, 0, t)) { audio.play('coin'); this.view.refresh(); this.refresh(); } } }, `Build ${IMPROVEMENT[imp].name}`, h('span.price', { html: `${icon('gold')}${IMPROVE_COST}` })), c.why ? h('small.why', {}, c.why) : null, h('p.hint', {}, `Takes 3 turns. Adds ${Object.entries(IMPROVEMENT[imp].y).map(([k, v]) => `+${v} ${k === 'prod' ? 'production' : k}`).join(', ')}${x.res === 'iron' || x.res === 'horses' ? ` and gives you ${x.res}` : ''}.`))
        : '',
    );
  }

  // ---------- dialogs ----------

  private techTree(): void {
    const me = this.me, sci = Math.max(0.1, factionReport(this.s, 0).sci);
    const W = 164, H = 94, GX = 26, X = (t: number): number => t * (W + GX), Y = (r: number): number => r * (H + 14);
    const lines = TECHS.flatMap((t) => t.req.map((q) => { const a = TECH[q], x1 = X(a.tier) + W, y1 = Y(a.row) + H / 2, x2 = X(t.tier), y2 = Y(t.row) + H / 2; return `<path d="M${x1} ${y1}C${x1 + 20} ${y1} ${x2 - 20} ${y2} ${x2} ${y2}" class="${me.techs.includes(q) ? 'on' : ''}"/>`; })).join('');
    const close = modal({
      title: 'Research', cls: 'tech', closable: true,
      body: [h('div.tree', { style: `width:${X(6) + W}px;height:${Y(3) + H}px` }, h('div', { html: `<svg width="${X(6) + W}" height="${Y(3) + H}">${lines}</svg>` }),
        ...TECHS.map((t) => {
          const done = me.techs.includes(t.id), can = canResearch(me, t.id), p = me.progress[t.id] ?? 0;
          return h('button.tech', { class: `${done ? 'done' : can ? 'can' : 'locked'}${me.research === t.id ? ' now' : ''}`, disabled: !can, style: `left:${X(t.tier)}px;top:${Y(t.row)}px;width:${W}px;height:${H}px`, onclick: () => { setResearch(me, t.id); audio.play('click'); close(); this.refresh(); } },
            h('b', {}, t.name), h('span', {}, t.effect), h('small.num', {}, done ? 'Known' : can ? `${Math.max(1, Math.ceil((t.cost - p) / sci))} turns` : `${t.cost} science`));
        }))],
    });
  }
  private scores(): HTMLElement {
    const s = this.s, l = s.factions.filter((f) => f.id !== s.raiders).map((f) => ({ f, v: score(s, f.id) })).sort((a, b) => b.v - a.v);
    const known = (f: number): boolean => this.over || f === 0 || !s.factions[f].alive || this.met(f);
    return h('table.scores', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Nation'), h('th', {}, 'Cities'), h('th', {}, 'Techs'), h('th', {}, 'Score'))),
      h('tbody', {}, ...l.map(({ f, v }) => h('tr', { class: f.alive ? '' : 'dead' }, h('td', {}, h('i.dot', { style: `--c:${known(f.id) ? hex(civOf(s, f.id).color) : 'var(--line)'}` }), known(f.id) ? civOf(s, f.id).name : 'Unknown nation'), h('td.num', {}, citiesOf(s, f.id).length), h('td.num', {}, f.techs.length), h('td.num', {}, v)))));
  }
  /** You have met a nation once you have seen its land or troops. */
  private met(f: number): boolean {
    const s = this.s, met = (s.met ??= []);
    if (!met.includes(f) && (s.tiles.some((_, i) => s.explored[i] && tileFaction(s, i) === f) || s.armies.some((a) => a.owner === f && this.view.visible[a.tile]))) met.push(f);
    return met.includes(f);
  }
  private diplomacy(): void {
    const s = this.s, me = militaryPower(s, 0);
    let close = (): void => {};
    const again = (): void => { close(); this.refresh(); this.diplomacy(); };
    const cards = s.factions.filter((f) => f.id && f.id !== s.raiders).map((f) => {
      const civ = civOf(s, f.id);
      if (!f.alive) return h('div.nation.dead', { style: `--c:${hex(civ.color)}` }, h('h3', {}, civ.name), h('p', {}, 'Destroyed'));
      if (!this.met(f.id)) return h('div.nation', {}, h('h3', {}, 'Unknown nation'), h('p', {}, 'You have not met them yet.'));
      const r = rel(s, 0, f.id), ratio = militaryPower(s, f.id) / Math.max(1, me);
      const mood = r.war ? 'At war' : r.opinion < -15 ? 'Hostile' : r.opinion < 5 ? 'Wary' : r.opinion < 25 ? 'Cordial' : 'Friendly';
      return h('div.nation', { style: `--c:${hex(civ.color)}` },
        h('h3', {}, civ.name), h('p', {}, `${civ.leader} · ${civ.perk}`),
        h('p', {}, `${mood}${r.trade ? ', trade pact' : ''}. Their army is ${ratio > 1.4 ? 'much stronger than' : ratio > 1.1 ? 'stronger than' : ratio > 0.8 ? 'a match for' : 'weaker than'} yours.`),
        h('div.actions', {}, r.war
          ? h('button.plain', { onclick: () => { if (peaceScore(s, f.id, 0) > 0.2) { makePeace(s, 0, f.id); audio.play('horn'); again(); } else this.toast(`${civ.leader} refuses. Try again when the war is going worse for them.`); } }, 'Propose peace')
          : [r.trade ? null : h('button.plain', { onclick: () => { if (tradeScore(s, f.id, 0) > 0.3) { r.trade = true; audio.play('coin'); again(); } else this.toast(`${civ.leader} is not ready to trade with you yet.`); } }, 'Offer trade pact'),
            h('button.danger', { onclick: () => { close(); void ask(`Declare war on ${civ.name}?`, 'Your armies may then enter their land. They will remember it.', 'Declare war', 'Stay at peace', true).then((y) => { if (y) { declareWar(s, 0, f.id); audio.play('war'); this.refresh(); } }); } }, 'Declare war')]));
    });
    close = modal({ title: 'Diplomacy', cls: 'diplo', closable: true, body: [h('div.nations', {}, ...cards), this.scores()] });
  }
  private menu(): void {
    const vol = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(audio.volume), oninput: (e: Event) => audio.setVolume(Number((e.target as HTMLInputElement).value)) });
    let close = (): void => {};
    const b = (t: string, f: () => void): HTMLElement => h('button.plain', { onclick: () => { audio.play('click'); f(); } }, t);
    const old = load('manual');
    close = modal({
      title: 'Menu', cls: 'gamemenu', closable: true,
      body: [h('div.stack', {},
        b('Save game', () => { this.toast(save('manual', this.s) ? `Saved at turn ${this.s.turn}.` : 'Could not save: browser storage is full or blocked.'); close(); }),
        old ? b(`Load saved game (turn ${old.turn})`, () => { close(); this.host.restart(old); }) : null,
        b('Show or hide hex grid', () => this.view.toggleGrid()),
        b('How to play', () => this.host.help()),
        b(this.adviceOff ? 'Show tips' : 'Hide tips', () => { this.adviceOff = !this.adviceOff; localStorage.setItem('hexarch.advice', this.adviceOff ? 'off' : 'on'); close(); this.refresh(); }),
        h('label.vol', {}, 'Sound', vol),
        b('Quit to main menu', () => { save('auto', this.s); close(); this.host.quit(); }))],
    });
  }
  private toast(t: string): void {
    const e = h('div.toast', { role: 'status' }, t);
    document.getElementById('ui')!.append(e);
    setTimeout(() => e.remove(), 3600);
  }

  // ---------- map input ----------

  private bind(): void {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void): void => { t.addEventListener(k, f as EventListener); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    let down: { x: number; y: number; b: number } | null = null;
    on(this.canvas, 'contextmenu', (e) => e.preventDefault());
    on(this.canvas, 'pointerdown', (e) => { if (!this.root.hidden) down = { x: e.clientX, y: e.clientY, b: e.button }; });
    on(window, 'pointerup', (e) => {
      if (!down || this.root.hidden) return;
      const d = down;
      down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || this.busy || modalOpen()) return;
      const t = this.view.pickTile(e.clientX, e.clientY);
      if (d.b === 0) this.clickTile(t);
      if (d.b === 2) void this.order(t);
    });
    on(this.canvas, 'pointermove', (e) => { if (!this.root.hidden) this.hovered(this.view.pickTile(e.clientX, e.clientY)); });
    on(this.map, 'pointerdown', (e) => {
      const r = this.map.getBoundingClientRect(), g = gridOf(this.s);
      this.view.rig.look(((e.clientX - r.left) / r.width) * g.worldW, ((e.clientY - r.top) / r.height) * g.worldH);
    });
    on(window, 'keydown', (e) => {
      if (this.root.hidden || this.busy || modalOpen() || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      const a = this.army(), mine = a && a.owner === 0 ? a : null;
      switch (e.code) {
        case 'Enter': case 'NumpadEnter': e.preventDefault(); if (e.shiftKey) void this.end(); else { const n = this.needs(); if (n) n.go(); else void this.end(); } break;
        case 'Tab': case 'KeyN': e.preventDefault(); this.next(); break;
        case 'Space': e.preventDefault(); if (mine) this.rest(mine); break;
        case 'KeyB': if (mine?.kind === 'settler') this.found(mine); break;
        case 'KeyX': if (mine) { mine.path = []; this.refresh(); } break;
        case 'KeyC': { const c = mine && cityAt(this.s, mine.tile); if (c) this.select({ kind: 'city', id: c.id }); break; }
        case 'KeyT': this.techTree(); break;
        case 'KeyG': this.view.toggleGrid(); break;
        case 'Escape': if (this.sel) this.select(null); else this.menu(); break;
      }
    });
  }
  private hovered(t: number): void {
    if (t === this.hover) return;
    this.hover = t;
    this.view.setHover(t);
    const s = this.s;
    if (t < 0) { this.tileInfo.hidden = true; return; }
    this.tileInfo.hidden = false;
    if (!s.explored[t]) { this.tileInfo.replaceChildren(h('b', {}, 'Unexplored')); return; }
    const d = this.tileDesc(t);
    this.tileInfo.replaceChildren(h('b', {}, d.name), yieldRow(tileYields(s, t)), d.notes.length ? h('p', {}, d.notes.join(' · ')) : '');
    const a = this.army();
    if (a && a.owner === 0 && !this.busy && t !== a.tile) {
      const p = findPath(s, a, t, true);
      const foe = p && ((armyAt(s, t)?.owner ?? 0) > 0 || (cityAt(s, t)?.owner ?? 0) > 0) && this.view.visible[t] === 1;
      this.view.showPath(a.tile, p ?? [], !!foe);
      if (p) {
        let mp = a.mp, turns = 0;
        for (const k of p) { if (mp <= 0) { turns++; mp = maxMp(a); } mp -= s.explored[k] ? stepCost(s, k, 0) : 1; }
        this.tileInfo.append(h('p', {}, foe ? 'Right-click to attack' : turns ? `${turns + 1} turns to march there` : 'In reach this turn'));
      }
    }
  }
  private drawMap(): void {
    const c = this.map.getContext('2d')!, s = this.s, g = gridOf(s), W = this.map.width, H = this.map.height, k = W / g.worldW, kz = H / g.worldH;
    c.fillStyle = '#b9a981';
    c.fillRect(0, 0, W, H);
    const w = Math.ceil(1.732 * k) + 0.6, hh = Math.ceil(1.5 * kz) + 0.6;
    for (let i = 0; i < g.size; i++) {
      if (!s.explored[i]) continue;
      const t = s.tiles[i], f = tileFaction(s, i);
      c.fillStyle = f >= 0 ? hex(civOf(s, f).color) : t.t === 'ocean' || t.t === 'coast' ? '#35637a' : t.mountain ? '#6c675f' : hex(TERRAIN[t.t].color);
      c.globalAlpha = 1;
      c.fillRect((g.cx[i] - 0.87) * k, (g.cz[i] - 0.75) * kz, w, hh);
      if (f >= 0) { c.globalAlpha = 0.35; c.fillStyle = hex(TERRAIN[t.t].color); c.fillRect((g.cx[i] - 0.87) * k, (g.cz[i] - 0.75) * kz, w, hh); c.globalAlpha = 1; }
    }
    for (const x of s.cities) if (s.explored[x.tile]) { c.fillStyle = '#fff'; c.fillRect(g.cx[x.tile] * k - 2.5, g.cz[x.tile] * kz - 2.5, 5, 5); }
    for (const a of s.armies) if (this.view.visible[a.tile] && a.kind === 'army') { c.fillStyle = a.owner === 0 ? '#fff6c9' : atWar(s, 0, a.owner) ? '#ff4b36' : '#222'; c.beginPath(); c.arc(g.cx[a.tile] * k, g.cz[a.tile] * kz, 2.2, 0, 7); c.fill(); }
    const t = this.view.rig.target, v = this.view.rig.dist * 0.42;
    c.strokeStyle = '#fff';
    c.strokeRect((t.x - v * 1.3) * k, (t.z - v) * kz, v * 2.6 * k, v * 2 * kz);
  }

  update(dt: number): void {
    this.view.update(dt);
    this.mapT += dt;
    if (this.mapT > 0.25) { this.mapT = 0; this.drawMap(); }
  }
  resize(w: number, hh: number): void { this.view.rig.resize(w, hh); }
  dispose(): void {
    for (const f of this.off) f();
    clearTips();
    this.root.remove();
    this.view.dispose();
  }
}
