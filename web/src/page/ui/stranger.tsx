import { useCaseSound } from "./case-sound.tsx";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { t, type MessageKey } from "../../i18n/index.ts";
import { at, dayOf, hourOf } from "../lantern-days.ts";
import { readPref, writePref } from "../storage.ts";
import { advance, caseBookmark, canNegotiate, appointments, beginCase, drawCase, parts, pedlar, questions, resumeCase,
  type Call, type CaseFile, type Move, type Note } from "../stranger.ts";
import { CloseCorner, InkAct } from "./ink.tsx";
import { StrangerLamp } from "./stranger-lamp.tsx";
import { StrangerTable } from "./stranger-table.tsx";

const BOOKMARK = "stranger-1";
const speakers = {
  manager: "lost.manager", visitor: "stranger.visitor", zhou: "days.zhou", craft: "lost.maker",
  tea: "days.teaOwner", pedlar: "stranger.pedlar", boat: "stranger.he", guest: "stranger.visitor",
} as const;
const sources: Partial<Record<Note, keyof typeof speakers>> = {
  mark: "pedlar", mass: "pedlar", seen: "pedlar", craft: "craft", paste: "craft", walkout: "zhou", nod: "zhou",
  ticket: "boat", empty: "boat", silence: "guest",
};
const line = (who: keyof typeof speakers, key: MessageKey) =>
  <p class="lost-line"><strong>{t(speakers[who])}</strong>{t(key)}</p>;
function entry(n: Note) {
  const source = sources[n];
  return <>{source && <strong>{t(speakers[source])}　</strong>}{t(`stranger.note.${n}`)}</>;
}

type Props = { s: CaseFile; act(move: Move): void };

function Journal({ s, act }: Props) {
  const choosing = s.stage === "notes" && !s.doubt;
  return <section class="stranger-journal">
    <h2>{t("days.ledger")}</h2>
    {s.notes.map(n => choosing ?
      <button key={n} type="button" aria-pressed={s.cited.includes(n)} data-testid={`stranger-cite-${n}`}
        onClick={() => act(`cite-${n}`)}>{entry(n)}</button> :
      <p key={n} class={s.cited.includes(n) ? "chosen" : ""}>{entry(n)}</p>)}
  </section>;
}

function Visits({ s, act }: Props) {
  const choices = appointments(s);
  if (!choices.length) return null;
  const boat = choices.find(a => a.id === "boat");
  return <>
    {s.stage === "visits" && choices.some(a => a.id === "guest") && <p>{t("stranger.supperNotice")}</p>}
    {s.stage === "notes" && <>
      {choices.some(a => !a.late) && <h3>{t("stranger.more")}</h3>}
      {boat && <p>{t(boat.late ? "stranger.lateBoat" : "stranger.deadline")}</p>}
      {choices.some(a => a.id === "guest" && a.late) && <p>{t("stranger.lateSupper")}</p>}
    </>}
    <div class="days-jobs">{choices.map(({ id, start, end, late }) =>
    <button type="button" key={id} disabled={late} class="ink-frame lost-choice" data-testid={`stranger-${id}`} onClick={() => act(id)}>
      {t(`stranger.visit.${id}`)} <small>{hourOf(start)} – {hourOf(end)}</small>
    </button>)}</div>
  </>;
}

function Scene({ s, act }: Props) {
  const { stage, selected, route, notes, cited, decision, moves } = s;
  const day = dayOf(s.time);
  const button = (id: Move, key: MessageKey, disabled = false) =>
    <button type="button" disabled={disabled} class="ink-frame lost-choice" data-testid={`stranger-${id}`} onClick={() => act(id)}>{t(key)}</button>;
  const link = (id: Move, key: MessageKey) =>
    <InkAct seed={id} data-testid={`stranger-${id}`} onClick={() => act(id)}>{t(key)}</InkAct>;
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
    case "report": {
      const last = moves.at(-1) as Call;
      const note = notes.at(-1)!;
      return <>
        {line("manager", `stranger.prompt.${last}`)}
        {note === "slip" && line("visitor", "stranger.wine")}
        <p class="lost-quote">{entry(note)}</p>
        {button("next", day === 4 ? "stranger.nextDay" : day === 5 ? "stranger.toNotes" : "stranger.goNotes")}
      </>;
    }
    case "notes": return <>
      {moves.includes("survey") && s.time === at(6, 11, 45) && <p>{t("stranger.early")}</p>}
      <p>{t("stranger.useNotes")}</p>
      {button("ask", "stranger.ask", !cited.length)}
      <Visits s={s} act={act} />
      {link("wait", "stranger.wait")}
      {link("rewind", "stranger.rewind")}
    </>;
    case "question": return <>
      <p>{t("stranger.atInn")}</p>
      {questions.map(id => button(id, `stranger.question.${id}`))}
      {link("revise", "stranger.revise")}
    </>;
    case "reply": {
      const source = cited.includes(pedlar[route]) ? pedlar[route] :
        route === "swindler" ? "ticket" : route === "master" ? "walkout" : "slip";
      const answer = route === "swindler" ? (cited.includes("mass") ? "mass" : "ticket") : route;
      return <>
        {line("manager", `stranger.present.${source}`)}
        {cited.includes(pedlar[route]) && cited.includes("craft") ? line("manager", "stranger.besides.craft") :
          cited.includes(pedlar[route]) && canNegotiate(s) && line("manager", `stranger.besides.${route}`)}
        {line("visitor", `stranger.reply.${answer}`)}
        {line("zhou", `stranger.terms.${route}`)}
        {canNegotiate(s) && button("terms", `stranger.settle.${route}`)}
        {button("refund", "stranger.refund")}
        {button("hire", `stranger.hire.${route}`)}
      </>;
    }
    case "ending": return <>
      {decision && <p class="lost-quote" data-testid="stranger-outcome">{t(`stranger.end.${route}.${decision}`)}</p>}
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
  const [s, set] = useState(() => resumeCase(readPref(BOOKMARK)) ?? beginCase(drawCase()));
  const sound = useCaseSound();
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("main")?.scrollTo(0, 0);
  }, [s.stage, s.doubt]);
  function save(next: CaseFile) {
    if (s === next) return;
    writePref(BOOKMARK, caseBookmark(next));
    if (next.stage === "ending") sound.play(next.decision === "wait" ? "moment" : "job.truth");
    else if (s.stage === "ending") sound.stop();
    set(next);
  }
  const act = (move: Move) => save(advance(s, move));
  const { stage, selected } = s;
  const day = dayOf(s.time);
  return <main class="paper-page case-book stranger" data-testid="stranger-case" data-stage={stage} aria-labelledby="stranger-title">
    <CloseCorner label={t("lost.close")} testid="stranger-close" onClose={onClose} />
    <header class="lost-header">
      <h1 id="stranger-title" tabIndex={-1} ref={title}>{t("stranger.title")}</h1>
      <ol class="days-calendar">{[1, 2, 3, 4, 5, 6, 7].map(d =>
        <li key={d} aria-current={d === day ? "step" : undefined}>{t("days.day", { d })}</li>)}</ol>
      {sound.control}
      <span data-testid="stranger-clock">{hourOf(s.time)}</span>
    </header>
    <div class="lost-spread">
      {stage === "notes" || stage === "question" ? <Journal s={s} act={act} /> : <div class="lost-place">
        <Illustration s={s} act={act} />
        {stage === "lamp" ? <div class="lost-items">
          {parts.map(id => <InkAct key={id} seed={id} data-testid={`stranger-${id}`} aria-pressed={selected === id}
            onClick={() => act(id)}>{t(`stranger.part.${id}`)}</InkAct>)}
        </div> : stage !== "ending" && <details class="days-ledger" key={stage}>
          <summary>{t("days.ledger")}</summary>
          {s.notes.map(n => <p key={n}>{entry(n)}</p>)}
        </details>}
      </div>}
      <article class="lost-story" aria-live="polite">
        <h2>{t(`stranger.head.${stage}`)}</h2>
        <Scene s={s} act={act} />
        {stage === "ending" && <button class="ink-frame lost-choice" type="button" data-testid="stranger-again"
          onClick={() => save(beginCase(drawCase(s.route)))}>{t("stranger.again")}</button>}
      </article>
    </div>
  </main>;
}
