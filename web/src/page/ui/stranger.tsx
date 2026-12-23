import { useCaseSound } from "./case-sound.tsx";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { getLang, t, type MessageKey } from "../../i18n/index.ts";
import { dayOf, hourOf } from "../lantern-days.ts";
import { readPref, writePref } from "../storage.ts";
import { advance, caseBookmark, canNegotiate, appointments, beginCase, calls, drawCase, lacking, parts, pedlar, queries,
  questions, remark, resumeCase, suppers, told, topics,
  type Call, type CaseFile, type Move, type Note, type Query, type Say, type Supper } from "../stranger.ts";
import { CloseCorner, InkAct } from "./ink.tsx";
import { TurnBar, useMoreBelow } from "./more-below.tsx";
import { StrangerLamp } from "./stranger-lamp.tsx";
import { StrangerTable } from "./stranger-table.tsx";

const BOOKMARK = "stranger-2";
/** The name under which the earlier editions kept their bookmark. It is read where there is no other, and not written. */
const OLD_BOOKMARK = "stranger-1";
const speakers = {
  manager: "lost.manager", visitor: "stranger.visitor", zhou: "days.zhou", craft: "lost.maker",
  tea: "days.teaOwner", pedlar: "stranger.pedlar", boat: "stranger.he", guest: "stranger.visitor",
} as const;
const sources: Partial<Record<Note, keyof typeof speakers>> = {
  sent: "zhou", mark: "pedlar", mass: "pedlar", seen: "pedlar", craft: "craft", bind: "craft", paste: "craft",
  walkout: "zhou", nod: "zhou", ticket: "boat", empty: "boat", silence: "guest", vague: "guest", hurry: "guest",
  years: "guest", proper: "guest", sulk: "guest", early: "guest", indoors: "guest",
};
/** What the manager says to put each question over supper. */
const overSupper = { home: "stranger.prompt.guest", name: "stranger.prompt.name", lantern: "stranger.prompt.lantern" } as const;
const line = (who: keyof typeof speakers, key: MessageKey) =>
  <p class="lost-line"><strong>{t(speakers[who])}</strong>{t(key)}</p>;
function entry(n: Note) {
  const source = sources[n];
  return <>{source && <strong>{t(speakers[source])}　</strong>}{t(`stranger.note.${n}`)}</>;
}
/** The notebook, the newest note first. */
const newestFirst = (s: CaseFile) => [...s.notes].reverse();

/** Why a note is not taken for the question chosen. */
function turnedAway(query: Query, note: Note) {
  const topic = topics[note];
  if (topic === "own" || topic === "paste" || topic === "silence") return t(`stranger.aside.${topic}`);
  return t("stranger.aside", { topic: t(`stranger.topic.${topic}`), about: t(`stranger.about.${query}`) });
}

type Props = { s: CaseFile; act(move: Move): void };

function Journal({ s, act, refused }: Props & { refused: ReadonlySet<string> }) {
  // In edition 3 the notes can be taken once there is a question for them to back.
  const choosing = s.stage === "notes" && !s.doubt && (s.edition !== 3 || s.query !== null);
  return <section class="stranger-journal">
    <h2>{t("days.ledger")}</h2>
    {newestFirst(s).map(n => choosing ?
      <button key={n} type="button" class={refused.has(`${s.query} ${n}`) ? "refused" : undefined} aria-pressed={s.cited.includes(n)}
        data-testid={`stranger-cite-${n}`} onClick={() => act(`cite-${n}`)}>{entry(n)}</button> :
      <p key={n} class={s.cited.includes(n) ? "chosen" : ""}>{entry(n)}</p>)}
  </section>;
}

function Visits({ s, act }: Props) {
  const choices = appointments(s);
  if (!choices.length) return null;
  const boat = choices.find(a => a.id === "boat");
  const hints = s.stage === "visits";
  return <>
    {s.stage === "notes" && <>
      {choices.some(a => !a.late) && <h3>{t("stranger.more")}</h3>}
      {boat && <p>{t(boat.late ? "stranger.lateBoat" : "stranger.deadline")}</p>}
      {choices.some(a => a.id === "guest" && a.late) && <p>{t("stranger.lateSupper")}</p>}
    </>}
    <div class="days-jobs">{choices.map(({ id, start, end, late }) => <div key={id} class="stranger-call">
      <button type="button" disabled={late} class="ink-frame lost-choice" data-testid={`stranger-${id}`}
        aria-describedby={hints ? `stranger-hint-${id}` : undefined} onClick={() => act(id)}>
        {t(`stranger.visit.${id}`)} <small>{hourOf(start)} – {hourOf(end)}</small>
      </button>
      {hints && <p class="stranger-hint" id={`stranger-hint-${id}`} data-testid={`stranger-hint-${id}`}>{t(`stranger.hint.${id}`)}</p>}
    </div>)}</div>
  </>;
}

/**
 * Turns the page that `el` stands on just far enough to have all of it above the phrase at the foot, and to a place where the page begins with a
 * whole part of it.
 */
function bring(el: Element | null | undefined): void {
  const leaf = el?.closest(".stranger-leaf");
  if (!el || !leaf) return;
  const page = leaf.getBoundingClientRect();
  const { top, bottom } = el.getBoundingClientRect();
  const under = bottom - page.bottom + (parseFloat(getComputedStyle(leaf).scrollPaddingBottom) || 0);
  if (top < page.top) leaf.scrollTop += top - page.top;
  else if (under > 0) {
    const starts = Array.from(leaf.querySelectorAll(".lost-story > *, .stranger-query, .stranger-slot"), part => part.getBoundingClientRect().top - page.top);
    leaf.scrollTop += starts.find(start => start >= under) ?? under;
  }
}

/** The two steps of the sixth day in edition 3: the question, then the two notes that back it. */
function Inquiry({ s, act, say }: Props & { say: Say | null }) {
  const short = lacking(s);
  // Where the page is too short for them, what it has to say is brought into view, and so is the way to the inn once two notes are taken.
  const said = useRef<HTMLDivElement>(null);
  const way = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => bring(said.current?.lastElementChild), [say, short]);
  useLayoutEffect(() => {
    if (s.query && s.cited.length === 2) bring(way.current);
  }, [s.query, s.cited]);
  return <>
    <p class="stranger-step" id="stranger-pick-query">{t("stranger.pick.query")}</p>
    <div class="stranger-queries" role="radiogroup" aria-labelledby="stranger-pick-query">
      {queries.map(q => <label key={q} class="ink-frame lost-choice stranger-query">
        <input type="radio" name="stranger-query" data-testid={`stranger-query-${q}`} checked={s.query === q} onChange={() => act(q)} />
        {t(`stranger.query.${q}`)}
      </label>)}
    </div>
    <p class="stranger-step">{t("stranger.pick.notes")}</p>
    <div class="stranger-slots">
      {[0, 1].map(i => {
        const n = s.cited[i];
        return <p key={i} class={n ? "stranger-slot filled" : "stranger-slot"} data-testid={`stranger-slot-${i + 1}`}>{n && entry(n)}</p>;
      })}
    </div>
    <div class="stranger-say" data-testid="stranger-say" ref={said}>
      {say && "aside" in say ? <p>{turnedAway(s.query!, say.aside)}</p> :
        say ? <>{say.quarter && <p>{t("stranger.quarter")}</p>}<p>{t(`stranger.short.${say.short}`)}</p></> :
          short && <p>{t(`stranger.short.${short}`)}</p>}
    </div>
    <button type="button" class="ink-frame lost-choice" data-testid="stranger-ask" ref={way} disabled={!s.query || s.cited.length < 2}
      onClick={() => act("ask")}>{t("stranger.go")}</button>
  </>;
}

function Scene({ s, act, say, again }: Props & { say: Say | null; again(): void }) {
  const { edition, stage, selected, route, notes, cited, decision, moves } = s;
  const day = dayOf(s.time);
  const button = (id: Move, key: MessageKey, disabled = false) =>
    <button type="button" disabled={disabled} class="ink-frame lost-choice" data-testid={`stranger-${id}`} onClick={() => act(id)}>{t(key)}</button>;
  const link = (id: Move, key: MessageKey) =>
    <InkAct seed={id} data-testid={`stranger-${id}`} onClick={() => act(id)}>{t(key)}</InkAct>;
  const settlements = () => <>
    {canNegotiate(s) && button("terms", `stranger.settle.${route}`)}
    {button("refund", "stranger.refund")}
    {button("hire", `stranger.hire.${route}`)}
  </>;
  if (s.doubt) return <>
    <p class="lost-quote" data-testid="stranger-doubt">{t(`stranger.doubt.${s.doubt}`)}</p>
    {s.doubt === "check" && <p>{t(route === "fugitive" && !notes.includes("slip") ? "stranger.follow.portrait" : `stranger.follow.${route}`)}</p>}
    {button("back", "stranger.back")}
  </>;
  switch (stage) {
    case "lamp": return <>
      <p>{t("stranger.first")}</p>
      {line("zhou", "stranger.show")}
      {line("visitor", "stranger.boast")}
      <p class="lost-quote">{selected ? entry(selected) : t("stranger.inspect")}</p>
      {selected && button("deposit", "stranger.deposit")}
    </>;
    case "receipt": return <>
      {line("zhou", "stranger.uneasy")}
      {line("manager", "stranger.paidQuestion")}
      {line("zhou", "stranger.paidReply")}
      <p class="lost-quote">{t("stranger.receipt")}</p>
      <p>{t("stranger.certain")}</p>
      {button("paid", "stranger.paid")}{button("rumour", "stranger.rumour")}
    </>;
    case "tea": return <>
      {edition === 3 && line("zhou", "stranger.ease")}
      {line("tea", "stranger.tea")}
      <p>{t("stranger.opportunity")}</p>
      <p>{t("stranger.path")}</p>
      {button("pedlar", "stranger.consult")}{button("survey", "stranger.miss")}
    </>;
    case "compare": {
      const said = pedlar[route];
      const added = button("added", `stranger.added.${route}`);
      const echo = button("echo", `stranger.echo.${route}`);
      return <>
        <div>{line("manager", "stranger.askPrior")}{line("tea", `stranger.tale.${route}`)}</div>
        <div>{line("manager", "stranger.askActual")}{line("pedlar", `stranger.note.${said}`)}</div>
        <p>{t("stranger.which")}</p>
        {route === "master" ? <>{added}{echo}</> : <>{echo}{added}</>}
      </>;
    }
    case "visits": return <>
      {day === 4 && (moves.includes("pedlar") ? <p>{t("stranger.correct")}</p> : <p>{t("stranger.missed")}</p>)}
      <p>{t(day === 4 ? "stranger.agenda" : "stranger.lastVisit")}</p>
      <Visits s={s} act={act} />
    </>;
    case "supper": return <>
      <p>{t("stranger.supper")}</p>
      {suppers.map(q => <button key={q} type="button" class="ink-frame lost-choice" data-testid={`stranger-supper-${q}`}
        onClick={() => act(q)}>{t(overSupper[q])}</button>)}
    </>;
    case "report": {
      // Over supper the last move is the question that was put, and elsewhere it is the call.
      const last = moves.at(-1) as Call | Supper;
      const note = notes.at(-1)!;
      return <>
        {line("manager", `stranger.prompt.${last === "home" ? "guest" : last}`)}
        {note === "slip" && line("visitor", "stranger.wine")}
        <p class="lost-quote">{entry(note)}</p>
        {button("next", day === 4 ? "stranger.nextDay" : day === 5 ? "stranger.toNotes" : "stranger.goNotes")}
      </>;
    }
    case "notes": {
      // The shortcut saves its half hour until the first call of the sixth day is made.
      const early = moves.includes("survey") && moves.filter(m => calls.some(call => call === m)).length === 2;
      return <>
        {early && <p>{t("stranger.early")}</p>}
        {edition === 3 ? <Inquiry s={s} act={act} say={say} /> : <>
          <p>{t("stranger.useNotes")}</p>
          {button("ask", "stranger.ask", !cited.length)}
        </>}
        <Visits s={s} act={act} />
        {link("wait", "stranger.wait")}
        {link("rewind", "stranger.rewind")}
      </>;
    }
    case "question": return <>
      <p>{t("stranger.atInn")}</p>
      {questions.map(id => button(id, `stranger.question.${id}`))}
      {link("revise", "stranger.revise")}
    </>;
    case "reply": {
      if (edition === 3) {
        const query = s.query!;
        return <>
          {line("manager", `stranger.query.${query}`)}
          {line("visitor", `stranger.brush.${query}`)}
          <p class="lost-line"><strong>{t(speakers.manager)}</strong>
            {told(cited).map(n => t(`stranger.cite.${n}`)).join(getLang() === "zh" ? "" : " ")}</p>
          {/* The fugitive has no answer about tonight: no two notes get there. */}
          {line("visitor", `stranger.truth.${route}.${query}` as MessageKey)}
          {line("zhou", `stranger.terms.${route}`)}
          {settlements()}
        </>;
      }
      const source = cited.includes(pedlar[route]) ? pedlar[route] :
        route === "swindler" ? "ticket" : route === "master" ? "walkout" : "slip";
      const answer = route === "swindler" ? (cited.includes("mass") ? "mass" : "ticket") : route;
      return <>
        {line("manager", `stranger.present.${source}`)}
        {cited.includes(pedlar[route]) && cited.includes("craft") ? line("manager", "stranger.besides.craft") :
          cited.includes(pedlar[route]) && canNegotiate(s) && line("manager", `stranger.besides.${route}`)}
        {line("visitor", `stranger.reply.${answer}`)}
        {line("zhou", `stranger.terms.${route}`)}
        {settlements()}
      </>;
    }
    case "ending": return <>
      {decision && <p class="lost-quote" data-testid="stranger-outcome">{t(`stranger.end.${route}.${decision}`)}</p>}
      <p class="stranger-fin" data-testid="stranger-fin">{t("lost.fin")}</p>
      <div class="stranger-after">
        <button class="ink-frame lost-choice" type="button" data-testid="stranger-again" onClick={again}>{t("stranger.again")}</button>
        <p>{t("stranger.anew")}</p>
      </div>
      {link("rewind", "stranger.rewind")}
    </>;
  }
}

function Illustration({ s, act }: Props) {
  const { stage, decision, route } = s;
  const visit = stage === "report" ? s.moves.at(-1) : null;
  if (stage === "receipt" || visit === "zhou") return <StrangerTable tea={false} />;
  if (stage === "tea" || stage === "compare") return <StrangerTable tea />;
  function scene() {
    if (visit === "boat") return "ferry";
    if (stage !== "ending") return "inn";
    if (decision === "terms") return "lit";
    if (decision === "hire") return route === "swindler" ? "left" : "lit";
    return route === "swindler" && decision === "refund" ? "string" : "gone";
  }
  return <StrangerLamp scene={scene()} selected={stage === "lamp" ? s.selected : null}
    onCheck={stage === "lamp" ? act : undefined} />;
}

export function StrangerCase({ onClose }: { onClose(): void }) {
  const [s, set] = useState(() => resumeCase(readPref(BOOKMARK) ?? readPref(OLD_BOOKMARK)) ?? beginCase(drawCase()));
  // What the sixth day has to say about the last move, and the notes that a question has turned away. Neither is kept.
  const [say, setSay] = useState<Say | null>(null);
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  const sound = useCaseSound();
  const title = useRef<HTMLHeadingElement>(null);
  // A new page of the story starts at its head. A window too short for it shows that there is more: of the whole case, or, where the notebook
  // is read beside the story, of each of the two by itself.
  const turned = `${s.stage} ${s.doubt}`;
  const whole = useMoreBelow<HTMLElement>(turned);
  const left = useMoreBelow<HTMLDivElement>(turned);
  const right = useMoreBelow<HTMLDivElement>(turned);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [s.stage, s.doubt]);
  function save(next: CaseFile) {
    if (s === next) return;
    writePref(BOOKMARK, caseBookmark(next));
    if (next.stage === "ending") sound.play(next.decision === "wait" ? "moment" : "job.truth");
    else if (s.stage === "ending") sound.stop();
    set(next);
  }
  function act(move: Move) {
    const next = advance(s, move);
    const remarked = remark(s, move, next);
    setSay(remarked);
    if (remarked && "aside" in remarked) setRefused(new Set(refused).add(`${s.query} ${remarked.aside}`));
    if (move === "rewind") setRefused(new Set());
    save(next);
  }
  function again() {
    setSay(null);
    setRefused(new Set());
    save(beginCase(drawCase(s.route)));
  }
  const { edition, stage, selected } = s;
  const day = dayOf(s.time);
  const facing = stage === "notes" || stage === "question";
  return <main class={facing ? "paper-page case-book stranger facing" : "paper-page case-book stranger"} ref={whole.leaf}
    data-testid="stranger-case" data-stage={stage} aria-labelledby="stranger-title">
    <CloseCorner label={t("lost.close")} testid="stranger-close" onClose={onClose} />
    <header class="lost-header">
      <h1 id="stranger-title" tabIndex={-1} ref={title}>{t("stranger.title")}</h1>
      <ol class="days-calendar">{[1, 2, 3, 4, 5, 6, 7].map(d =>
        <li key={d} aria-current={d === day ? "step" : undefined}>{t("days.day", { d })}</li>)}</ol>
      {sound.control}
      <span data-testid="stranger-clock">{hourOf(s.time)}</span>
    </header>
    <div class="lost-spread">
      <div class="stranger-leaf" ref={left.leaf}>
        {facing ? <Journal s={s} act={act} refused={refused} /> : <div class="lost-place">
          <Illustration s={s} act={act} />
          {stage === "lamp" ? <div class="lost-items">
            {parts.map(id => <InkAct key={id} seed={id} data-testid={`stranger-${id}`} aria-pressed={selected === id}
              onClick={() => act(id)}>{t(`stranger.part.${id}`)}</InkAct>)}
          </div> : stage !== "ending" && <details class="days-ledger" key={stage}>
            <summary>{t("days.ledger")}</summary>
            {newestFirst(s).map(n => <p key={n}>{entry(n)}</p>)}
          </details>}
        </div>}
        {facing && left.more ? <TurnBar leaf={left.leaf} word={t("chips.turn")} testId="stranger-turn-notes" /> : null}
      </div>
      <div class="stranger-leaf" ref={right.leaf}>
        <article class="lost-story" aria-live="polite">
          <h2>{t(stage === "notes" && edition === 3 ? "stranger.head.settle" : `stranger.head.${stage}`)}</h2>
          <Scene s={s} act={act} say={say} again={again} />
        </article>
        {facing && right.more ? <TurnBar leaf={right.leaf} word={t("chips.turn")} testId="stranger-turn-story" /> : null}
      </div>
    </div>
    {!facing && whole.more ? <TurnBar leaf={whole.leaf} word={t("chips.turn")} testId="stranger-turn" /> : null}
  </main>;
}
