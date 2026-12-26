/** The minimap. */

import { TERRAIN } from '../../data/terrain';
import { hex } from '../../ui/dom';
import { atWar, civOf, gridOf, tileFaction } from '../rules';
import type { CampaignUi } from './context';

export function drawMinimap(ui: CampaignUi, canvas: HTMLCanvasElement): void {
  const c = canvas.getContext('2d')!,
    s = ui.s,
    g = gridOf(s),
    W = canvas.width,
    H = canvas.height,
    k = W / g.worldW,
    kz = H / g.worldH;
  c.fillStyle = '#b9a981';
  c.fillRect(0, 0, W, H);
  const w = Math.ceil(1.732 * k) + 0.6,
    hh = Math.ceil(1.5 * kz) + 0.6;
  for (let i = 0; i < g.size; i++) {
    if (!s.explored[i]) continue;
    const t = s.tiles[i],
      f = tileFaction(s, i);
    c.fillStyle =
      f >= 0
        ? hex(civOf(s, f).color)
        : t.t === 'ocean' || t.t === 'coast'
          ? '#35637a'
          : t.mountain
            ? '#6c675f'
            : hex(TERRAIN[t.t].color);
    c.globalAlpha = 1;
    c.fillRect((g.cx[i] - 0.87) * k, (g.cz[i] - 0.75) * kz, w, hh);
    if (f >= 0) {
      c.globalAlpha = 0.35;
      c.fillStyle = hex(TERRAIN[t.t].color);
      c.fillRect((g.cx[i] - 0.87) * k, (g.cz[i] - 0.75) * kz, w, hh);
      c.globalAlpha = 1;
    }
  }
  for (const x of s.cities)
    if (s.explored[x.tile]) {
      c.fillStyle = '#fff';
      c.fillRect(g.cx[x.tile] * k - 2.5, g.cz[x.tile] * kz - 2.5, 5, 5);
    }
  for (const a of s.armies)
    if (ui.view.visible[a.tile] && a.kind === 'army') {
      c.fillStyle = a.owner === 0 ? '#fff6c9' : atWar(s, 0, a.owner) ? '#ff4b36' : '#222';
      c.beginPath();
      c.arc(g.cx[a.tile] * k, g.cz[a.tile] * kz, 2.2, 0, 7);
      c.fill();
    }
  const t = ui.view.rig.target,
    v = ui.view.rig.dist * 0.42;
  c.strokeStyle = '#fff';
  c.strokeRect((t.x - v * 1.3) * k, (t.z - v) * kz, v * 2.6 * k, v * 2 * kz);
}
