import { UNITS } from '../data/units';

const P: Record<string, string> = {
  gold: '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><circle cx="12" cy="12" r="5.4" fill="none" stroke="#0005" stroke-width="1.6"/>',
  sci: '<path d="M9 3h6v2h-1v5l5.2 8.4A1.8 1.8 0 0 1 17.7 21H6.3a1.8 1.8 0 0 1-1.5-2.6L10 10V5H9z" fill="currentColor"/>',
  food: '<path d="M12 22V9M12 9c0-3 0-5 0-7 2.600 2 2.600 5 0 7zM12 13c2-3.500 4.500-4 6.500-3.800C18 12 15.500 14 12 14zM12 13c-2-3.500-4.500-4-6.500-3.800C6 12 8.500 14 12 14zM12 18c2-3.500 4.500-4 6.500-3.800C18 17 15.500 19 12 19zM12 18c-2-3.500-4.500-4-6.500-3.800C6 17 8.500 19 12 19z" fill="currentColor" stroke="currentColor" stroke-width="1.2"/>',
  prod: '<path d="M4 6h12l4 3.500-4 2.500H12v9H8.500v-9H4z" fill="currentColor"/>',
  culture:
    '<path d="M4 9 12 3l8 6v2H4zM5.500 12h2.500v6H5.500zM10.800 12h2.500v6h-2.500zM16 12h2.500v6H16zM4 19h16v2H4z" fill="currentColor"/>',
  pop: '<circle cx="12" cy="7.500" r="4" fill="currentColor"/><path d="M4 21c0-5 3.500-8 8-8s8 3 8 8z" fill="currentColor"/>',
  infantry:
    '<path d="M18.500 2.500 21 5 10.500 15.500l1.800 1.800-1.700 1.700-2.300-2.300L5 20l-2-2 3.300-3.300L4 12.400l1.700-1.700 1.800 1.800z" fill="currentColor"/>',
  spear:
    '<path d="M15.500 2.500 21.500 2.500 21.500 8.500 17.800 7.700 4.500 21 3 19.500 16.300 6.200z" fill="currentColor"/>',
  missile:
    '<path d="M5 3c9 1 15 7 16 16l-2.200.2C17.800 11.500 12.500 6.200 4.800 5.200zM3 21l1-5 1.500 1.500L14 9l1 1-8.500 8.500L8 20z" fill="currentColor"/>',
  cavalry:
    '<path d="M7 21c0-4 .5-6 3-8.500-2 .6-3.700 1.500-5 2.200L3 12c2-4.500 5-7.500 9-8.500V1.500l2.500 2C19 5 21 9 21 14c0 3-.5 5-1.500 7z" fill="currentColor"/>',
  siege:
    '<circle cx="7" cy="18" r="3" fill="currentColor"/><circle cx="17.500" cy="18" r="3" fill="currentColor"/><path d="M3 13h18v2H3zM10 13 18 3.500l1.800 1.500L13 13z" fill="currentColor"/><circle cx="19" cy="4" r="2.400" fill="currentColor"/>',
  general:
    '<path d="M12 2l2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.200 5.900 20.600l1.400-6.800L2.200 9.100l6.900-.8z" fill="currentColor"/>',
  settler:
    '<path d="M3 17V9.500C3 6 6 4.500 9.500 4.500S16 6 16 9.500V13h5v4z" fill="currentColor"/><circle cx="7" cy="18.500" r="2.600" fill="currentColor"/><circle cx="16.500" cy="18.500" r="2.600" fill="currentColor"/>',
  scout:
    '<path d="M12 5C6.500 5 2.800 9 1.500 12c1.300 3 5 7 10.500 7s9.200-4 10.500-7C21.200 9 17.500 5 12 5zm0 11.500a4.500 4.500 0 1 1 0-9 4.500 4.500 0 0 1 0 9z" fill="currentColor"/><circle cx="12" cy="12" r="2.200" fill="currentColor"/>',
  building: '<path d="M4 21V9l8-6 8 6v12h-6v-6h-4v6z" fill="currentColor"/>',
  wall: '<path d="M3 21V6h3.500v3H10V6h4v3h3.500V6H21v15h-6v-4a3 3 0 0 0-6 0v4z" fill="currentColor"/>',
  move: '<path d="M12 2l4 4h-2.800v4.800H18V8l4 4-4 4v-2.800h-4.800V18H16l-4 4-4-4h2.800v-4.800H6V16l-4-4 4-4v2.800h4.800V6H8z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>',
  play: '<path d="M6 3.500 20 12 6 20.500z" fill="currentColor"/>',
  fast: '<path d="M3 4.500 12 12 3 19.500zM12 4.500 21 12l-9 7.500z" fill="currentColor"/>',
  halt: '<path d="M8 2.500h8L21.500 8v8L16 21.500H8L2.500 16V8z" fill="currentColor"/>',
  run: '<path d="M3 6h9v2H3zM1.500 11h9v2h-9zM3 16h9v2H3zM13 4l8.500 8L13 20z" fill="currentColor"/>',
  shield:
    '<path d="M12 2l8.500 3v6.500c0 5-3.500 8.700-8.500 10.500-5-1.800-8.500-5.500-8.500-10.500V5z" fill="currentColor"/>',
  armour:
    '<path d="M7 2.500 9.500 5h5L17 2.500l4.500 3-1.800 5.500-2.200-.8V21h-11V10.200l-2.200.8L2.500 5.500z" fill="currentColor"/>',
  fire: '<path d="M12 1.500c1 4 6.500 6.500 6.500 12.500a6.500 6.500 0 0 1-13 0c0-2.500 1.200-4 2.500-5.500.3 1.600 1 2.500 2 3C10 8 10.500 4.500 12 1.500z" fill="currentColor"/>',
  loose:
    '<g fill="currentColor"><circle cx="5" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="17" r="2"/><circle cx="12" cy="17" r="2"/><circle cx="19" cy="17" r="2"/></g>',
  wedge: '<path d="M12 3 21 20l-9-4.500L3 20z" fill="currentColor"/>',
  horn: '<path d="M21 3v12c-4-1-6.500-2.500-9-2.500-2 0-3 .8-3 2.500 0 1.500 1 2.200 2.500 2.200v2.300C6.500 19.500 5 17.500 5 15c0-1 .2-1.800.6-2.500L2 11V7.500L9 9c5 0 8-2 12-6z" fill="currentColor"/>',
  flag: '<path d="M5 2h2v20H5zM8 3.500h12l-3 4 3 4H8z" fill="currentColor"/>',
  star: '<path d="M12 3l2.600 5.700 6.200.7-4.600 4.200 1.300 6.100L12 16.600l-5.500 3.100 1.300-6.100L3.200 9.400l6.200-.7z" fill="currentColor"/>',
  menu: '<path d="M3 5h18v2.500H3zM3 10.700h18v2.500H3zM3 16.500h18V19H3z" fill="currentColor"/>',
  close:
    '<path d="M5.500 3.500 12 10l6.500-6.500 2 2L14 12l6.500 6.500-2 2L12 14l-6.500 6.500-2-2L10 12 3.500 5.500z" fill="currentColor"/>',
  scroll:
    '<path d="M6 3h12a3 3 0 0 1 3 3v2h-4v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-1h3V6a3 3 0 0 1 1-3zm2 5v1.800h6V8zm0 4v1.800h6V12z" fill="currentColor"/>',
  handshake:
    '<path d="M2 7l4-2 6 2 6-2 4 2v9l-3 1-6 4.500L5 17l-3-1zm9 2.500-3 3 1.500 1.500L13 12l4.500 4 1-1V9.500z" fill="currentColor"/>',
  hourglass: '<path d="M5 2h14v3l-5 7 5 7v3H5v-3l5-7-5-7z" fill="currentColor"/>',
};
export const icon = (id: string, cls = ''): string =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[id] ?? P.star}</svg>`;
export const unitIcon = (type: string, cls = ''): string =>
  icon(
    type === 'general' || type === 'settler' || type === 'scout' ? type : (UNITS[type]?.cls ?? 'infantry'),
    cls,
  );
