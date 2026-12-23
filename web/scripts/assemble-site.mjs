#!/usr/bin/env node
// Puts the site together: the new build, the builds of the earlier versions beside it, each in a folder of its own, and versions.json, which names
// them. A save opens in the version that made it, and the page links to the older versions with what that file says (src/page/versions.ts).
//
// Usage: node scripts/assemble-site.mjs --dist DIR [--kept DIR] --out DIR
//   --dist   the build of the new version
//   --kept   one folder `v*` for each earlier build (`v0.2.0/`), and `kept.json` for the builds that do not say which version they are:
//            [{"path": "v0.2.0/", "version": "0.2.0", "content": "<digest>"}]
//   --out    the site to write, a folder that is missing or empty
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

/** A folder name that the page accepts in an address. */
const FOLDER = /^v[0-9A-Za-z.-]+$/;

function fail(message) {
  console.error(`assemble-site: ${message}`);
  process.exit(1);
}

const text = (value) => typeof value === "string" && value !== "";
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** The version and the content of the game of a build, as its core manifest says them, or null for a build from before they were written. */
function described(dir) {
  const file = join(dir, "core", "manifest.json");
  if (!existsSync(file)) return null;
  const { version, content } = readJson(file);
  return text(version) && text(content) ? { version, content } : null;
}

/** What kept.json says of the builds that say nothing of themselves, by the name of their folder. */
function listed(kept) {
  const file = join(kept, "kept.json");
  if (!existsSync(file)) return new Map();
  const list = readJson(file);
  if (!Array.isArray(list)) fail("kept.json is not a list");
  return new Map(
    list.map((entry) => {
      if (!text(entry?.path) || !text(entry.version) || !text(entry.content)) fail("an entry of kept.json lacks path, version or content");
      return [entry.path.replace(/\/$/, ""), { version: entry.version, content: entry.content }];
    }),
  );
}

/** The earlier builds, the oldest first. A folder that no one can name is a mistake that stops the publishing, and not a build that is left out. */
function keptBuilds(kept) {
  if (kept === undefined || !existsSync(kept)) return [];
  const named = listed(kept);
  const builds = [];
  for (const name of readdirSync(kept)) {
    const dir = join(kept, name);
    if (!name.startsWith("v") || !statSync(dir).isDirectory()) continue;
    if (!FOLDER.test(name)) fail(`the page does not accept the folder name ${name}`);
    if (!existsSync(join(dir, "index.html"))) fail(`${name} has no index.html: it is not a build`);
    const own = described(dir);
    const made = own ?? named.get(name);
    if (made === undefined) fail(`nothing says which version ${name} is: add it to kept.json`);
    builds.push({ name, dir, says: own !== null, ...made });
  }
  for (const name of named.keys()) if (!builds.some((build) => build.name === name)) fail(`kept.json names ${name}, which is not there`);
  return builds.sort((a, b) => a.version.localeCompare(b.version, "en", { numeric: true }));
}

function writeVersions(file, builds, prefix) {
  const versions = builds.map(({ name, version, content }) => ({ version, content, path: `${prefix}${name}/` }));
  writeFileSync(file, `${JSON.stringify({ versions }, null, 2)}\n`);
}

const { values } = parseArgs({ options: { dist: { type: "string" }, kept: { type: "string" }, out: { type: "string" } } });
if (values.dist === undefined || values.out === undefined) fail("usage: assemble-site.mjs --dist DIR [--kept DIR] --out DIR");
const dist = resolve(values.dist);
const out = resolve(values.out);
if (!existsSync(join(dist, "index.html"))) fail(`${values.dist} has no index.html: it is not a build`);
if (existsSync(out) && readdirSync(out).length > 0) fail(`${values.out} is not empty`);
const builds = keptBuilds(values.kept === undefined ? undefined : resolve(values.kept));

mkdirSync(out, { recursive: true });
cpSync(dist, out, { recursive: true });
for (const build of builds) {
  if (existsSync(join(out, build.name))) fail(`the build has a ${build.name} of its own`);
  cpSync(build.dir, join(out, build.name), { recursive: true });
}
writeVersions(join(out, "versions.json"), builds, "");
// A kept build that says which version it is shows the saves of older versions too, and finds the other builds beside its own folder.
for (const build of builds) {
  if (build.says) writeVersions(join(out, build.name, "versions.json"), builds.filter((other) => other !== build), "../");
}
console.log(`site in ${values.out}: the build${builds.length === 0 ? "" : ` and ${builds.map((build) => `${build.name}/`).join(", ")}`}`);
