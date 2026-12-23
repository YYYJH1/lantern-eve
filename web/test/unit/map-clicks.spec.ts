import { expect, test } from "@playwright/test";
import { isRefusal } from "../../src/page/client.ts";
import { type Left, leave, stillThere } from "../../src/page/map/pick.ts";
import { placeNameTag, placeTags } from "../../src/page/map/tag-layout.ts";
import { WHEEL_REST_MS, WheelRest } from "../../src/page/map/wheel-rest.ts";

// What can be decided about a click on the map without a browser, and what the page makes of a note of the host that says the core would not take
// what the player asked.

test.describe("a refusal", () => {
  test("is what the host says when the core would not take an input or a new game", () => {
    expect(isRefusal("input_refused")).toBe(true);
    expect(isRefusal("bad_game")).toBe(true);
  });

  test("is not any other note of the host, nor a failure that stops it", () => {
    for (const code of ["connection_lost", "server_model", "thinking", "host_error", "bad_message", "worker_error", "core_error", ""]) {
      expect(isRefusal(code), code).toBe(false);
    }
  });
});

test.describe("somebody who walks", () => {
  test("can still be picked where they were up to half a second ago", () => {
    const trail: Left[] = [];
    leave(trail, 10, 20, 100);
    leave(trail, 14, 20, 100.1);
    leave(trail, 18, 20, 100.3);
    // The place left last comes first, so that where two overlap the newer one is taken.
    expect(stillThere(trail, 100.3).map((p) => p.x)).toEqual([18, 14, 10]);
    expect(stillThere(trail, 100.55).map((p) => p.x)).toEqual([18, 14]);
    expect(stillThere(trail, 100.81)).toEqual([]);
  });

  test("leaves no memory behind them of what is too old", () => {
    const trail: Left[] = [];
    for (let i = 0; i < 100; i++) leave(trail, i, 0, i / 10);
    // Each step is a tenth of a second: half a second back is five steps and the newest.
    expect(trail.length).toBeLessThanOrEqual(7);
    expect(trail.at(-1)?.x).toBe(99);
  });
});

test.describe("the name tag under somebody's feet", () => {
  const at = { x: 200, y: 300, head: 250 };

  test("stands under the feet in the middle, where nothing hangs over the map", () => {
    expect(placeNameTag(at, 60, 28, 1280, 720, [])).toEqual({ x: 170, y: 307 });
    // A tag of a person at the edge of the view stays inside it.
    expect(placeNameTag({ x: 5, y: 300, head: 250 }, 60, 28, 1280, 720, [])).toEqual({ x: 4, y: 307 });
    expect(placeNameTag({ x: 1279, y: 716, head: 666 }, 60, 28, 1280, 720, [])).toEqual({ x: 1216, y: 688 });
  });

  test("goes to the side of a button that hangs where it would be", () => {
    const button = { x: 215, y: 305, w: 100, h: 30 };
    const spot = placeNameTag(at, 60, 28, 1280, 720, [button]);
    expect(spot.y).toBe(307);
    expect(spot.x + 60).toBeLessThanOrEqual(button.x);
    expect(spot.x + 60).toBeGreaterThanOrEqual(at.x);
  });

  test("stands over the head where the button leaves no room beside the feet", () => {
    const button = { x: 100, y: 300, w: 200, h: 40 };
    expect(placeNameTag(at, 60, 28, 1280, 720, [button])).toEqual({ x: 170, y: 250 - 7 - 28 });
  });

  test("goes under the button where the button is over both the head and the feet", () => {
    const button = { x: 100, y: 200, w: 200, h: 130 };
    expect(placeNameTag(at, 60, 28, 1280, 720, [button])).toEqual({ x: 170, y: 333 });
  });
});

test.describe("the tag over somebody's head, with a button that hangs over the map", () => {
  const want = { id: "a", x: 200, y: 300, w: 60, h: 18, foot: 345 };
  const spot = (button: { x: number; y: number; w: number; h: number }) => placeTags([want], 1280, 720, [], [], [button]).get("a");

  test("slides beside the button while it is still over the head", () => {
    expect(spot({ x: 215, y: 270, w: 100, h: 30 })).toEqual({ x: 152, y: 277, shown: true });
  });

  test("goes under the feet where the button hangs over the head", () => {
    expect(spot({ x: 150, y: 270, w: 100, h: 30 })).toEqual({ x: 170, y: 352, shown: true });
  });

  test("is left out where there is no room under the feet either", () => {
    expect(spot({ x: 150, y: 270, w: 100, h: 100 })?.shown).toBe(false);
  });
});

test.describe("the wheel over the map after a list", () => {
  /** A page with a list from x = 0 to 100, which can close. */
  const page = () => {
    const shut = { closed: false };
    const sheetAt = (x: number): boolean => !shut.closed && x <= 100;
    return { shut, rest: new WheelRest(sheetAt) };
  };

  test("rests for 600 ms after the list under the pointer has closed", () => {
    expect(WHEEL_REST_MS).toBe(600);
    const { shut, rest } = page();
    rest.pointer(50, 40, true, 1000);
    expect(rest.resting(1100)).toBe(false);
    shut.closed = true;
    expect(rest.resting(2000)).toBe(true);
    expect(rest.resting(2599)).toBe(true);
    expect(rest.resting(2600)).toBe(false);
  });

  test("counts from when the list is first seen gone, which a frame of the map sees", () => {
    const { shut, rest } = page();
    rest.pointer(50, 40, true, 1000);
    shut.closed = true;
    rest.look(1010);
    expect(rest.resting(1609)).toBe(true);
    expect(rest.resting(1610)).toBe(false);
  });

  test("rests when the list closes and the pointer moves a little before anyone looks", () => {
    const { shut, rest } = page();
    rest.pointer(50, 40, true, 1000);
    shut.closed = true;
    rest.pointer(52, 41, false, 1005);
    expect(rest.resting(1200)).toBe(true);
  });

  test("does not rest when the pointer goes from a list onto the map by itself", () => {
    const { rest } = page();
    rest.pointer(90, 40, true, 1000);
    rest.pointer(130, 40, false, 1100);
    expect(rest.resting(1101)).toBe(false);
  });

  test("rests after a list under the pointer has scrolled, and not after one elsewhere", () => {
    const { rest } = page();
    rest.pointer(50, 40, true, 1000);
    rest.scrolled(true, 1100);
    expect(rest.resting(1500)).toBe(true);
    expect(rest.resting(1700)).toBe(false);
    rest.scrolled(false, 2000);
    expect(rest.resting(2001)).toBe(false);
  });

  test("keeps resting while the list goes on scrolling, and after the pointer has left it", () => {
    const { rest } = page();
    rest.pointer(50, 40, true, 1000);
    rest.scrolled(true, 1000);
    rest.scrolled(true, 1400);
    rest.pointer(130, 40, false, 1450);
    expect(rest.resting(1999)).toBe(true);
    expect(rest.resting(2000)).toBe(false);
  });

  test("does not rest for a map that has seen no list", () => {
    const { rest } = page();
    rest.pointer(130, 40, false, 1000);
    rest.look(1001);
    expect(rest.resting(1002)).toBe(false);
  });
});
