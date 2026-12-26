import type * as THREE from 'three';
import { audio } from '../audio';
import type { BattleOutcome } from '../battle/types';
import { TECHS } from '../data/techs';
import { clearSave, save } from '../save';
import { clearTips, h } from '../ui/dom';
import { ask, modal, modalOpen } from '../ui/modal';
import { applyOutcome, autoResolve, buildSetup } from './encounter';
import {
  armiesOf,
  armyAt,
  armyById,
  atSea,
  atWar,
  canResearch,
  citiesOf,
  cityAt,
  cityById,
  cityReport,
  cityTiles,
  civOf,
  declareWar,
  detach,
  findPath,
  gridOf,
  isWater,
  marchTurns,
  orderMove,
  reachable,
  rejoin,
  rel,
  tileFaction,
  tileYields,
  visibleTiles,
} from './rules';
import { endTurn } from './turn';
import type { Army, Encounter, GameState, MoveResult } from './types';
import { openArmoury } from './ui/armoury';
import { armyPanel, found, rest } from './ui/army-panel';
import { autoReport, preBattle } from './ui/battle-dialogs';
import { cityPanel } from './ui/city-panel';
import type { CampaignHost, CampaignUi, Sel } from './ui/context';
import { met, scores } from './ui/diplomacy';
import { yieldRow } from './ui/format';
import { gameMenu } from './ui/game-menu';
import { renderAdvice, renderFeed, renderResearch, renderTop } from './ui/hud';
import { drawMinimap } from './ui/minimap';
import { noRoute, voyage } from './ui/sea';
import { techTree } from './ui/tech-tree';
import { tileDesc, tilePanel } from './ui/tile-panel';
import { CampaignView } from './view';

/** Campaign mode: map input, panels, dialogs and the turn loop. */
export class CampaignScreen implements CampaignUi {
  readonly view: CampaignView;
  private readonly root = h('div.camp-ui');
  private readonly top = h('header.topbar');
  readonly side = h('section.sidepanel.panel', { 'aria-live': 'polite' });
  private readonly feed = h('div.feed');
  private readonly research = h('button.research.panel');
  private readonly tileInfo = h('div.tileinfo.panel', { hidden: true });
  private readonly map = h('canvas.minimap', { width: 230, height: 150 });
  private readonly endBtn = h('button.endturn');
  private readonly advice = h('div.advice.panel');
  private readonly status = h('div.status', { role: 'status' });
  private sel: Sel = null;
  readonly picked = new Set<number>();
  private hover = -1;
  busy = false;
  tab: 'unit' | 'building' = 'unit';
  showOlder = false;
  private mapT = 0;
  private logSeen = 0;
  adviceOff = localStorage.getItem('hexarch.advice') === 'off';
  private readonly off: (() => void)[] = [];
  over = false;

  constructor(
    readonly s: GameState,
    private readonly canvas: HTMLElement,
    readonly host: CampaignHost,
  ) {
    this.view = new CampaignView(s, canvas, (kind, id, button) => this.label(kind, id, button));
    this.root.append(
      this.top,
      this.research,
      this.advice,
      this.feed,
      this.side,
      h('div.corner', {}, this.tileInfo, h('div.map-wrap.panel', {}, this.map)),
      h('div.endwrap', {}, this.status, this.endBtn),
    );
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
  get scene(): THREE.Scene {
    return this.view.scene;
  }
  get camera(): THREE.Camera {
    return this.view.rig.camera;
  }
  get me() {
    return this.s.factions[0];
  }

  // ---------- selection ----------

  select(sel: Sel, focus = false): void {
    this.sel = sel;
    this.picked.clear();
    const tile = !sel
      ? -1
      : sel.kind === 'army'
        ? armyById(this.s, sel.id)!.tile
        : sel.kind === 'city'
          ? cityById(this.s, sel.id)!.tile
          : -1;
    this.view.selected = sel && sel.kind !== 'tile' ? sel.id : 0;
    if (focus && tile >= 0) this.view.focus(tile);
    this.refresh();
  }
  private army(): Army | null {
    const a = this.sel?.kind === 'army' ? armyById(this.s, this.sel.id) : null;
    return a ?? null;
  }
  private label(kind: 'city' | 'army', id: number, button: number): void {
    if (this.busy || modalOpen()) return;
    const tile = kind === 'city' ? cityById(this.s, id)!.tile : armyById(this.s, id)!.tile;
    if (button === 2) {
      void this.order(tile);
      return;
    }
    audio.play('click');
    this.select({ kind, id });
  }
  private clickTile(t: number): void {
    const s = this.s;
    if (t < 0 || !s.explored[t]) {
      this.select(null);
      return;
    }
    const vis = this.view.visible[t] === 1;
    const things: Sel[] = [];
    const c = cityAt(s, t);
    if (c) things.push({ kind: 'city', id: c.id });
    if (vis)
      for (const a of s.armies.filter((x) => x.tile === t && (x.owner === 0 || !c)))
        things.push({ kind: 'army', id: a.id });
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
    const owner =
      cityAt(s, dest)?.owner ??
      (vis ? s.armies.find((x) => x.tile === dest)?.owner : undefined) ??
      (s.explored[dest] ? tileFaction(s, dest) : -1);
    // The sea is open to everyone, and nobody fights on it.
    const sea = s.explored[dest] === 1 && isWater(s.tiles[dest]);
    if (a.kind === 'army' && !sea && owner > 0 && owner !== s.raiders && !atWar(s, 0, owner)) {
      const civ = civOf(s, owner);
      if (
        !(await ask(
          `Declare war on ${civ.name}?`,
          `${civ.name} has closed its borders to your armies. Entering means war${rel(s, 0, owner).trade ? ' and ends your trade pact' : ''}.`,
          'Declare war',
          'Stay at peace',
          true,
        ))
      )
        return;
      declareWar(s, 0, owner);
      audio.play('war');
      this.refresh();
    }
    let parent: Army | null = null;
    if (a.kind === 'army' && this.picked.size && this.picked.size < a.regs.length) {
      const b = detach(s, a, [...this.picked]);
      if (b) {
        parent = a;
        a = b;
      }
    }
    const before = a.tile,
      r = orderMove(s, a, dest, true);
    if (!r) {
      if (parent) rejoin(s, a, parent);
      this.toast(noRoute(s, a, dest, vis));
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
    if (parent) {
      this.sel = { kind: 'army', id: a.id };
      this.view.selected = a.id;
      this.picked.clear();
    }
    audio.play('march');
    await this.finishMove(a, before, r);
    if (parent && s.armies.includes(parent) && s.armies.includes(a) && a.tile === parent.tile)
      rejoin(s, a, parent);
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
    const s = this.s,
      setup = buildSetup(s, e);
    if (setup.player === -1) {
      applyOutcome(s, e, setup, autoResolve(s, setup));
      return;
    }
    if (!setup.sides[1].units.length) {
      applyOutcome(s, e, setup, {
        winner: 0,
        men: Object.fromEntries(setup.sides[0].units.map((u) => [u.regId, u.men])),
        kills: [0, 0],
        losses: [0, 0],
        generalDead: [false, false],
        auto: true,
      });
      this.view.refresh();
      return;
    }
    this.view.focus(e.tile, 10);
    const choice = await preBattle(this, setup, atSea(s, armyById(s, e.attacker)!));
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
    if (o.auto) await autoReport(this, setup, o);
  }

  // ---------- turn ----------

  private needs(): { text: string; go: () => void } | null {
    const s = this.s,
      me = this.me;
    if (citiesOf(s, 0).length && !me.research && TECHS.some((t) => canResearch(me, t.id)))
      return { text: 'Choose research', go: () => techTree(this) };
    const c = citiesOf(s, 0).find((x) => !x.queue.length);
    if (c) return { text: 'Choose production', go: () => this.select({ kind: 'city', id: c.id }, true) };
    const a = this.idle()[0];
    if (a)
      return {
        text:
          a.kind === 'settler'
            ? 'Move settlers'
            : a.kind === 'scout'
              ? 'Move scouts'
              : atSea(s, a)
                ? 'Move a fleet'
                : 'Move an army',
        go: () => this.select({ kind: 'army', id: a.id }, true),
      };
    return null;
  }
  idle(): Army[] {
    return armiesOf(this.s, 0).filter(
      (a) => a.mp > 0 && !a.resting && !a.path.length && !(a.kind === 'army' && cityAt(this.s, a.tile)),
    );
  }
  next(): void {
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
    const s = this.s,
      from = this.logSeen;
    await endTurn(s, {
      move: async (a, _f, r) => {
        this.view.visible = visibleTiles(s, 0);
        this.status.textContent =
          `${civOf(s, a.owner).name} ${a.owner === 0 ? 'is' : 'are'} on the move`.replace(
            /^(\w+) are/,
            '$1 is',
          );
        await this.view.walk(a, r.steps, a.owner === 0 ? 7 : 9);
      },
      fight: async (e) => {
        this.view.refresh();
        await this.fight(e);
        this.view.refresh();
      },
      peaceOffer: (f) =>
        ask(
          `${civOf(s, f).leader} of ${civOf(s, f).name} offers peace`,
          'They ask to end the war and restore the old borders.',
          'Accept peace',
          'Fight on',
        ),
    });
    this.status.textContent = '';
    this.root.classList.remove('waiting');
    this.endBtn.disabled = false;
    this.busy = false;
    this.logSeen = Math.min(from, s.log.length);
    if (!save('auto', s) && s.turn % 10 === 0)
      this.toast('Autosave failed: browser storage is full or blocked.');
    this.view.refresh();
    this.refresh();
    if (
      s.factions.some(
        (f) =>
          f.id && f.alive && atWar(s, 0, f.id) && rel(s, 0, f.id).since === s.turn - 1 && f.id !== s.raiders,
      )
    )
      audio.play('war', 0.8);
    this.checkEnd();
  }
  private checkEnd(): void {
    const w = this.s.winner;
    if (!w || this.over) return;
    this.over = true;
    clearSave('auto');
    const won = w.faction === 0,
      civ = civOf(this.s, w.faction);
    audio.play(won ? 'win' : 'lose');
    const how = {
      conquest: won ? 'Every rival capital answers to you.' : 'Your people have lost their last city.',
      scholarship: `${civ.name} completes the Enlightenment.`,
      score: `${this.s.maxTurns} turns have passed. ${civ.name} leads the known world.`,
    }[w.how];
    modal({
      title: won ? 'You have won' : `${civ.name} wins`,
      body: [h('p', {}, how), scores(this)],
      actions: [{ label: 'Main menu', primary: true, run: () => this.host.quit() }],
    });
  }

  // ---------- panels ----------

  refresh(): void {
    if (this.sel?.kind === 'army' && !armyById(this.s, this.sel.id)) this.sel = null;
    if (this.sel?.kind === 'city' && !cityById(this.s, this.sel.id)) this.sel = null;
    this.view.selected = this.sel && this.sel.kind !== 'tile' ? this.sel.id : 0;
    for (const f of this.s.factions) if (f.id && f.id !== this.s.raiders && f.alive) met(this, f.id);
    clearTips();
    renderTop(this, this.top);
    renderResearch(this, this.research);
    this.renderSide();
    renderFeed(this, this.feed, this.logSeen);
    this.renderEnd();
    renderAdvice(this, this.advice);
    this.overlays();
    // What the pointer rests on may mean something else now.
    this.hover = -1;
    drawMinimap(this, this.map);
  }
  overlays(): void {
    const a = this.army(),
      c = this.sel?.kind === 'city' ? cityById(this.s, this.sel.id) : null;
    this.view.clearOverlays();
    if (this.busy) return;
    if (a && a.owner === 0) {
      const r = reachable(this.s, a);
      this.view.showReach(r.move, r.attack, atSea(this.s, a));
      if (a.path.length) this.view.showPath(a.tile, a.path, false);
    } else if (c && c.owner === 0) this.view.showWorked(cityTiles(this.s, c), cityReport(this.s, c).worked);
  }
  private renderEnd(): void {
    const n = this.needs();
    this.endBtn.onclick = () => {
      if (this.busy) return;
      audio.play('click');
      if (n) n.go();
      else void this.end();
    };
    this.endBtn.classList.toggle('need', !!n);
    this.endBtn.replaceChildren(
      h('b', {}, n ? n.text : 'End turn'),
      h('small', {}, n ? 'Shift+Enter ends the turn anyway' : 'Enter'),
    );
  }

  renderSide(): void {
    const p = this.side,
      sel = this.sel;
    const keep = p.dataset.for === `${sel?.kind}${sel?.id}` ? p.scrollTop : 0;
    p.dataset.for = `${sel?.kind}${sel?.id}`;
    p.hidden = !sel;
    this.root.classList.toggle('has-side', !!sel);
    if (!sel) return;
    if (sel.kind === 'army') armyPanel(this, armyById(this.s, sel.id)!);
    else if (sel.kind === 'city') cityPanel(this, cityById(this.s, sel.id)!);
    else tilePanel(this, sel.id);
    p.scrollTop = keep;
  }

  // ---------- dialogs ----------

  toast(t: string): void {
    const e = h('div.toast', { role: 'status' }, t);
    // Before the dialogs: an open one tells by its place in the page that it is on top.
    document.getElementById('ui')!.prepend(e);
    setTimeout(() => e.remove(), 3600);
  }

  // ---------- map input ----------

  private bind(): void {
    const on = <K extends keyof WindowEventMap>(
      t: EventTarget,
      k: K,
      f: (e: WindowEventMap[K]) => void,
    ): void => {
      t.addEventListener(k, f as EventListener);
      this.off.push(() => t.removeEventListener(k, f as EventListener));
    };
    // An open tooltip would keep a dialog from hearing Escape and Tab. This listener comes before the dialogs'.
    window.addEventListener('keydown', clearTips, true);
    this.off.push(() => window.removeEventListener('keydown', clearTips, true));
    let down: { x: number; y: number; b: number } | null = null;
    on(this.canvas, 'contextmenu', (e) => e.preventDefault());
    on(this.canvas, 'pointerdown', (e) => {
      if (!this.root.hidden) down = { x: e.clientX, y: e.clientY, b: e.button };
    });
    on(window, 'pointerup', (e) => {
      if (!down || this.root.hidden) return;
      const d = down;
      down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || this.busy || modalOpen()) return;
      const t = this.view.pickTile(e.clientX, e.clientY);
      if (d.b === 0) this.clickTile(t);
      if (d.b === 2) void this.order(t);
    });
    on(this.canvas, 'pointermove', (e) => {
      if (!this.root.hidden) this.hovered(this.view.pickTile(e.clientX, e.clientY));
    });
    on(this.map, 'pointerdown', (e) => {
      const r = this.map.getBoundingClientRect(),
        g = gridOf(this.s);
      this.view.rig.look(
        ((e.clientX - r.left) / r.width) * g.worldW,
        ((e.clientY - r.top) / r.height) * g.worldH,
      );
    });
    on(window, 'keydown', (e) => {
      if (
        this.root.hidden ||
        this.busy ||
        modalOpen() ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target as HTMLElement).tagName === 'INPUT'
      )
        return;
      const a = this.army(),
        mine = a && a.owner === 0 ? a : null;
      switch (e.code) {
        case 'Enter':
        case 'NumpadEnter':
          e.preventDefault();
          if (e.shiftKey) void this.end();
          else {
            const n = this.needs();
            if (n) n.go();
            else void this.end();
          }
          break;
        case 'Tab':
        case 'KeyN':
          e.preventDefault();
          this.next();
          break;
        case 'Space':
          e.preventDefault();
          if (mine) rest(this, mine);
          break;
        case 'KeyB':
          if (mine?.kind === 'settler') found(this, mine);
          break;
        case 'KeyX':
          if (mine) {
            mine.path = [];
            this.refresh();
          }
          break;
        case 'KeyC': {
          const c = mine && cityAt(this.s, mine.tile);
          if (c) this.select({ kind: 'city', id: c.id });
          break;
        }
        case 'KeyR': {
          // From the city panel it serves the garrison.
          const c = this.sel?.kind === 'city' ? cityById(this.s, this.sel.id) : null,
            host = mine ?? (c?.owner === 0 ? armyAt(this.s, c.tile) : null);
          if (host?.kind === 'army') openArmoury(this, host);
          break;
        }
        case 'KeyT':
          techTree(this);
          break;
        case 'KeyG':
          this.view.toggleGrid();
          break;
        case 'Escape':
          if (this.sel) this.select(null);
          else gameMenu(this);
          break;
      }
    });
  }
  private hovered(t: number): void {
    if (t === this.hover) return;
    this.hover = t;
    this.view.setHover(t);
    const s = this.s;
    if (t < 0) {
      this.tileInfo.hidden = true;
      return;
    }
    this.tileInfo.hidden = false;
    if (!s.explored[t]) {
      this.tileInfo.replaceChildren(h('b', {}, 'Unexplored'));
      return;
    }
    const d = tileDesc(this, t);
    this.tileInfo.replaceChildren(
      h('b', {}, d.name),
      yieldRow(tileYields(s, t)),
      d.notes.length ? h('p', {}, d.notes.join(' · ')) : '',
    );
    const a = this.army();
    if (a && a.owner === 0 && !this.busy && t !== a.tile) {
      const p = findPath(s, a, t, true);
      const foe =
        p && ((armyAt(s, t)?.owner ?? 0) > 0 || (cityAt(s, t)?.owner ?? 0) > 0) && this.view.visible[t] === 1;
      this.view.showPath(a.tile, p ?? [], !!foe);
      if (p) {
        const turns = marchTurns(s, a, p),
          by = voyage(s, a, p),
          from = p.length > 1 ? p[p.length - 2] : a.tile;
        this.tileInfo.append(
          h(
            'p',
            {},
            foe
              ? `Right-click to attack${s.explored[from] && isWater(s.tiles[from]) ? ' from the sea, at a disadvantage' : ''}`
              : `${turns > 1 ? `${turns} turns to get there` : 'In reach this turn'}${by ? ` · ${by}` : ''}`,
          ),
        );
      } else this.tileInfo.append(h('p', {}, noRoute(s, a, t, this.view.visible[t] === 1)));
    }
  }

  update(dt: number): void {
    this.view.update(dt);
    this.mapT += dt;
    if (this.mapT > 0.25) {
      this.mapT = 0;
      drawMinimap(this, this.map);
    }
  }
  resize(w: number, hh: number): void {
    this.view.rig.resize(w, hh);
  }
  dispose(): void {
    for (const f of this.off) f();
    clearTips();
    this.root.remove();
    this.view.dispose();
  }
}
