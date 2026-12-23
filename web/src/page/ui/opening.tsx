import { useState } from "preact/hooks";
import { type Lang, t } from "../../i18n/index.ts";
import type { SaveMeta } from "../../shared/protocol.ts";
import { lanternFestivalOn } from "../eggs.ts";
import type { PageState } from "../client.ts";
import { readHintsOn, readTutorialPref, writeHintsOn, writeTutorialPref } from "../guide-prefs.ts";
import type { LoadFailure } from "../load-failure.ts";
import { continueLink, type OldSave } from "../old-saves.ts";
import type { ThemeChoice } from "../prefs.ts";
import { saveText } from "./format.ts";
import { useWindowSize } from "./hooks.ts";
import { CloseCorner, InkAct, Underline } from "./ink.tsx";
import { StrangerCase } from "./stranger.tsx";
import { FiveDays } from "./lantern-days.tsx";
import { LanguageSwitch, ThemeSwitch } from "./topbar.tsx";
import { MIN_WINDOW, tooSmall } from "./window.ts";

/** A save of an older version that is newer than all of this one's, and the page of its version. */
export interface OlderSave {
  save: OldSave;
  /** The address of the version that opens it, null where the site keeps none, and undefined while that is not known. */
  address: string | null | undefined;
}

export interface OpeningProps {
  s: PageState;
  lang: Lang;
  theme: ThemeChoice;
  /** Whether this page can load a saved game: the browser host keeps them, the server host does not. */
  canContinue: boolean;
  /** Whether the host has a first picture of the town, which is when the world can be let go. */
  ready: boolean;
  /** Set when the last try to continue failed, with why: a save made by another version of the game says so in words of its own. */
  failed: LoadFailure | null;
  /** The save that Continue picks up, of this version of the game, or null where there is none. */
  next: SaveMeta | null;
  /** Where the newest save of all was made by an older version, that save: it goes on in that version and not here. */
  older: OlderSave | null;
  /** The link of the older save was pressed. */
  onOlder(event: MouseEvent, save: OldSave, link: string): void;
  /** Whether a game was played to its end on this browser before, which is when another truth is offered. */
  another?: boolean;
  onStart(): void;
  onContinue(): void;
  /** Starts a game of the same rules with a seed and a story of its own. */
  onAnother?(): void;
  onGallery(): void;
}

/** The three things the festival asks, as the page shows them under the goal. */
const THINGS = ["bridge", "truth", "peace"] as const;

/** The two shorter stories, which stand on a sheet of their own beside the first page. */
const STORIES = [
  { id: "lost", name: "days.open" },
  { id: "stranger", name: "stranger.open" },
] as const;

/** Under the note of Continue: that the last game was of an older version, and the way to it where the site keeps it. */
function Older({ older, lang, onOlder }: { older: OlderSave; lang: Lang; onOlder: OpeningProps["onOlder"] }) {
  const { save, address } = older;
  if (address === undefined) return null;
  const version = save.version.core;
  if (address === null) {
    return (
      <p class="opening-old" data-testid="opening-old" data-version={version}>
        {t("opening.old.gone", { version })}
      </p>
    );
  }
  const link = continueLink(address, save);
  // A page of a version before takes its newest save by itself; a later one is told which by the link, and needs no word of it.
  const how = save.store === "before" ? `${lang === "zh" ? "" : " "}${t("opening.old.how")}` : "";
  return (
    <p class="opening-old" data-testid="opening-old" data-version={version}>
      {`${t("opening.old", { version })}${how} `}
      <a
        class="ink-act"
        data-testid="opening-old-open"
        href={link}
        onClick={(event) => onOlder(event, save, link)}
        onAuxClick={(event) => {
          if (event.button === 1) onOlder(event, save, link);
        }}
      >
        {t("opening.old.open", { version })}
        <Underline seed="old" />
      </a>
    </p>
  );
}

/**
 * The first page: the title, the one line of what the five days are for, the three things, and the buttons that start the
 * game or pick up the last one. The world is held behind it, and runs only when the player presses Start or Continue.
 */
export function OpeningPage({ s, lang, theme, canContinue, ready, failed, next, older, onOlder, another = false, onStart, onContinue, onAnother, onGallery }: OpeningProps) {
  const [settings, setSettings] = useState(false);
  const [book, setBook] = useState<"lost" | "stranger" | null>(null);
  const [hints, setHints] = useState(readHintsOn);
  const [tutorial, setTutorial] = useState(() => readTutorialPref() === "new");
  // A window smaller than the page is laid out for gets a notice in place of the game, until the player asks for the game anyway.
  const size = useWindowSize();
  const [anyway, setAnyway] = useState(false);
  const small = tooSmall(size.width, size.height) && !anyway;
  // The day of the player's computer is a Lantern Festival, by the table of the page: one more line says so.
  const festival = lanternFestivalOn(new Date());
  const broken = s.phase === "failed";
  const loading = ready && s.loadingSave;
  const status = broken ? "failed" : ready ? "ready" : "loading";
  return (
    <div class="opening" data-testid="opening" data-ready={ready} data-lang={lang}>
      <div class="opening-corner">
        <LanguageSwitch lang={lang} />
        <ThemeSwitch theme={theme} />
      </div>
      {small ? (
        <main class="opening-card paper-page" data-testid="size-notice">
          <h1 class="opening-title" data-lang={lang}>
            {t("app.title")}
          </h1>
          <p class="size-notice-text" data-testid="size-notice-text">
            {t("window.small", { w: MIN_WINDOW.width, h: MIN_WINDOW.height })}
          </p>
          <InkAct seed="anyway" data-testid="size-notice-open" onClick={() => setAnyway(true)}>
            {t("window.anyway")}
          </InkAct>
        </main>
      ) : book === "stranger" ? (
        <StrangerCase onClose={() => setBook(null)} />
      ) : book === "lost" ? (
        <FiveDays onClose={() => setBook(null)} />
      ) : (
        <div class="opening-spread">
          <main class={`opening-card paper-page${older === null ? "" : " has-older"}`}>
            <h1 class="opening-title" data-lang={lang} data-testid="opening-title">
              {t("app.title")}
            </h1>
            <p class="opening-chapter" data-testid="opening-chapter">
              {t("opening.chapter")}
            </p>
            <p class="opening-goal" data-testid="opening-goal">
              {t("opening.goal")}
            </p>
            {festival ? (
              <p class="opening-today" data-testid="opening-today">
                {t("egg.festival")}
              </p>
            ) : null}
            <ul class="opening-things" data-testid="opening-things" aria-label={t("opening.things")}>
              {THINGS.map((id) => (
                <li key={id} data-thing={id}>
                  <strong>{t(`opening.thing.${id}`)}</strong>
                  <span>{t(`opening.thing.${id}.text`)}</span>
                </li>
              ))}
            </ul>
            <div class="opening-buttons">
              <button type="button" class="ink-frame opening-start" data-testid="opening-start" disabled={!ready || loading} onClick={onStart}>
                {t("opening.start")}
              </button>
              <InkAct seed="continue" data-testid="opening-continue" disabled={!ready || loading || !canContinue || next === null} onClick={onContinue} aria-describedby="opening-continue-note">
                {t("opening.continue")}
              </InkAct>
              {another && onAnother !== undefined ? (
                <InkAct seed="another" data-testid="opening-another" disabled={!ready || loading} onClick={onAnother}>
                  {t("opening.another")}
                </InkAct>
              ) : null}
            </div>
            <p class="opening-note" id="opening-continue-note" data-testid="opening-continue-note" role="status" data-failed={failed !== null} data-why={failed ?? ""}>
              {loading
                ? t("notice.loadingSave")
                : failed !== null
                  ? t(failed === "version" ? "opening.continue.version" : "opening.continue.failed")
                  : !canContinue
                    ? t("opening.continue.server")
                    : next !== null
                      ? t("opening.continue.at", { when: saveText(next) })
                      : older === null
                        ? t("opening.continue.none")
                        : ""}
            </p>
            {older === null ? null : <Older older={older} lang={lang} onOlder={onOlder} />}
            <div class="opening-more">
              <InkAct seed="gallery" data-testid="opening-gallery" disabled={loading} onClick={onGallery}>
                {t("opening.gallery")}
              </InkAct>
              <InkAct seed="settings" data-testid="opening-settings" aria-expanded={settings} onClick={() => setSettings((now) => !now)}>
                {t("opening.settings")}
              </InkAct>
            </div>
            {settings ? (
              <section class="opening-settings" data-testid="settings" aria-label={t("settings.title")}>
                <header class="opening-settings-head">
                  <h2>{t("settings.title")}</h2>
                  <CloseCorner label={t("settings.close")} testid="settings-close" onClose={() => setSettings(false)} />
                </header>
                <label class="setting" data-testid="setting-hints">
                  <input
                    type="checkbox"
                    checked={hints}
                    onChange={(event) => {
                      const on = (event.target as HTMLInputElement).checked;
                      setHints(on);
                      writeHintsOn(on);
                    }}
                  />
                  <span class="setting-text">
                    <strong>{t("settings.hints")}</strong>
                    <span>{t("settings.hints.help")}</span>
                  </span>
                </label>
                <label class="setting" data-testid="setting-tutorial">
                  <input
                    type="checkbox"
                    checked={tutorial}
                    onChange={(event) => {
                      const on = (event.target as HTMLInputElement).checked;
                      setTutorial(on);
                      writeTutorialPref(on ? "new" : "skipped");
                    }}
                  />
                  <span class="setting-text">
                    <strong>{t("settings.tutorial")}</strong>
                    <span>{t("settings.tutorial.help")}</span>
                  </span>
                </label>
              </section>
            ) : null}
            <p class={`opening-status opening-status-${status}`} data-testid="opening-status" data-status={status} role="status">
              {t(`opening.status.${status}`)}
            </p>
          </main>
          <aside class="opening-stories paper-page" data-testid="opening-stories" aria-labelledby="opening-stories-title">
            <h2 id="opening-stories-title">{t("opening.stories")}</h2>
            {STORIES.map(({ id, name }) => (
              <div key={id}>
                <InkAct seed={id} data-testid={`opening-${id}`} disabled={loading} aria-describedby={`opening-stories-${id}`} onClick={() => setBook(id)}>
                  {t(name)}
                </InkAct>
                <p id={`opening-stories-${id}`}>{t(`opening.stories.${id}`)}</p>
              </div>
            ))}
          </aside>
        </div>
      )}
    </div>
  );
}
