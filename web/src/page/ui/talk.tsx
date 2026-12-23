import { ClerkRequest } from "./clerk.tsx";
import { Fragment } from "preact";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import { refusalKey } from "../deals.ts";
import { asksFor, type Flows, keepOffer, type RequestState, requestOffer } from "../flows.ts";
import type { Preview as PreviewData } from "../preview.ts";
import { type FrameTalk, type Offer, runsPastLeaving, type ViewFrame } from "../frame.ts";
import { isOffReason, readVerbsOffAny } from "../hud.ts";
import { followedEntry, frontierEntries, readGiftHud, type TopicContext } from "../talk-frame.ts";
import type { NotebookEntry } from "../notebook.ts";
import type { Came, CameFact, Play, TalkLine, TalkRecord } from "../play.ts";
import type { Name, Person, Scene } from "../scene.ts";
import { personName, resolveValues } from "./common.tsx";
import { bare, lowerFirst, roleText } from "./format.ts";
import { AskPanel } from "./ask-panel.tsx";
import { contextItems } from "../context-items.ts";
import { ContextRow, GivePanel, RestPanel } from "./context.tsx";
import { GiftPanel } from "./gift.tsx";
import { signalClass } from "./guide.tsx";
import { HeartPop, Hearts } from "./hearts.tsx";
import { count } from "./paper-text.ts";
import { LinkedText } from "./pointers.tsx";
import { CloseCorner, InkAct, Tick, Underline } from "./ink.tsx";
import { MeetingNote, useFirstMeeting } from "./meeting.tsx";
import { TurnBar, useMoreBelow } from "./more-below.tsx";
import { PersonAbout, personTasks } from "./person.tsx";
import { Picker, type PickerGroup, type PickerOption, sourceGroups, useDismiss } from "./picker.tsx";
import { SayPanel } from "./say-panel.tsx";
import { TalkBadge } from "./stage.tsx";
import { currentLine } from "./strip.tsx";
import { actionLabel } from "./taskcard.tsx";
import { TypedBox } from "./typed.tsx";

/**
 * What the player can do once they are talking: the acts in a row at the foot of the sheet, and what the talk puts forward besides them.
 * Asking is a list of topics, asking a favour is one request named on its button, telling is a line of the notebook and how to tell it, giving
 * is one of the small things of the day, and leaving ends the talk. An act the town cannot offer now is there all the same, greyed, and says
 * why when it is pressed.
 */
const MAIN = ["ask", "entrust", "tell", "leave"] as const;
type Main = (typeof MAIN)[number];

/** What a talk can show in place of its log: a list to choose from, or what there is of the person. */
type Panel = "ask" | "entrust" | "tell" | "give" | "rest" | "gift" | "askSource" | "about";

/** The button that each list is opened with, which takes the keyboard back when it closes. */
const OPENER: Readonly<Record<Panel, string>> = {
  ask: "verb-ask",
  askSource: "verb-ask",
  entrust: "entrust-more",
  tell: "verb-tell",
  give: "verb-context",
  rest: "context-more",
  gift: "gift-open",
  about: "talk-about",
};

/** The list that the button of a task opens, for the acts whose button does nothing else. */
const TASK_LIST: Readonly<Record<string, Panel>> = { ask_source: "askSource", tell: "tell", gift: "gift" };

const LABEL = {
  ask: "talk.btn.ask",
  entrust: "talk.btn.entrust",
  tell: "talk.btn.tell",
  leave: "talk.btn.leave",
} as const;

const HINT = {
  ask: "talk.btn.ask.hint",
  entrust: "talk.btn.entrust.hint",
  tell: "talk.btn.tell.hint",
  leave: "talk.btn.leave.hint",
} as const;

/** The verb of the town each button asks for. */
const VERB_OF: Readonly<Record<Main, string>> = { ask: "ask", entrust: "entrust", tell: "tell", leave: "leave" };

const YOU = {
  ask: "talk.you.ask",
  source: "talk.you.source",
  tell: "talk.you.tell",
  entrust: "talk.you.entrust",
  promise: "talk.you.promise",
  gift: "talk.you.gift",
} as const;

// --- The log ------------------------------------------------------------------------------------

function Line({ line, partner, last, lang, scene, onPoint }: { line: TalkLine; partner: string; last: boolean; lang: Lang; scene: Scene | null; onPoint(npc: string): void }) {
  if (line.who === "you") {
    // A request or a promise is named by its offer, which says the act from the manager's side and names the person already ("请李大把竹料送到桥边",
    // "Ask Li Da to bring the bamboo to the bridge"), so its line is the offer after "you", lower-cased in English.
    // A line of the notebook asked after is quoted inside the sentence, without its own full stop.
    const subject = line.how === "source" ? bare(pick(line.subject, lang)) : pick(line.subject, lang);
    const offered = line.how === "entrust" || line.how === "promise";
    return (
      <li class="talk-you" data-testid="talk-line" data-who="you" data-how={line.how}>
        {line.words ?? t(line.speech ?? YOU[line.how], { subject: offered && lang === "en" ? lowerFirst(subject) : subject })}
      </li>
    );
  }
  const words = <LinkedText text={pick(line.text, lang)} points={line.points ?? []} scene={scene} lang={lang} onPoint={onPoint} />;
  return (
    <li class={`talk-them${last ? " is-last-said" : ""}`} data-testid="talk-line" data-who="them" data-npc={partner}>
      <span class="talk-words">
        {line.came?.result === undefined ? words : <span data-testid="request-reply">{words}</span>}
        {line.tail === undefined ? null : (
          <span class="talk-tail" data-testid="talk-tail">
            {pick(line.tail, lang)}
          </span>
        )}
      </span>
    </li>
  );
}

/** The words of a fact. Where a sentence of them names people who can be gone to, their names are buttons. */
function FactWords({ fact, lang, scene, onSeek }: { fact: CameFact; lang: Lang; scene: Scene | null; onSeek(npc: string): void }) {
  const words = t(fact.key, resolveValues(fact.values, lang));
  const sentence = fact.named === undefined ? "" : pick(fact.named.sentence, lang);
  const at = sentence === "" ? -1 : words.lastIndexOf(sentence);
  if (fact.named === undefined || at < 0) return <>{words}</>;
  return (
    <>
      {words.slice(0, at)}
      <LinkedText text={sentence} points={fact.named.people} scene={scene} lang={lang} onPoint={onSeek} />
      {words.slice(at + sentence.length)}
    </>
  );
}

/**
 * The small line under the words an act led to: the answer to a request and what the core did for it, the minutes, the hearts that moved, and
 * what can be done about it. An answer that was passed on to the person (they heard it from somebody) has a phrase that asks who told them. A
 * promise they asked for in return does not settle the favour, which is asked again: the line says so, also when they have had to go.
 */
function CameRow({ came, name, lang, scene, onSeek, onFollowUp, source }: { came: Came | undefined; name: string; lang: Lang; scene: Scene | null; onSeek(npc: string): void; onFollowUp: ((follow: Offer) => void) | null; source: preact.JSX.Element | null }) {
  if (came === undefined && source === null) return null;
  const result = came?.result;
  // A yes from somebody who is still waiting for others is said in full where the plain yes would stand.
  const answer = result?.ok === true ? came?.facts?.find((fact) => fact.answer === true) : undefined;
  const facts = (came?.facts ?? []).filter((fact) => fact !== answer);
  const minutes = came?.minutes;
  const follow = result?.follow ?? null;
  return (
    <li class="talk-came" data-testid="talk-came">
      {result === undefined ? null : (
        <span class={`request-result ${result.ok ? "is-ok" : "is-no"}`} data-testid="request-result" data-ok={result.ok} data-waits={answer !== undefined} role="status">
          <span class="result-mark" aria-hidden="true">
            {answer !== undefined ? "…" : result.ok ? <Tick seed={result.verb} /> : "×"}
          </span>
          <span>
            {answer !== undefined
              ? <FactWords fact={answer} lang={lang} scene={scene} onSeek={onSeek} />
              : result.ok
              ? t(result.verb === "promise" ? "request.result.promised" : "request.result.agreed", { name })
              : t(refusalKey(result.verb, result.reason ?? "unknown"), { name, reason: result.reason ?? "" })}
          </span>
        </span>
      )}
      {result === undefined || result.wording === null || result.wording === 0 ? null : (
        <span class="request-wording" data-testid="request-wording">
          {t(result.wording > 0 ? "typed.moved" : "typed.offended", { name })}
        </span>
      )}
      {facts.length === 0 ? null : (
        <ul class={result === undefined ? "talk-facts" : "request-facts-list"} data-testid={result === undefined ? "talk-facts" : "request-facts"}>
          {facts.map((fact, i) => (
            <li key={i} class={fact.bad === true ? "is-bad" : undefined}>
              <FactWords fact={fact} lang={lang} scene={scene} onSeek={onSeek} />
            </li>
          ))}
        </ul>
      )}
      {minutes === undefined ? null : (
        <span class={result === undefined ? "talk-spent" : "request-spent"} data-testid={result === undefined ? "talk-spent" : "request-spent"}>
          {t("request.spent", { n: count(lang, minutes) })}
        </span>
      )}
      {(came?.hearts ?? []).map((heart, i) => (
        <HeartPop key={i} delta={heart.delta} why={heart.why} name={name} />
      ))}
      {follow === null ? null : (
        <span class="request-still" data-testid="request-still">
          {t("request.still", { asks: pick(follow.name, lang) })}
        </span>
      )}
      {follow === null || onFollowUp === null ? null : (
        <InkAct seed="request-follow" data-testid="request-follow" onClick={() => onFollowUp(follow)}>
          {t("request.follow")}
        </InkAct>
      )}
      {source}
    </li>
  );
}

/**
 * What has been said in the talk, the newest at the bottom: who the person is where they are met for the first time, what they said as the talk
 * opened, and the lines of the acts with what came of each. The greeting is not a line of the talk (it answers nothing the player did), so it
 * has a test id of its own.
 */
function TalkLog({ record, met, name, lang, scene, onPoint, onSeek, entries, onSource, onFollowUp, signal }: { record: TalkRecord; met: Person | null; name: string; lang: Lang; scene: Scene | null; onPoint(npc: string): void; onSeek(npc: string): void; entries: readonly NotebookEntry[]; onSource: ((entry: string, name: Name) => void) | null; onFollowUp: ((line: TalkLine, follow: Offer) => void) | null; signal: (key: string) => string }) {
  const { lines, opening, openingCame } = record;
  if (lines.length === 0 && opening === undefined && openingCame === undefined && met === null) return null;
  const lastSaid = [...lines].reverse().find((line) => line.who === "them");
  return (
    <ol class="talk-log" data-testid="talk-log" aria-label={t("talk.log")}>
      {met === null ? null : (
        <li class="talk-meeting">
          <MeetingNote person={met} lang={lang} />
        </li>
      )}
      {opening === undefined ? null : (
        <li class={`talk-them${lastSaid === undefined ? " is-last-said" : ""}`} data-testid="talk-opening" data-npc={record.npc}>
          <span class="talk-words">{pick(opening, lang)}</span>
        </li>
      )}
      <CameRow came={openingCame} name={name} lang={lang} scene={scene} onSeek={onSeek} onFollowUp={null} source={null} />
      {lines.map((line, i) => {
        const entry = onSource === null ? null : followedEntry(line, entries);
        const source =
          entry === null || onSource === null ? null : (
            <InkAct seed={`follow-${entry.id}`} class={`talk-follow${signal("verb-askSource")}`} data-sig="verb-askSource" data-testid="talk-follow" data-entry={entry.id} onClick={() => onSource(entry.id, entry.text)}>
              {t("talk.follow")}
            </InkAct>
          );
        return (
          <Fragment key={i}>
            <Line line={line} partner={record.npc} last={line === lastSaid} lang={lang} scene={scene} onPoint={onPoint} />
            <CameRow came={line.came} name={name} lang={lang} scene={scene} onSeek={onSeek} onFollowUp={onFollowUp === null ? null : (follow) => onFollowUp(line, follow)} source={source} />
          </Fragment>
        );
      })}
    </ol>
  );
}

/** Keeps a paper that grows at its foot, where the newest is, unless the player has turned it back. */
function useFoot(leaf: preact.RefObject<HTMLElement | null>, content: string): void {
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const element = leaf.current;
    if (element === null) return;
    pinned.current = true;
    element.scrollTop = element.scrollHeight;
  }, [content]);
  useEffect(() => {
    const element = leaf.current;
    if (element === null) return;
    const turned = (): void => {
      pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 8;
    };
    const sized = new ResizeObserver(() => {
      if (pinned.current) element.scrollTop = element.scrollHeight;
    });
    sized.observe(element);
    element.addEventListener("scroll", turned, { passive: true });
    return () => {
      sized.disconnect();
      element.removeEventListener("scroll", turned);
    };
  }, []);
}

/** The log and the line of the page on a paper of their own. While a list takes their place, they are the person's last sentence (`short`). */
function Said({ partner, short, content, children }: { partner: string; short: boolean; content: string; children: preact.ComponentChildren }) {
  const { leaf, more } = useMoreBelow<HTMLDivElement>(partner);
  useFoot(leaf, content);
  return (
    <div class={`talk-said${short ? " is-short" : ""}`} data-testid="talk-said" ref={leaf}>
      {children}
      {more && !short ? <TurnBar leaf={leaf} word={t("chips.turn")} testId="said-turn" /> : null}
    </div>
  );
}

/** What there is of the person talked to, in the body of the sheet: the card of a person without its head and its buttons. */
function About({ person, frame, scene, play, lang, onClose }: { person: Person; frame: ViewFrame | null; scene: Scene; play: Play; lang: Lang; onClose: () => void }) {
  const { leaf, more } = useMoreBelow<HTMLElement>(person.id);
  useDismiss(leaf, onClose);
  useLayoutEffect(() => {
    leaf.current?.focus({ preventScroll: true });
  }, []);
  const title = t("person.details", { name: pick(person.name, lang) });
  return (
    <section ref={leaf} class="about" data-testid="talk-about-panel" role="dialog" aria-label={title} tabIndex={-1}>
      <CloseCorner label={t("picker.close")} testid="about-close" onClose={onClose} />
      <h3 class="picker-title">{title}</h3>
      <PersonAbout person={person} frame={frame} scene={scene} slice={play.slice} lang={lang} />
      {more ? <TurnBar leaf={leaf} word={t("picker.turn")} testId="about-turn" /> : null}
    </section>
  );
}

/** Said in a preview and over the acts when the act would run to the hour the person has to go. */
function willGo(name: string): string {
  return t("talk.willGo", { name });
}

// --- A request: the preview first, and the answer under the words in the log --------------------

const ODDS_KEY = { high: "request.odds.high2", mid: "request.odds.mid2", low: "request.odds.low2" } as const;

/** What stands in the way, and how likely a yes is, as rows of the card. */
function Hurdles({ preview, lang }: { preview: PreviewData; lang: Lang }) {
  return (
    <>
      <div data-testid="request-blockers">
        <dt>{t("request.blockers")}</dt>
        <dd>
          {preview.blockers.length === 0 ? (
            t("request.blockers.none2")
          ) : (
            <ul class="request-blockers">
              {preview.blockers.map((b, i) => (
                <li key={i} data-testid="request-blocker">
                  {pick(b, lang)}
                </li>
              ))}
            </ul>
          )}
        </dd>
      </div>
      {preview.odds === null ? null : (
        <div data-testid="request-odds" data-odds={preview.odds}>
          <dt>{t("request.odds2")}</dt>
          <dd>{t(ODDS_KEY[preview.odds])}</dd>
        </div>
      )}
    </>
  );
}

/** The reasons the core gives for the chance, and whether the person has to go once the act is said. */
function Reasons({ preview, lang, late }: { preview: PreviewData; lang: Lang; late: string | null }) {
  return (
    <>
      {preview.reasons.length === 0 ? null : (
        <ul class="request-reasons" data-testid="request-reasons">
          {preview.reasons.map((r, i) => (
            <li key={i} data-sign={r.sign}>
              <span class="reason-sign" aria-hidden="true">
                {r.sign > 0 ? "+" : "−"}
              </span>
              {pick(r.text, lang)}
            </li>
          ))}
        </ul>
      )}
      {late === null ? null : (
        <p class="request-leaves" data-testid="request-leaves" role="note">
          {late}
        </p>
      )}
    </>
  );
}

function StaleNote({ request }: { request: Extract<RequestState, { phase: "preview" | "sending" }> }) {
  return request.phase === "preview" && request.stale ? (
    <p class="request-stale" data-testid="request-stale" role="status">
      {t("request.stale")}
    </p>
  ) : null;
}

/** What the card says of the act, which scrolls where the sheet has no room for all of it: the buttons stay under it. */
function Terms({ children }: { children: preact.ComponentChildren }) {
  const { leaf, more } = useMoreBelow<HTMLDivElement>(null);
  return (
    <div class="request-terms" ref={leaf}>
      {children}
      {more ? <TurnBar leaf={leaf} word={t("picker.turn")} testId="request-turn" /> : null}
    </div>
  );
}

/** The card takes the keyboard as it opens, so that Enter says it. */
function useConfirmFocus(): preact.RefObject<HTMLButtonElement | null> {
  const confirm = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    confirm.current?.focus({ preventScroll: true });
  }, []);
  return confirm;
}

/** A key that is held down, the Enter that opened the card or sent the sentence for one, does not say it. */
const notHeld = (event: KeyboardEvent): void => {
  if (event.repeat) event.preventDefault();
};

function Preview({ request, preview, flows, lang, late, owing }: { request: Extract<RequestState, { phase: "preview" | "sending" }>; preview: PreviewData; flows: Flows; lang: Lang; late: string | null; owing: boolean }) {
  const sending = request.phase === "sending";
  const gives = request.verb === "promise" ? (preview.gives ?? preview.asks) : preview.gives;
  const confirm = useConfirmFocus();
  return (
    <>
      <Terms>
        <StaleNote request={request} />
        <dl class="request-facts">
          {request.verb === "promise" ? null : (
            <div data-testid="request-asks">
              <dt>{t("request.asks")}</dt>
              <dd>{pick(preview.asks, lang)}</dd>
            </div>
          )}
          {gives === null ? null : (
            <div data-testid="request-gives">
              <dt>{t(request.verb === "promise" ? "request.promises" : "request.gives")}</dt>
              <dd>{pick(gives, lang)}</dd>
            </div>
          )}
          <Hurdles preview={preview} lang={lang} />
        </dl>
        <Reasons preview={preview} lang={lang} late={late} />
      </Terms>
      <div class="request-buttons">
        <button type="button" class="ink-frame" ref={confirm} data-testid="request-confirm" disabled={sending || owing} title={owing ? t("talk.time.paying") : undefined} onKeyDown={notHeld} onClick={() => flows.confirm()}>
          <span>{sending ? t("request.sending") : t("request.confirm")}</span>
        </button>
        <InkAct seed="request-cancel" data-testid="request-cancel" disabled={sending} onClick={() => flows.cancel()}>
          {t("request.cancel")}
        </InkAct>
      </div>
    </>
  );
}

/**
 * What a sentence was heard to mean, without a closing full stop: the offer for a request or a promise, the core's words of the
 * act for a question and for something told, and the button's word for taking leave.
 */
function meantLabel(request: Extract<RequestState, { phase: "preview" | "sending" }>, lang: Lang): string {
  const name = request.verb === "entrust" || request.verb === "promise" || request.preview === null ? request.offer.name : request.preview.asks;
  return bare(pick(name, lang));
}

/** The card of a sentence the player typed: their words, and of what the card of the act says only what the title does not. */
function TypedPreview({ request, flows, lang, late, owing }: { request: Extract<RequestState, { phase: "preview" | "sending" }>; flows: Flows; lang: Lang; late: string | null; owing: boolean }) {
  const { preview } = request;
  const sending = request.phase === "sending";
  const label = meantLabel(request, lang);
  const more = (name: Name): boolean => bare(pick(name, lang)) !== label;
  const asks = preview === null || request.verb === "promise" || !more(preview.asks) ? null : preview.asks;
  const offered = preview === null ? null : request.verb === "promise" ? (preview.gives ?? preview.asks) : preview.gives;
  const gives = offered !== null && more(offered) ? offered : null;
  // What stands in the way and how likely a yes is: for a request and a promise, else where something does stand in the way.
  const hurdles = preview !== null && (request.verb === "entrust" || request.verb === "promise" || preview.blockers.length > 0) ? preview : null;
  // Taking leave does not wait for the minutes of the last act, as the button for it does not.
  const held = owing && request.verb !== "leave";
  const confirm = useConfirmFocus();
  return (
    <>
      <Terms>
        <p class="request-reply request-words" data-testid="request-words">
          {request.words}
        </p>
        <StaleNote request={request} />
        {asks === null && gives === null && hurdles === null ? null : (
          <dl class="request-facts">
            {asks === null ? null : (
              <div data-testid="request-asks">
                <dt>{t("request.asks")}</dt>
                <dd>{pick(asks, lang)}</dd>
              </div>
            )}
            {gives === null ? null : (
              <div data-testid="request-gives">
                <dt>{t(request.verb === "promise" ? "request.promises" : "request.gives")}</dt>
                <dd>{pick(gives, lang)}</dd>
              </div>
            )}
            {hurdles === null ? null : <Hurdles preview={hurdles} lang={lang} />}
          </dl>
        )}
        {preview === null ? null : <Reasons preview={preview} lang={lang} late={late} />}
      </Terms>
      <div class="request-buttons">
        <button type="button" class="ink-frame" ref={confirm} data-testid="request-confirm" disabled={sending || held} title={held ? t("talk.time.paying") : undefined} onKeyDown={notHeld} onClick={() => flows.confirm()}>
          <span>{sending ? t("request.sending") : t("typed.confirm")}</span>
        </button>
        <InkAct seed="request-cancel" data-testid="request-cancel" disabled={sending} onClick={() => flows.reword()}>
          {t("typed.reword")}
        </InkAct>
      </div>
    </>
  );
}

/** A request that waits for the player, in the place of the log: what it asks, and the words that send it. */
function RequestCard({ request, flows, lang, scene, late, owing }: { request: Exclude<RequestState, { phase: "result" }>; flows: Flows; lang: Lang; scene: Scene | null; late: (minutes: number | null) => string | null; owing: boolean }) {
  const name = personName(scene, lang, request.npc);
  const meant = request.words !== undefined && (request.phase === "preview" || request.phase === "sending") ? meantLabel(request, lang) : null;
  return (
    <section
      class="request"
      data-testid="request-card"
      data-phase={request.phase}
      data-verb={request.verb}
      data-offer={request.offer.id}
      data-typed={request.words === undefined ? undefined : true}
      data-cost={"preview" in request ? (request.preview?.cost ?? "") : ""}
      aria-live="polite"
      onKeyDown={(event: KeyboardEvent) => {
        // Escape on the card of a sentence is "Reword".
        if (event.key !== "Escape" || request.phase !== "preview" || request.words === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        flows.reword();
      }}
    >
      {request.phase === "sending" ? null : <CloseCorner label={t("request.cancel")} testid="request-dismiss" onClose={() => flows.dismiss()} />}
      <h3 class="request-title">
        {meant === null ? t(request.verb === "promise" ? "request.title.promise" : "request.title", { name }) : t("typed.mean", { label: lang === "en" ? lowerFirst(meant) : meant })}
      </h3>
      {request.phase === "loading" ? (
        <p class="request-loading" data-testid="request-loading">
          {t("request.loading")}
        </p>
      ) : request.phase === "failed" ? (
        <>
          <p class="request-failed" data-testid="request-failed" role="status">
            {t("request.failed")}
          </p>
          <div class="request-buttons">
            <button type="button" class="ink-frame" data-testid="request-retry" onClick={() => flows.retry()}>
              {t("request.retry")}
            </button>
            <InkAct seed="request-cancel" data-testid="request-cancel" onClick={() => flows.cancel()}>
              {t("request.cancel")}
            </InkAct>
          </div>
        </>
      ) : request.words !== undefined ? (
        <TypedPreview key={request.actionId} request={request} flows={flows} lang={lang} late={late(request.preview?.cost ?? null)} owing={owing} />
      ) : request.preview === null ? null : (
        <Preview key={request.actionId} request={request} preview={request.preview} flows={flows} lang={lang} late={late(request.preview.cost)} owing={owing} />
      )}
    </section>
  );
}

/** Whether a request is for a sentence whose first preview is on its way: no card yet, the box says the person is listening. */
function comingOfWords(request: RequestState): boolean {
  return request.phase === "loading" && request.words !== undefined && !request.stale;
}

/** The request the sheet shows: one that waits for the player or for the core, with this person. An answered one is in the log. */
function pending(request: RequestState | null, npc: string): Exclude<RequestState, { phase: "result" }> | null {
  return request === null || request.phase === "result" || request.npc !== npc || comingOfWords(request) ? null : request;
}

// --- The talk area ----------------------------------------------------------------------------------------------

export interface TalkAreaProps {
  lang: Lang;
  scene: Scene | null;
  frame: ViewFrame | null;
  play: Play;
  /** The verbs the world offers now (`hud.verbs`). */
  enabled: ReadonlySet<string>;
  entries: readonly NotebookEntry[];
}

/** How long the reason an act is greyed for stays over the acts, in milliseconds. */
const OFF_MS = 5000;

/** The reason an act is not on offer, in words. The core gives a code; a code the page has no words for is said in a general line. */
export function offWords(reason: string, verb: string, name: string): string {
  if (reason === "not_yet" && verb === "ask_source") return t("talk.off.not_yet.ask_source");
  return isOffReason(reason) ? t(`talk.off.${reason}`, { name }) : t("talk.off.other");
}

/**
 * The talk on its sheet, in three parts: a head that says who it is with, a body with what has been said, or the list or request that takes its
 * place for a while, and a foot with what can be done. The row of acts is at the bottom of the sheet, which grows upwards, so that each act
 * stays where it is. After a person has had to go the sheet keeps what was said, until the player puts it away.
 */
export function TalkArea({ lang, scene, frame, play, enabled, entries }: TalkAreaProps) {
  const talk = play.state.talk;
  const record = talk ?? play.state.gone;
  const gone = talk === null && record !== null;
  const partner = record?.npc ?? "";
  const frameTalk: FrameTalk | null = talk === null ? null : (frame?.player?.talk ?? null);
  const costs = frameTalk?.costs ?? null;
  const more = frameTalk?.more ?? null;
  const player = frame?.player ?? null;
  const hud = frame?.hud ?? {};
  // While an act is being paid for the acts wait, so that they do not pile up; leaving does not.
  const owing = play.owing;
  const name = personName(scene, lang, partner);
  const person = scene?.cast.find((p) => p.id === partner) ?? null;
  /** Whether an act of this many minutes runs to the hour the person has to go. */
  const late = (minutes: number | null): string | null => (frame !== null && runsPastLeaving(frame.time, frameTalk?.leavesAt ?? null, minutes) ? willGo(name) : null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [sourceEntry, setSourceEntry] = useState<string | null>(null);
  /** The list of the others has the request on the button too, where a task's button opened it. */
  const [entrustAll, setEntrustAll] = useState(false);
  /** The list of questions is lit for a moment when a task's button has asked for a question. */
  const [flash, setFlash] = useState(false);
  /** What that button asked about, where it names one, so that the list puts it first. */
  const [wanted, setWanted] = useState<string | null>(null);
  /** The act that is greyed and was pressed: the reason it is greyed for is read from the frame when it is shown, and goes with it. */
  const [off, setOff] = useState<string | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const panelNow = useRef(panel);
  panelNow.current = panel;
  /** Closes the list and gives the keyboard back to the button that opened it. */
  const close = useCallback(() => {
    const open = panelNow.current;
    setPanel(null);
    if (open === null) return;
    const opener = sheet.current?.querySelector<HTMLElement>(`[data-testid="${OPENER[open]}"]`) ?? sheet.current?.querySelector<HTMLElement>(`[data-testid="verb-${open}"]`);
    opener?.focus({ preventScroll: true });
  }, []);
  const flows = play.flows;
  const verbsOff = readVerbsOffAny(hud);
  const gift = readGiftHud(hud);
  const relation = frame?.relations.get(partner);
  const on = (verb: string): boolean => play.playing && enabled.has(verb);
  const items = contextItems(more, flows.state.declined);
  // Who the person is, where this is the first talk with them: it stays on the sheet as long as the talk does.
  const meeting = useFirstMeeting(frame, frame?.player?.talk?.npc ?? null).meeting;
  const introduced = useRef<string | null>(null);
  if (talk !== null) introduced.current = meeting === talk.npc ? meeting : null;
  const met = introduced.current === partner ? person : null;

  // Clear the previous conversation before the new buttons accept their first press.
  useLayoutEffect(() => {
    setPanel(null);
    setOff(null);
  }, [partner, gone]);

  // A task's button asked for a verb of this talk: open its list as soon as the talk is on. A task that names the request has it ready, with its
  // preview, when the town puts it forward to this person now; else the list is opened, as for a task that names only the thing.
  const wish = flows.state.suggest?.npc === partner && talk !== null ? flows.state.suggest.verb : null;
  useEffect(() => {
    if (wish === null || talk === null) return;
    const asked = flows.state.suggest;
    const verb = flows.takeSuggestion(partner);
    const ready =
      verb === "entrust" && asked?.request != null
        ? requestOffer(player?.offers.entrust ?? [], asked.request, asked.target ?? null)
        : verb === "promise" && asked?.kind === "keep" && asked.item != null
          ? keepOffer(player?.offers.promise ?? [], asked.item)
          : null;
    if (ready !== null) {
      setPanel(null);
      flows.begin(verb === "promise" ? "promise" : "entrust", partner, { id: ready.id, name: ready.name, body: ready.body });
    } else if (verb === "tell") setPanel("tell");
    else if (verb === "gift") setPanel("gift");
    else if (verb === "gift_off") {
      // A sentence asked to give something that cannot be given now: the talk says why, as for a press on the greyed button.
      setPanel(null);
      setOff("gift");
    }
    else if (verb === "entrust") {
      // A task that asks for the thing and names no request is asking for the one request the town puts forward, which is the red slip's. A task that
      // names a request the town does not put forward now gets the list of everything that can be asked, the one on the button included.
      if (asked?.request == null && more?.askFor != null) flows.begin("entrust", partner, more.askFor);
      else {
        setEntrustAll(true);
        setPanel("entrust");
      }
    }
    else if (verb === "promise") setPanel("give");
    else if (verb === "ask_source") {
      setSourceEntry(asked?.item ?? null);
      setPanel("askSource");
    }
    else if (verb === "ask") {
      setPanel("ask");
      setFlash(true);
      setWanted(asked?.item ?? null);
    }
  }, [wish, talk === null, partner]);
  useEffect(() => {
    if (panel !== "entrust") setEntrustAll(false);
    if (panel !== "ask") setWanted(null);
  }, [panel]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(false), 2400);
    return () => clearTimeout(timer);
  }, [flash]);
  useEffect(() => {
    if (off === null) return;
    const timer = setTimeout(() => setOff(null), OFF_MS);
    return () => clearTimeout(timer);
  }, [off]);

  // A list of choices does not outlive the offer it was opened for, nor the moment the world stands still. What there is of the person is read at any time.
  const open =
    panel === null ||
    panel === "about" ||
    (!gone &&
      !owing &&
      (panel === "ask" || panel === "entrust" || panel === "tell"
        ? on(panel)
        : panel === "gift"
          ? enabled.has("gift")
          : panel === "askSource"
            ? on("ask_source") || on("askSource")
            : panel === "rest"
              ? items.length > 1
              : true));
  useEffect(() => {
    if (!open) setPanel(null);
  }, [open]);

  // The keyboard stays on the sheet: where what had it is gone or cannot be pressed, the sheet takes it, and Tab goes on from there.
  const held = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const had = held.current;
    if (had === null || (had.isConnected && !(had as HTMLButtonElement).disabled)) return;
    if (document.activeElement !== null && document.activeElement !== document.body && document.activeElement !== had) return;
    held.current = null;
    sheet.current?.focus({ preventScroll: true });
  });
  useEffect(() => {
    const away = (event: PointerEvent): void => {
      if (!(event.target instanceof Node) || sheet.current?.contains(event.target) !== true) held.current = null;
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, []);
  const dismissButton = useRef<HTMLButtonElement>(null);
  // The person has gone: the one button has the keyboard, unless the player is somewhere else.
  useLayoutEffect(() => {
    if (!gone) return;
    const active = document.activeElement;
    if (active === null || active === document.body || sheet.current?.contains(active) === true) dismissButton.current?.focus({ preventScroll: true });
  }, [gone]);

  if (record === null) return null;
  const card = gone ? null : pending(flows.state.request, partner);
  const short = open && (panel !== null || card !== null);
  const thinking = !gone && play.isThinking(partner);
  const line = thinking ? t("talk.thinking", { name }) : currentLine({ lang, scene, frame, play, tick: play.now, selectedId: null }, partner);
  // Nothing has been said yet: the body has the line that says the person is listening, and not the log.
  const empty = record.lines.length === 0 && record.opening === undefined;
  // The line that only asks what to say is not a sentence of the person's: it goes while a list or a request has the body.
  const prompting = !thinking && line === t("talk.prompt", { name });
  const content = JSON.stringify([lang, met?.id ?? null, record.opening ?? null, record.openingCame ?? null, record.lines.map((l) => [l.who === "them" ? [l.text, l.tail ?? null] : null, l.came ?? null]), thinking, short]);

  const cancelRequest = (): void => {
    // Starting something else puts away a request that was not confirmed.
    if (flows.state.request !== null && flows.state.request.phase !== "sending") flows.cancel();
  };

  /** Whether the card on show is the one that this button opens, which the button then closes. */
  const showing = (verb: "entrust" | "promise", offer: string): boolean => panel === null && card !== null && card.phase !== "sending" && card.words === undefined && card.verb === verb && card.offer.id === offer;

  const press = (verb: Main): void => {
    setOff(null);
    if (verb === "leave") {
      setPanel(null);
      flows.cancel();
      play.leave();
      return;
    }
    // With one request put forward the button asks for it; with none, or to ask for another, the list is the way.
    if (verb === "entrust" && more?.askFor != null && showing("entrust", more.askFor.id)) {
      flows.cancel();
      return;
    }
    cancelRequest();
    if (verb === "entrust" && more?.askFor != null) {
      setPanel(null);
      flows.begin("entrust", partner, more.askFor);
      return;
    }
    setPanel((now) => (now === verb ? null : verb));
  };

  /** The core's reason an act is off, or null where it gives none. */
  const reasonOf = (verb: string): string | null => verbsOff.get(verb) ?? null;
  const wordsOf = (verb: string): string | null => {
    const reason = reasonOf(verb);
    return reason === null ? null : offWords(reason, verb, name);
  };

  const pressOff = (verb: string): void => {
    setPanel(null);
    setOff(verb);
  };

  const toggle = (next: Panel): void => {
    cancelRequest();
    setOff(null);
    setPanel((now) => (now === next ? null : next));
  };

  const chooseEntrust = (option: PickerOption, group: PickerGroup): void => {
    close();
    // What can be promised is in the list of the others too, so that a promise can be made without having been turned down first.
    flows.begin(group.id === "give" ? "promise" : "entrust", partner, { id: option.id, name: option.name, body: option.body ?? null });
  };

  const give = (item: { id: string; name: Name }): void => {
    close();
    play.gift(item.id, item.name);
  };

  /** The card of a request is on the sheet: of the buttons that ask for something the one on the row stays alone, and puts the card away again. */
  const asking = panel === null && card !== null && card.verb === "entrust";

  /** The label of a request on the button: the request put forward, or "Ask for a favour". */
  const entrustLabel = more?.askFor != null ? pick(more.askFor.name, lang) : t(LABEL.entrust);

  const mainButton = (verb: Main) => {
    const enabledNow = verb === "leave" ? play.playing : on(VERB_OF[verb]);
    const reason = enabledNow ? null : wordsOf(VERB_OF[verb]);
    const label = verb === "entrust" ? entrustLabel : t(LABEL[verb]);
    // A button the town does not offer and gives no reason for is not drawn; its place in the row stays.
    if (!enabledNow && reason === null) {
      return (
        <span key={verb} class={`act-place act-${verb}`} aria-hidden="true">
          {label}
        </span>
      );
    }
    const cost = verb === "ask" ? costs?.ask : verb === "tell" ? costs?.tell : verb === "entrust" ? costs?.entrust : null;
    const goes = enabledNow && verb !== "leave" && late(cost ?? null) !== null;
    const sig = verb === "ask" ? "topic-chips" : `verb-${verb}`;
    return (
      <button
        key={verb}
        type="button"
        class={`verb ink-act act-${verb}${panel === verb || (verb === "ask" && panel === "askSource") ? " is-open" : ""}${enabledNow ? "" : " is-off"}${goes ? " is-late" : ""}${signalClass(play, `verb-${verb}`)}${verb === "ask" ? signalClass(play, "topic-chips") : ""}`}
        data-sig={sig}
        data-testid={`verb-${verb}`}
        aria-haspopup={verb === "leave" || (verb === "entrust" && more?.askFor != null) ? undefined : "dialog"}
        aria-expanded={verb === "leave" ? undefined : panel === verb}
        aria-disabled={enabledNow ? undefined : true}
        disabled={enabledNow && verb !== "leave" && owing}
        title={reason ?? t(HINT[verb], { name })}
        onClick={() => (enabledNow ? press(verb) : pressOff(VERB_OF[verb]))}
      >
        <span>{label}</span>
        {goes ? (
          <span class="sr-only" data-testid={`late-${verb}`}>
            {willGo(name)}
          </span>
        ) : null}
        <Underline seed={verb} />
      </button>
    );
  };

  const entrustMore =
    more?.askFor != null && (on("entrust") || wordsOf("entrust") !== null) && (more.asksMore.length > 0 || more.give.preferred !== null || more.give.more.length > 0) ? (
      <button type="button" class={`ink-act verb-more act-more${panel === "entrust" ? " is-open" : ""}`} data-testid="entrust-more" aria-haspopup="dialog" aria-expanded={panel === "entrust"} disabled={owing || !on("entrust")} onClick={() => toggle("entrust")}>
        {t("asks.more")}
        <Underline seed="entrust-more" />
      </button>
    ) : null;

  const groupsOfEntrust = (): PickerGroup[] => {
    // A frame from before the keys has the town's offers to ask a person for, and those are the list.
    const list = more === null ? (player?.offers.entrust ?? []).map((offer) => ({ ...offer, status: "open" as const, task: null })) : [...(entrustAll && more.askFor !== null ? [more.askFor] : []), ...more.asksMore];
    const option = (item: (typeof list)[number]): PickerOption => ({ id: item.id, label: pick(item.name, lang), badge: item.status === "open" ? undefined : t(`asks.status.${item.status}`), name: item.name, body: item.body });
    const persuade = list.filter((item) => item.body?.kind === "persuade");
    const gives = [more?.give.preferred ?? null, ...(more?.give.more ?? [])].filter((offer): offer is Offer => offer !== null);
    return [
      { id: "asks", title: more?.askFor != null ? t("asks.others") : "", options: list.filter((item) => item.body?.kind !== "persuade").map(option) },
      { id: "persuade", title: t("asks.persuade", { name }), options: persuade.map(option) },
      { id: "give", title: t("give.title", { name }), options: gives.map((offer) => ({ id: offer.id, label: pick(offer.name, lang), name: offer.name, body: offer.body })) },
    ];
  };

  const keepNow = (keep: { offer: { id: string; name: Name; body: Record<string, unknown> | null } }): void => {
    if (showing("promise", keep.offer.id)) {
      flows.cancel();
      return;
    }
    close();
    cancelRequest();
    flows.begin("promise", partner, keep.offer);
  };

  const topicContext: TopicContext = { partner, slice: play.slice, entries, fresh: play.state.fresh, asked: flows.askedOf(partner), wanted };
  const followUps = frontierEntries((frame?.raw as Record<string, unknown> | undefined)?.notebook, partner)
    .map((id) => entries.find((e) => e.id === id))
    .filter((e): e is NotebookEntry => e !== undefined);
  const giftOpen = gift !== null && (enabled.has("gift") || verbsOff.has("gift"));
  const giftOff = giftOpen && !enabled.has("gift") ? wordsOf("gift") : null;

  const giftButton =
    gift === null ? null : !giftOpen ? (
      <span class="act-place act-gift" aria-hidden="true">
        {t("gift.open")}
      </span>
    ) : (
      <button type="button" class={`verb ink-act gift-open act-gift${giftOff === null ? "" : " is-off"}${panel === "gift" ? " is-open" : ""}${signalClass(play, "verb-gift")}`} data-testid="gift-open" data-sig="verb-gift" aria-disabled={giftOff === null ? undefined : true} aria-expanded={panel === "gift"} title={giftOff ?? t("gift.hint", { name })} onClick={() => (giftOff === null ? toggle("gift") : pressOff("gift"))}>
        <span>{t("gift.open")}</span>
        <Underline seed="gift" />
      </button>
    );

  // The button of a task that only opens a list rests while that list is on the sheet, where a press on it would change nothing.
  const opened = (verb: string | undefined): boolean => panel !== null && verb !== undefined && TASK_LIST[verb] === panel;
  // The request that the row has a button for is not said a second time by the button of its task.
  const drawn = on("entrust") || wordsOf("entrust") !== null ? (more?.askFor ?? null) : null;
  const tasks = gone ? [] : personTasks(play, play.slice, partner).filter((task) => !asksFor(task.action, drawn) && !(asking && task.action?.verb === "entrust"));
  // Which of the acts would run past the hour, said once over the row where the body does not say it.
  const lateAct = !gone && ((on("ask") && late(costs?.ask ?? null) !== null) || (on("tell") && late(costs?.tell ?? null) !== null) || (on("entrust") && late(costs?.entrust ?? null) !== null));
  const saidLate = panel === "ask" || (card !== null && card.phase === "preview" && late(card.preview?.cost ?? null) !== null);
  const why = off === null ? null : wordsOf(off);
  const role = person === null ? null : roleText(person, lang);

  return (
    <section
      ref={sheet}
      class={`talk-area${gone ? " talk-gone" : ""}`}
      data-testid={gone ? "talk-gone" : "talk-area"}
      data-npc={partner}
      aria-label={t("talk.with", { name })}
      tabIndex={-1}
      onFocusIn={(event: FocusEvent) => {
        held.current = event.target as HTMLElement;
      }}
      onFocusOut={(event: FocusEvent) => {
        if (event.relatedTarget instanceof Node && sheet.current?.contains(event.relatedTarget) !== true) held.current = null;
      }}
    >
      {costs === null ? null : (
        <p class="talk-area-note" data-testid="talk-time-note" data-paying={owing}>
          {owing ? t("talk.time.paying") : t("talk.time2")}
        </p>
      )}
      <div class="talk-head" data-testid="talk-head">
        <strong class="talk-name" data-testid="talk-name">
          {name}
        </strong>
        {role === null ? null : <span class="talk-role">{role}</span>}
        {relation === undefined ? null : <Hearts value={relation.hearts} size="m" onOpen={() => play.openHearts(partner)} />}
        {person === null ? null : (
          <button type="button" class={`ink-act talk-about${panel === "about" ? " is-open" : ""}`} data-testid="talk-about" aria-haspopup="dialog" aria-expanded={panel === "about"} onClick={() => setPanel((now) => (now === "about" ? null : "about"))}>
            {t("person.details", { name })}
            <Underline seed="about" />
          </button>
        )}
        {gone ? (
          <p class="talk-gone-note" data-testid="talk-gone-note" role="status">
            {t("talk.gone", { name })}
          </p>
        ) : (
          <TalkBadge play={play} scene={scene} lang={lang} />
        )}
        {frameTalk?.account === undefined ? null : (
          <p class="talk-account" data-testid="talk-account" title={pick(frameTalk.account, lang)}>
            <span class="talk-account-label">{t("talk.account")}</span>
            {pick(frameTalk.account, lang)}
          </p>
        )}
      </div>
      <div class="talk-body">
        <Said partner={partner} short={short} content={content}>
          <TalkLog
            record={record}
            met={met}
            name={name}
            lang={lang}
            scene={scene}
            onPoint={(npc) => play.pointTo(npc, partner)}
            onSeek={(npc) => play.seek(npc, partner)}
            entries={entries}
            onSource={gone ? null : (entry, subject) => play.askSource(entry, subject)}
            onFollowUp={
              gone
                ? null
                : (said, follow) => {
                    if (said.came?.result !== undefined) said.came.result.follow = null;
                    close();
                    cancelRequest();
                    flows.begin("entrust", partner, follow);
                  }
            }
            signal={(key) => signalClass(play, key)}
          />
          <p class={`dialogue-line${empty || thinking ? "" : " sr-only"}${prompting ? " is-prompt" : ""}`} data-testid="dialogue-line" data-thinking={thinking} aria-live="polite">
            {line}
          </p>
        </Said>
        {!short ? null : (
          <div class="talk-panel" data-testid="talk-panel">
            {panel === "about" && person !== null && scene !== null ? <About person={person} frame={frame} scene={scene} play={play} lang={lang} onClose={close} /> : null}
            {panel === "ask" ? (
              <AskPanel
                topics={player?.topics ?? []}
                context={topicContext}
                lang={lang}
                partner={partner}
                followUps={followUps}
                disabled={owing}
                willGo={late(costs?.ask ?? null)}
                flash={flash}
                signal={play.guide.signal("topic-chips")}
                onAsk={(topic) => {
                  close();
                  cancelRequest();
                  play.ask(topic.id, topic.name);
                }}
                onFollow={(entry) => {
                  close();
                  cancelRequest();
                  play.askSource(entry.id, entry.text);
                }}
                onClose={close}
              />
            ) : null}
            {panel === "tell" ? (
              <SayPanel
                entries={entries}
                offers={player?.offers.tell ?? []}
                lang={lang}
                name={name}
                disabled={owing}
                onTell={(entry, how) => {
                  close();
                  play.other("tell", { entry: entry.id, how }, entry.text);
                }}
                onClose={close}
              />
            ) : null}
            {panel === "entrust" ? <Picker inline testId="picker-entrust" title={t("asks.title", { name })} groups={groupsOfEntrust()} empty={t("picker.other.empty")} onPick={(option, group) => chooseEntrust(option, group)} onClose={close} /> : null}
            {panel === "askSource" ? (
              <Picker
                inline
                testId="picker-askSource"
                title={t("picker.source.title2")}
                groups={sourceGroups(entries, lang, sourceEntry)}
                empty={t("picker.source.empty2")}
                onPick={(option) => {
                  close();
                  play.askSource(option.id, option.name);
                }}
                onClose={close}
              />
            ) : null}
            {panel === "give" && more !== null ? (
              <GivePanel
                give={more.give}
                name={name}
                lang={lang}
                onPromise={(offer) => {
                  close();
                  flows.begin("promise", partner, offer);
                }}
                onGift={() => setPanel("gift")}
                onClose={close}
              />
            ) : null}
            {panel === "rest" ? (
              <RestPanel
                items={items}
                name={name}
                lang={lang}
                onKeep={keepNow}
                onGive={() => setPanel("give")}
                onAccept={(wants) => {
                  close();
                  flows.accept(partner, wants);
                }}
                onClose={close}
              />
            ) : null}
            {panel === "gift" && gift !== null ? <GiftPanel gift={gift} relation={relation} name={name} lang={lang} disabled={owing} onGive={give} onClose={close} /> : null}
            {panel === null && card !== null ? <RequestCard request={card} flows={flows} lang={lang} scene={scene} late={late} owing={owing} /> : null}
          </div>
        )}
      </div>
      <div class="talk-foot">
        {gone ? (
          <div class="verbs verbs-talk">
            <button type="button" class="verb ink-act act-leave" ref={dismissButton} data-testid="request-close" onKeyDown={notHeld} onClick={() => play.putAway()}>
              <span>{t("request.close")}</span>
              <Underline seed="request-close" />
            </button>
          </div>
        ) : (
          <>
            <div class="talk-put">
              {tasks.map((task) => (
                <InkAct key={task.id} seed={task.id} class="talk-task" data-testid="person-task" data-id={task.id} data-verb={task.action?.verb} disabled={owing || opened(task.action?.verb)} onClick={() => play.flows.run(task)}>
                  {actionLabel(task, scene, lang)}
                </InkAct>
              ))}
              {panel === null && !owing ? <ClerkRequest play={play} frame={frame} npc={partner} /> : null}
              <ContextRow
                signal={(key) => signalClass(play, key)}
                items={items}
                name={name}
                lang={lang}
                disabled={owing}
                restOpen={panel === "rest"}
                onAccept={(wants) => {
                  setPanel(null);
                  cancelRequest();
                  flows.accept(partner, wants);
                }}
                onDecline={(wants) => flows.decline(wants)}
                onKeep={keepNow}
                onGive={() => toggle("give")}
                onRest={() => toggle("rest")}
              />
            </div>
            {play.canType && card?.words === undefined ? <TypedBox lang={lang} play={play} npc={partner} name={name} /> : null}
            {why === null ? null : (
              <p class="talk-off" data-testid="talk-off" data-verb={off} role="status">
                {why}
              </p>
            )}
            {lateAct && !saidLate ? (
              <p class="talk-late" data-testid="talk-late" role="note">
                <span aria-hidden="true">※ </span>
                {willGo(name)}
              </p>
            ) : null}
            <div class="verbs verbs-talk" role="group" aria-label={t("dialogue.inTalk")} data-testid="talk-verbs">
              {mainButton("ask")}
              {mainButton("entrust")}
              {asking ? null : entrustMore}
              {mainButton("tell")}
              {giftButton}
              {mainButton("leave")}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
