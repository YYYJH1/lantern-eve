<p align="center"><b>English</b> · <a href="development_zh.md">简体中文</a></p>

# Development

## One core, two hosts

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="assets/architecture-en-dark.png">
<img alt="One Python core, two hosts (a browser worker with Pyodide and a Python server), one web client, and replays that reproduce a game tick for tick" src="assets/architecture-en-light.png" width="920"></picture></p>

`lantern_core` is the game's state machine. Each tick takes JSON inputs and returns JSON outputs. The host handles clocks, files and network access. It numbers state-changing inputs as they arrive, including player actions, model replies and pauses. A replay sends those inputs back in order. The state uses integers, strings, booleans, `null`, lists and objects. Given the same inputs, CPython and Pyodide produce the same SHA-256 at every tick.

The browser host runs the core in Pyodide inside a module worker. The server host uses CPython and asyncio. The docstring in `core/lantern_core/api.py` defines the interface for both.

`lantern-eve play` runs the server host on `127.0.0.1`, serves the built page and opens one session per game. Each session numbers incoming inputs, steps the core at a fixed interval, passes model requests to the transport and records the inputs the core applied. The page connects over WebSocket using the protocol documented in `host_server/lantern_eve/protocol.py`. Replays go to `runs/` in the browser host format, ready for `lantern_core.replay.rebuild`. See the [web client guide](../web/README.md) for connection instructions.

## Layout

| Path | What is there |
|---|---|
| `core/` | `lantern_core`, the world. Standard library only, so the same wheel runs under CPython and Pyodide |
| `host_server/` | `lantern_eve`, the server host: asyncio, model transports, WebSocket frames, batch runs |
| `web/` | the web client (TypeScript, PixiJS, Preact) and the browser host |
| `configs/` | `providers.example.toml`, an example provider file for the server host (see [models.md](models.md)) |
| `content/` | Predicate and motive tables, sentence patterns, reply checks, entities, scripts, bilingual lines, maps, cast lists, model prompts and compiled JSON |
| `tools/` | `check_content.py` and `*_content.py` validate and compile content. The asset guides cover [sprites](../tools/sprite-kit/README.md), [fonts](../tools/fonts/README.md), [paper edges and strokes](../tools/ink_ui/README.md) and [README images](../tools/readme_assets/README.md). The rule-based players in `bots/` play full games for `balance.py` and `follow_report.py` |
| `tests/` | pytest for the core, the content and the hosts, and the cross-host hash check |
| `docs/` | the documents, and the pictures they show in `docs/assets/` |

## Editing a conversation

Check `content/scripts/broken_bridge.yaml` for what each person knows at the time. The clerk told Shopkeeper Zhou about seeing Li Er at the bridge. The manager may learn about the lantern by asking a separate question. A public reading of the clerk's first account at the teahouse should preserve that distinction.

Replies live in `content/lines/`. Time, place and motive come from `content/tables/sentences.yaml`. The manager’s question depends on who is listening. See `web/src/page/play.ts` for the choice and `web/src/i18n/en.ts` and `zh.ts` for the lines. Follow the story from Granny Li through the teahouse keeper to Zhou’s clerk. Try the evening scene with the clerk present and absent.

Inspections, notebook entries and retellings share `record_text` in `core/lantern_core/world/bridge/notebook.py`. Record the broken timber and water mark at the pier. Let the player decide whether the flood broke the railing. **Read the exchange** checks the witness and the observation in `web/src/page/case-notes.ts`. Try a secondhand account and check that the exchange disappears.

Follow a citation from a statement to a notebook entry and change one line. Check in `web/src/page/hearing.ts` that the original still has the choices and sources available at the time. An old save with only a result shows that result alone. For the clerk’s dialogue, try a meeting Zhou attends, one Zhou hears of later and one that never reaches the shop. See `web/src/page/clerk.ts`.

All four routes through *The Missing Lantern* share one workshop. See `web/src/page/lantern-days.ts` for timing and actions and `web/src/page/preview-bookmark.ts` for older bookmarks. Run `web/test/unit/lantern-days.spec.ts` and `web/test/e2e/guide-opening.spec.ts`. Try asking about a missed clue, correcting a wrong answer and fitting a search around work on the spare lantern.

In *The Stranger*, the same sample lantern appears in all three stories. Check the timing in `web/src/page/stranger.ts` and the exchanges in `web/src/page/ui/stranger.tsx`. Try missing the peddler on day three. On day six, can the manager still ask a question using only the notes at hand? See `web/test/unit/stranger.spec.ts` and `web/test/e2e/guide-opening.spec.ts`.

Run `uv run python tools/check_content.py` to compile the source files. For new Chinese characters, follow the [font guide](../tools/fonts/README.md). Open an earlier save and check the morning paper, notebook and records at the end of the festival. Queued requests for dialogue also enter the recording, so compare replays tick by tick when the wording changes.

## Checks

```bash
uv sync
npm ci --prefix tests/cross_host
uv run ruff check .
uv run ruff format --check .
uv run python tools/check_content.py --check
uv run python tools/fonts/build.py --check
uv run pytest -q -n 8
uv run lantern-eve batch --seeds 1-3 --ticks 500
npm --prefix web ci
npm --prefix web exec -- playwright install chromium
npm --prefix web run test:e2e
```

`pytest -n 8` runs eight processes via pytest-xdist. The cross-host tests require `npm ci --prefix tests/cross_host`, and the built-page test requires `web/dist`. pytest skips each check when its prerequisite is missing.

`lantern-eve batch` plays the demo scenario `m0` without a page. Use `--scenario bridge` to play Chengxi. The command prints the last tick and state hash for each seed. Repeating a seed produces the same output.

CI runs on pushes to `main` and on pull requests. You can also start it from the Actions tab, including on forks, where dispatch is manual. Python 3.12 and 3.14 jobs run Ruff, content and font checks, and pytest. The Node 22 and Pyodide 314 job treats a skipped cross-host comparison as a failure. Chromium tests run in groups of similar runtime and also have a separate weekly run. See [browser test groups](../web/README.md#tests).
