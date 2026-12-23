import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { askedSave, saveToContinue, withoutAsked } from "../../src/page/autosave.ts";
import { byNewest, continueLink, isNewestOfAll, oldSaveOf, othersOf, watchLink } from "../../src/page/old-saves.ts";
import { addressOf, fetchVersions, readVersions } from "../../src/page/versions.ts";
import type { SaveMeta } from "../../src/shared/protocol.ts";
import { type GameVersion, isLater, sameVersion, seriesOf, versionOfHeader, versionOfReady } from "../../src/shared/version.ts";
import { VirtualHost } from "../support/virtual-env.ts";

// A save opens in the version of the game that made it. These are the rules for that: which version a save is of, which saves a page takes for its
// own, where the site keeps the versions before and which address a save gets, and the script that puts the site together with them.

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../scripts/assemble-site.mjs");
const CONTENT = "b".repeat(64);
const OWN: GameVersion = { core: "0.3.0", content: CONTENT };

test.describe("the version that made a save", () => {
  test("is the same for the same content and the same first two numbers, whatever the third", () => {
    expect(sameVersion(OWN, { core: "0.3.2", content: CONTENT })).toBe(true);
    for (const other of [
      { core: "0.4.0", content: CONTENT },
      { core: "1.3.0", content: CONTENT },
      { core: "0.30.0", content: CONTENT },
      { core: "0.3.0", content: "d".repeat(64) },
    ]) {
      expect(sameVersion(OWN, other), JSON.stringify(other)).toBe(false);
    }
    expect(sameVersion(undefined, OWN)).toBe(false);
    expect(sameVersion(OWN, null)).toBe(false);
    // A version that does not begin with two numbers is the same as itself only.
    expect(seriesOf("fake-1")).toBe("fake-1");
    expect(sameVersion({ core: "fake-1", content: "x" }, { core: "fake-1", content: "x" })).toBe(true);
    expect(sameVersion({ core: "fake-1", content: "x" }, { core: "fake-2", content: "x" })).toBe(false);
  });

  test("is later only for a higher first or second number", () => {
    const later = (core: string): boolean => isLater({ core, content: CONTENT }, OWN);
    expect(["0.4.0", "0.10.0", "1.0.0"].map(later)).toEqual([true, true, true]);
    expect(["0.3.0", "0.3.9", "0.2.0", "0.1.9", "fake-1"].map(later)).toEqual([false, false, false, false, false]);
  });

  test("is read from the header of a replay and from the ready message of a host", () => {
    expect(versionOfHeader({ core_version: "0.2.0", content_hash: "abc", seed: 1 })).toEqual({ core: "0.2.0", content: "abc" });
    for (const header of [null, undefined, 3, "x", {}, { core_version: "0.2.0" }, { content_hash: "abc" }, { core_version: "", content_hash: "abc" }, { core_version: 2, content_hash: "abc" }]) {
      expect(versionOfHeader(header), JSON.stringify(header)).toBeNull();
    }
    expect(versionOfReady({ coreVersion: "0.3.0", content: "abc" })).toEqual({ core: "0.3.0", content: "abc" });
    expect(versionOfReady({ coreVersion: "0.3.0" })).toBeNull();
    expect(versionOfReady(null)).toBeNull();
  });
});

test.describe("the host's saves", () => {
  test("say which version made them, and the list has the saves of this version only", async () => {
    const host = new VirtualHost();
    host.runtime.start(42, "m0", false);
    host.advance(300);
    const saved = await host.call({ type: "call", reqId: 1, call: { op: "save", name: "mine" } });
    expect(saved).toMatchObject({ ok: true, result: { name: "mine", made: { core: "fake-1", content: "fakehash" } } });
    // What another version left in the same store, and a record that says nothing of its version, are not among them.
    const meta = { savedAt: "2026-11-01T00:00:00.000Z", tick: 0, hash: "" };
    host.saves.rows.set(7, { meta: { ...meta, id: 7, name: "other content", made: { core: "fake-1", content: "another" } }, replay: {} });
    host.saves.rows.set(8, { meta: { ...meta, id: 8, name: "other core", made: { core: "fake-2", content: "fakehash" } }, replay: {} });
    host.saves.rows.set(9, { meta: { ...meta, id: 9, name: "no word of it" }, replay: {} });
    const list = await host.call({ type: "call", reqId: 2, call: { op: "list-saves" } });
    expect((list as { result: SaveMeta[] }).result.map((save) => save.name)).toEqual(["mine"]);
  });
});

test.describe("where an earlier version lives", () => {
  const good = { version: "0.2.0", content: CONTENT, path: "v0.2.0/" };
  const BASE = "https://example.com/lantern-eve/";

  test("is read from versions.json, entry by entry", () => {
    expect(readVersions({ versions: [good] })).toEqual([good]);
    // From the folder of a kept build the other builds are beside its own.
    expect(readVersions({ versions: [{ ...good, path: "../v0.2.0/" }] })).toEqual([{ ...good, path: "../v0.2.0/" }]);
    // An entry that is not whole does not take the whole ones with it.
    expect(readVersions({ versions: [{}, good, null] })).toEqual([good]);
  });

  test("is nothing where the file is missing or is not what it should be", () => {
    for (const data of [null, undefined, 1, "versions", [], [good], {}, { versions: null }, { versions: "v0.2.0/" }, { versions: {} }]) {
      expect(readVersions(data), JSON.stringify(data)).toEqual([]);
    }
    for (const entry of [
      3,
      "v0.2.0/",
      { content: CONTENT, path: "v0.2.0/" },
      { version: "0.2.0", path: "v0.2.0/" },
      { version: "0.2.0", content: CONTENT },
      { version: 0.2, content: CONTENT, path: "v0.2.0/" },
      { version: "0.2.0", content: "", path: "v0.2.0/" },
    ]) {
      expect(readVersions({ versions: [entry] }), JSON.stringify(entry)).toEqual([]);
    }
  });

  test("is never an address that leaves the site", () => {
    for (const bad of [
      "https://elsewhere.example/v1/",
      "//elsewhere.example/v1/",
      "/v0.2.0/",
      "../../v0.2.0/",
      "v0.2.0/../",
      "v0.2.0",
      "v0.2.0/index.html",
      "x0.2.0/",
      "./v0.2.0/",
      "v0.2.0/?x=1",
      "v0.2.0/#a",
      "v 0.2.0/",
      "v1/%2e%2e/",
      "javascript:alert(1)",
    ]) {
      expect(readVersions({ versions: [{ ...good, path: bad }] }), bad).toEqual([]);
    }
  });

  test("gives the address of a save by its content and the first two numbers of its version", () => {
    const kept = readVersions({
      versions: [{ version: "0.1.0", content: "a".repeat(64), path: "v0.1.0/" }, good, { version: "0.2.1", content: CONTENT, path: "v0.2.1/" }],
    });
    const at = (core: string, content = CONTENT): string | null => addressOf(kept, { core, content }, BASE);
    expect(at("0.2.0")).toBe(`${BASE}v0.2.0/`);
    expect(at("0.2.1")).toBe(`${BASE}v0.2.1/`);
    // A version that the site does not keep is opened by the last one of the same two numbers.
    expect(at("0.2.5")).toBe(`${BASE}v0.2.1/`);
    expect(at("0.1.0", "a".repeat(64))).toBe(`${BASE}v0.1.0/`);
    expect(at("0.1.0")).toBeNull();
    expect(at("0.4.0")).toBeNull();
    expect(addressOf([], OWN, BASE)).toBeNull();
    // A kept build's own versions.json names the others from beside it.
    const beside = readVersions({ versions: [{ version: "0.1.0", content: CONTENT, path: "../v0.1.0/" }] });
    expect(addressOf(beside, { core: "0.1.0", content: CONTENT }, `${BASE}v0.3.0/?load=3#x`)).toBe(`${BASE}v0.1.0/`);
  });

  test("is asked for once; a missing file is a site that keeps none, and no answer at all is not", async () => {
    const world = globalThis as unknown as { document?: unknown; fetch: unknown };
    const real = { document: world.document, fetch: world.fetch };
    const answers: Array<() => Promise<Response>> = [
      () => Promise.reject(new TypeError("no network")),
      () => Promise.resolve(new Response("busy", { status: 503 })),
      () => Promise.resolve(new Response("not found", { status: 404 })),
    ];
    const asked: string[] = [];
    world.document = { baseURI: `${BASE}?load=1` };
    world.fetch = (url: URL) => {
      asked.push(url.href);
      return (answers.shift() as () => Promise<Response>)();
    };
    try {
      expect(await fetchVersions()).toBeNull();
      expect(await fetchVersions()).toBeNull();
      expect(await fetchVersions()).toEqual([]);
      expect(await fetchVersions()).toEqual([]);
      expect(asked).toEqual([`${BASE}versions.json`, `${BASE}versions.json`, `${BASE}versions.json`]);
    } finally {
      Object.assign(world, real);
    }
  });

  test("is linked to as it is for a save of the versions before, and with ?load= for one of this store", () => {
    const address = `${BASE}v0.2.0/`;
    expect(continueLink(address, { store: "before", id: 4 })).toBe(address);
    expect(continueLink(address, { store: "shared", id: 4 })).toBe(`${address}?load=4`);
    expect(watchLink(address, { id: 4 })).toBe(`${address}#replay=save-4`);
  });
});

test.describe("the saves of other versions", () => {
  const record = (id: number, made?: GameVersion, savedAt = `2026-11-0${id}T00:00:00.000Z`) => ({ id, name: `save ${id}`, savedAt, tick: id * 10, hash: "", ...(made === undefined ? {} : { made }) });

  test("left in the store of this version are those of another, but not of a later one", () => {
    const records = [
      record(1, OWN),
      record(2, { core: "0.3.7", content: CONTENT }),
      record(3, { core: "0.2.0", content: CONTENT }),
      record(4, { core: "0.3.0", content: "d".repeat(64) }),
      record(5, { core: "0.4.0", content: CONTENT }),
      record(6),
      { id: 7, made: { core: "0.2.0", content: CONTENT } },
      null,
    ];
    const others = othersOf(records, OWN);
    expect(others.map((save) => save.id)).toEqual([3, 4]);
    expect(others[0]).toEqual({ store: "shared", id: 3, name: "save 3", savedAt: "2026-11-03T00:00:00.000Z", tick: 30, version: { core: "0.2.0", content: CONTENT } });
  });

  test("leave out a record that cannot be read", () => {
    expect(oldSaveOf(record(1), OWN, "before")).toMatchObject({ store: "before", id: 1, version: OWN });
    for (const bad of [null, 3, {}, { ...record(1), id: "1" }, { ...record(1), id: 1.5 }, { ...record(1), tick: undefined }, { ...record(1), name: 4 }, { ...record(1), savedAt: undefined }]) {
      expect(oldSaveOf(bad, OWN, "before"), JSON.stringify(bad)).toBeNull();
    }
    expect(oldSaveOf(record(1), null, "before")).toBeNull();
  });

  test("come newest first by the time they were saved, and one is offered only where it is newer than all of this version's", () => {
    const [first, second, third] = [record(1), record(2), record(3)];
    expect([first, third, second].sort(byNewest).map((save) => save.id)).toEqual([3, 2, 1]);
    // At the same moment the higher number comes first, and a time that cannot be read counts as the oldest.
    expect([record(1, undefined, ""), record(2, undefined, ""), record(3, undefined, "2026-01-01T00:00:00.000Z")].sort(byNewest).map((save) => save.id)).toEqual([3, 2, 1]);
    expect(isNewestOfAll(third, [first, second])).toBe(true);
    expect(isNewestOfAll(second, [first, third])).toBe(false);
    expect(isNewestOfAll(first, [])).toBe(true);
    expect(isNewestOfAll(first, [first])).toBe(false);
  });
});

test.describe("?load=", () => {
  test("picks the save it names among ours, else the newest, and can be taken out of the address", () => {
    const ours = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(askedSave("?load=2")).toBe(2);
    expect(askedSave("?lang=en&load=2")).toBe(2);
    for (const search of ["", "?load=", "?load=x", "?load=-1", "?load=1.5", "?load=12345678901234567890", "?loads=2"]) expect(askedSave(search), search).toBeNull();
    expect(saveToContinue(ours, 2)?.id).toBe(2);
    expect(saveToContinue(ours, 9)?.id).toBe(3);
    expect(saveToContinue(ours, null)?.id).toBe(3);
    expect(saveToContinue([], 2)).toBeNull();
    expect(withoutAsked("?load=2")).toBe("");
    expect(withoutAsked("?lang=en&load=2")).toBe("?lang=en");
    expect(withoutAsked("?lang=en")).toBe("?lang=en");
    expect(withoutAsked("")).toBe("");
  });
});

test.describe("the script that puts the site together", () => {
  /** A made-up build in `dir/name`: a page, and a core manifest that says the version where `made` is given, as a build of before does not. */
  function build(dir: string, name: string, made?: { version: string; content: string }): string {
    const root = path.join(dir, name);
    mkdirSync(path.join(root, "core"), { recursive: true });
    writeFileSync(path.join(root, "index.html"), `<!doctype html><title>${name}</title>\n`);
    writeFileSync(path.join(root, "core", "manifest.json"), JSON.stringify({ wheel: "x.whl", ...made }));
    return root;
  }
  const run = (...args: string[]): string => execFileSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  /** What the script says on its way out when it refuses. */
  function refusal(...args: string[]): string {
    try {
      run(...args);
    } catch (err) {
      return (err as { stderr: string }).stderr;
    }
    throw new Error("the script did not refuse");
  }
  const json = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

  test("copies the build, with an empty list, where no earlier build is kept", () => {
    const dir = test.info().outputPath();
    const dist = build(dir, "dist", { version: "0.3.0", content: CONTENT });
    mkdirSync(path.join(dir, "empty"));
    for (const [out, kept] of [
      ["no-kept", null],
      ["empty-kept", "empty"],
      ["missing-kept", "not-there"],
    ] as const) {
      const site = path.join(dir, out);
      run("--dist", dist, ...(kept === null ? [] : ["--kept", path.join(dir, kept)]), "--out", site);
      expect(json(path.join(site, "versions.json")), out).toEqual({ versions: [] });
      expect(existsSync(path.join(site, "index.html")), out).toBe(true);
      expect(json(path.join(site, "core", "manifest.json")), out).toMatchObject({ version: "0.3.0" });
    }
  });

  test("puts the kept builds beside the new one and names them, oldest first, for the new page and for each kept build that says its version", () => {
    const dir = test.info().outputPath();
    const dist = build(dir, "dist", { version: "0.11.0", content: "e".repeat(64) });
    const kept = path.join(dir, "kept");
    build(kept, "v0.10.0", { version: "0.10.0", content: "d".repeat(64) });
    build(kept, "v0.3.0", { version: "0.3.0", content: CONTENT });
    build(kept, "v0.2.0");
    writeFileSync(path.join(kept, "kept.json"), JSON.stringify([{ path: "v0.2.0/", version: "0.2.0", content: CONTENT }]));
    // Neither of these is a build.
    mkdirSync(path.join(kept, "notes"));
    writeFileSync(path.join(kept, "v-read-me.txt"), "what is here\n");
    const site = path.join(dir, "site");
    run("--dist", dist, "--kept", kept, "--out", site);
    const older = { version: "0.2.0", content: CONTENT };
    const middle = { version: "0.3.0", content: CONTENT };
    const newer = { version: "0.10.0", content: "d".repeat(64) };
    expect(json(path.join(site, "versions.json"))).toEqual({ versions: [{ ...older, path: "v0.2.0/" }, { ...middle, path: "v0.3.0/" }, { ...newer, path: "v0.10.0/" }] });
    expect(json(path.join(site, "v0.3.0", "versions.json"))).toEqual({ versions: [{ ...older, path: "../v0.2.0/" }, { ...newer, path: "../v0.10.0/" }] });
    expect(json(path.join(site, "v0.10.0", "versions.json"))).toEqual({ versions: [{ ...older, path: "../v0.2.0/" }, { ...middle, path: "../v0.3.0/" }] });
    // A build from before does not know of the file.
    expect(existsSync(path.join(site, "v0.2.0", "versions.json"))).toBe(false);
    expect(existsSync(path.join(site, "v0.2.0", "index.html"))).toBe(true);
    for (const left of ["notes", "v-read-me.txt", "kept.json"]) expect(existsSync(path.join(site, left)), left).toBe(false);
    // What the page of the new build makes of the file it was given.
    expect(addressOf(readVersions(json(path.join(site, "versions.json"))), { core: "0.2.0", content: CONTENT }, "https://example.com/g/")).toBe("https://example.com/g/v0.2.0/");
  });

  test("refuses what it cannot name or would write over, and says why", () => {
    const dir = test.info().outputPath();
    const dist = build(dir, "dist", { version: "0.3.0", content: CONTENT });
    const out = (name: string): string => path.join(dir, name);
    const kept = (name: string): string => path.join(dir, name);

    build(kept("unnamed"), "v0.2.0");
    expect(refusal("--dist", dist, "--kept", kept("unnamed"), "--out", out("a"))).toContain("nothing says which version v0.2.0 is");

    mkdirSync(path.join(kept("hollow"), "v0.2.0"), { recursive: true });
    expect(refusal("--dist", dist, "--kept", kept("hollow"), "--out", out("b"))).toContain("v0.2.0 has no index.html");

    build(kept("spaced"), "v 0.2.0");
    expect(refusal("--dist", dist, "--kept", kept("spaced"), "--out", out("c"))).toContain("does not accept the folder name v 0.2.0");

    build(kept("gone"), "v0.2.0", { version: "0.2.0", content: CONTENT });
    writeFileSync(path.join(kept("gone"), "kept.json"), JSON.stringify([{ path: "v0.1.0/", version: "0.1.0", content: CONTENT }]));
    expect(refusal("--dist", dist, "--kept", kept("gone"), "--out", out("d"))).toContain("kept.json names v0.1.0, which is not there");

    build(kept("short"), "v0.2.0");
    writeFileSync(path.join(kept("short"), "kept.json"), JSON.stringify([{ path: "v0.2.0/", version: "0.2.0" }]));
    expect(refusal("--dist", dist, "--kept", kept("short"), "--out", out("e"))).toContain("lacks path, version or content");

    const taken = build(dir, "dist-with-v1", { version: "0.3.0", content: CONTENT });
    mkdirSync(path.join(taken, "v1"));
    build(kept("shadow"), "v1", { version: "0.1.0", content: CONTENT });
    expect(refusal("--dist", taken, "--kept", kept("shadow"), "--out", out("f"))).toContain("the build has a v1 of its own");

    expect(refusal("--dist", dist, "--out", dist)).toContain("is not empty");
    expect(refusal("--dist", path.join(dir, "no-build"), "--out", out("g"))).toContain("has no index.html");
    expect(refusal("--dist", dist)).toContain("usage");
  });
});
