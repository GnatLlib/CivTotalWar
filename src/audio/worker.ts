/** Draws recordings away from the page, so that the game never misses a frame for them. */

import { draw, type Key } from './draw';

const port = self as unknown as {
  onmessage: (e: MessageEvent<Key>) => void;
  postMessage(m: unknown, move: Transferable[]): void;
};
port.onmessage = ({ data }) => {
  const r = draw(data, Math.random);
  port.postMessage(
    r,
    r.channels.map((c) => c.buffer as ArrayBuffer),
  );
};
