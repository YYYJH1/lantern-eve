import type { Locator } from "@playwright/test";

/**
 * The things that lie on each other, by name, two to a line: a word that covers another takes its clicks, and one that covers a sentence hides it.
 * What is inside something else is not over it, and neither is what touches it by a pixel. A phrase that runs on to a second line is looked at line by line,
 * and only as much of it as is on show: what has been turned out of a paper that scrolls lies on nothing.
 */
export const covered = (things: Locator): Promise<string[]> =>
  things.evaluateAll(async (els) => {
    if (els.length === 0) return [];
    // The browser works out how much of each is on show, inside the papers it is in and the window.
    const shown = await new Promise<Map<Element, DOMRectReadOnly>>((done) => {
      const parts = new Map<Element, DOMRectReadOnly>();
      const watch = new IntersectionObserver((entries) => {
        for (const entry of entries) parts.set(entry.target, entry.intersectionRect);
        if (parts.size < new Set(els).size) return;
        watch.disconnect();
        done(parts);
      });
      for (const el of els) watch.observe(el);
    });
    const seen = els.flatMap((el) => {
      const part = shown.get(el)!;
      const boxes = [...el.getClientRects()]
        .map((box) => ({ left: Math.max(box.left, part.left), top: Math.max(box.top, part.top), right: Math.min(box.right, part.right), bottom: Math.min(box.bottom, part.bottom) }))
        .filter((box) => box.right - box.left > 2 && box.bottom - box.top > 2);
      return boxes.length === 0 || !el.checkVisibility() ? [] : [{ el, boxes, name: el.getAttribute("data-testid") ?? `"${(el.textContent ?? "").trim().slice(0, 24)}"` }];
    });
    return seen.flatMap((a, i) =>
      seen
        .slice(i + 1)
        .filter((b) => !a.el.contains(b.el) && !b.el.contains(a.el) && a.boxes.some((p) => b.boxes.some((q) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1)))
        .map((b) => `${a.name} and ${b.name}`),
    );
  });
