/** Portraits for pages that show many of them: each is drawn once its place on the page comes into view. */

import { PortraitStudio } from '../gfx/portraits';
import { h } from './dom';
import { unitIcon } from './icons';

/** Kept here as well as in the studio, so a page that redraws itself shows known pictures without a flicker. */
const known = new Map<string, string>();

export class Pictures {
  private readonly studio = new PortraitStudio();
  private readonly waiting = new Map<Element, () => void>();
  private readonly watch = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      if (!isIntersecting) continue;
      this.watch.unobserve(target);
      this.waiting.get(target)?.();
      this.waiting.delete(target);
    }
  });

  /** The regiment's picture. Its class icon stands in until the picture is ready. */
  of(type: string, color: number): HTMLElement {
    const key = `${type}:${color}`,
      pic = h('span.fo-pic', { html: unitIcon(type) }),
      put = (url: string): void => {
        known.set(key, url);
        pic.replaceChildren(h('img', { src: url, alt: '' }));
      };
    const url = known.get(key);
    if (url) put(url);
    else {
      this.waiting.set(pic, () => this.studio.request(type, color, put));
      this.watch.observe(pic);
    }
    return pic;
  }
  /** Drop whatever is still waiting, before the page is drawn anew. */
  forget(): void {
    this.studio.cancel();
    this.watch.disconnect();
    this.waiting.clear();
  }
  dispose(): void {
    this.forget();
    this.studio.dispose();
  }
}
