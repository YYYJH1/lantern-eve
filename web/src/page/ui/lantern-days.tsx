import { useCaseSound } from "./case-sound.tsx";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { t, type MessageKey } from "../../i18n/index.ts";
import { fromPreview } from "../preview-bookmark.ts";
import { OBJECTS, type ObjectId, activities, beginDays, dayOf, hourOf, nextRoute, outcome, paid, places, resumeDays, stepDays, takenAt, visited,
  type LanternDays, type Move, type Stage } from "../lantern-days.ts";
import { readPref, writePref } from "../storage.ts";
import { CloseCorner, InkAct } from "./ink.tsx";
import { Workshop } from "./workshop.tsx";

const BOOKMARK = "lost-five-1";
const titles = {
  materials: "days.head.materials", delivered: "days.head.delivered", lighting: "lost.head.lighting", closing: "lost.head.closing",
  locked: "days.head.locked", bell: "days.head.bell", empty: "days.head.empty", morning: "lost.head.morning", visits: "days.head.visits",
  challenge: "days.head.challenge", offer: "days.head.offer", work: "days.head.work", timing: "days.head.timing", reply: "lost.head.reply",
  morning5: "days.head.morning5", ending: "lost.head.ending",
} as const satisfies Record<Stage, MessageKey>;
const names = { room: "lost.afu", bank: "lost.shitou", store: "days.clerk", loft: "lost.maker" } as const;
const dayText = (n: number) => t("days.day", { d: n });
const line = (speaker: MessageKey, words: MessageKey) => <p class="lost-line"><strong>{t(speaker)}</strong>{t(words)}</p>;
const tea = (s: LanternDays) => line("days.teaOwner", s.route === "clerk" ? "days.tea.left" : "days.tea.stay");
const watch = ({ route }: LanternDays) => line("lost.watch",
  route === "clerk" || route === "maker" ? `days.watch.${route}` : `lost.watch.${route}`);
const account = (s: LanternDays, id: ObjectId) => t(s.seen.includes(id) ? `lost.record.${id}` : `lost.recalls.${id}`);

function Discovery({ s }: { s: LanternDays }) {
  const p = s.found;
  if (!p) return null;
  return <div class="lost-quote" data-testid="days-discovery">
    <p>{t(p === "bank" || p === "room" ? `lost.return.${p}` : `days.found.${p}`)}</p>
    {line(names[p], p === "bank" || p === "room" ? `lost.explain.${p}` : `days.explain.${p}`)}
    {line(names[p], `days.delay.${p}`)}
    {s.stage === "reply" || s.stage === "morning5" || s.stage === "ending" ?
      <p>{t("days.timeKnown", { time: hourOf(takenAt(s.route)) })}</p> : null}
  </div>;
}

function Ledger({ s }: { s: LanternDays }) {
  const did = (m: Move) => s.moves.includes(m);
  const bell = did("gong");
  const notes = [...s.seen, ...s.asked];
  return <details key={s.stage} class="days-ledger" data-testid="days-notes" open={s.stage === "reply" || s.stage === "timing"}>
    <summary>{t("days.ledger")}</summary>
    {s.found ? (s.stage === "work" ? null : <Discovery s={s} />) : did("inspect") ? <p>{t("days.await")}</p> : null}
    {did("watch") && s.stage !== "work" ? watch(s) : null}
    {did("tea") ? tea(s) : null}
    {did("arrange") && !did("tea") ? <p>{t("days.got.arrange")}</p> : null}
    {did("register") && !did("honour") ? <p>{t("days.got.register")}</p> : null}
    {did("reserve") && !did("stock") ? <p>{t("days.got.reserve")}</p> : null}
    {did("examine") ? <p>{t("lost.record.lamp")}</p> : null}
    {notes.map(id => <p key={id}><strong>{t(s.seen.includes(id) ? "days.mine" : "days.heard")}</strong> {account(s, id)}</p>)}
    {did("lock") ? <p>22:00　{t("days.clear")}</p> : null}
    {bell ? <p>23:00　{t("days.strike")}</p> : null}
    {s.moves.filter(m => m === "granny" || m === "carpenter").map(m => m === "granny"
      ? line("lost.granny", s.route === "child" ? "lost.granny.child" : "lost.granny.apprentice")
      : line("lost.carpenter", s.route === "apprentice" ? "lost.carpenter.apprentice" : "lost.carpenter.child"))}
  </details>;
}

function Schedule({ s, act }: { s: LanternDays; act(m: Move): void }) {
  const first = s.stage === "work";
  const did = (m: Move) => s.moves.includes(m);
  const n = s.notice;
  const tried = places.find(p => p === n);
  const work = activities(s);
  const entry = work.find(j => j.id === "honour");
  const finish = work.find(j => j.id === "finish");
  const clash = entry && finish && !finish.late && !entry.late && finish.end + entry.end - entry.start > entry.close;
  return <>
    {first ? <>
      {did("watch") && !s.found ? watch(s) : null}
      {s.found ? <Discovery s={s} /> : tried ? <p class="lost-quote">{t(`days.no.${tried}`)}</p> : null}
      {n === "tea" ? tea(s) : null}
      {!did("order") ? line("lost.maker", "days.plan") : null}
      {!did("watch") ? <p>{t("days.find")}</p> : null}
    </> : <>
      <p>{t("days.noon")}</p>
      {!did("order") ? <p>{t("days.noOrder")}</p> : null}
    </>}
    {n === "stock" || n === "order" || n === "hands" || n === "finish" || n === "honour" ? <p class="lost-quote">{t(`days.did.${n}`)}</p> : null}
    {first && did("promise") && <p>{t(did("register") ? "days.nearDue" : "days.due")}</p>}
    {entry && !entry.late && <p class="lost-quote">{t(clash ? "days.conflict" : "days.remind")}</p>}
    <div class="days-jobs">
      {work.map(({ id, start, end, close, late }) => <button type="button" class="ink-frame lost-choice" key={id} disabled={late}
        data-testid={`days-${id}`} onClick={() => act(id)}>
        <span>{t(start === end && id === "tea" ? "days.askHere" : start === end && id === "honour" ? "days.signHere" : `days.job.${id}`)}</span>
        <small>{late ? t("days.overrun", { end: hourOf(end), close: hourOf(close), minutes: end - close }) : start === end ? t("days.now") : t("days.hours", { from: hourOf(start), to: hourOf(end) })}</small>
      </button>)}
    </div>
    <InkAct seed="leave" data-testid={first ? "days-answer" : "days-parade"} onClick={() => act(first ? s.found ? "recall" : "answer" : "parade")}>
      {t(first ? "days.answer" : "days.parade")}
    </InkAct>
  </>;
}

function Scene({ s, act }: { s: LanternDays; act(m: Move): void }) {
  const { stage, selected, route, seen, asked, doubt, found } = s;
  const did = (m: Move) => s.moves.includes(m);
  const button = (m: Move, key: MessageKey) =>
    <button key={m} type="button" class="ink-frame lost-choice" data-testid={`days-${m}`} onClick={() => act(m)}>{t(key)}</button>;
  const note = (key: MessageKey) => <p class="lost-quote">{t(key)}</p>;
  if (doubt === "timing") return <>
    {note("days.tryTime")}
    {button("back", "days.recount")}
  </>;
  if (doubt) {
    const key: MessageKey = doubt === "pair" ? "lost.mismatch" : doubt === "object" && selected ? `lost.doubt.${selected}` :
      doubt === "alibi" ? (route === "clerk" || route === "maker" ? "days.check.both" : `lost.check.${route}`) :
      route === "maker" || route === "clerk" ? `days.doubt.${route}` : `lost.doubt.${route}`;
    return <>
      <p data-testid="days-doubt" class="lost-quote">{t(key)}</p>
      {doubt === "identify" ? watch(s) : null}
      {button("back", doubt === "pair" ? "lost.back" : "lost.revise")}
    </>;
  }
  switch (stage) {
    case "materials": return <>
      {line("lost.maker", "days.need")}
      {did("bamboo") ? line("days.liDa", "days.got.bamboo") : button("bamboo", "days.bamboo")}
      {did("wood") ? line("days.zhou", "days.got.wood") : button("wood", "days.wood")}
      {did("wood") && did("bamboo") ? <>
        {did("reserve") ? note("days.got.reserve") : did("arrange") ? note("days.got.arrange") :
          did("register") ? note("days.got.register") : <>
            <p>{t("days.afternoon")}</p>
            {button("reserve", "days.sort")}
            {button("arrange", "days.arrange")}
            {button("register", "days.register")}
          </>}
        {button("delivery", "days.delivery")}
      </> : null}
    </>;
    case "delivered": return <>
      <p>{t("days.arrival")}</p>{line("lost.afu", "days.paste")}{line("lost.maker", "days.pasteReply")}{button("light", "days.light")}
    </>;
    case "lighting": return <>
      {line("lost.maker", "lost.light.maker")}
      {did("examine") ? <>{line("lost.manager", "lost.light.manager")}{line("lost.maker", "lost.light.reply")}
        {button("closing", "lost.closeShop")}</> : button("examine", "lost.examine")}
    </>;
    case "closing": return <>
      {line("lost.li", "lost.lock")}
      {selected ? <>{line(selected === "cloth" ? "lost.afu" : "lost.maker", `lost.then.${selected}`)}{note(`lost.record.${selected}`)}</>
        : <p>{t("lost.look")}</p>}
      {button("lock", "days.lock")}
    </>;
    case "locked": return <>
      {line("lost.manager", "days.closed")}{line("lost.carpenter", "days.side")}{button("gong", "days.gong")}
    </>;
    case "bell": return <><p>{t("days.strike")}</p>{line("lost.watch", "days.round")}{button("dawn", "lost.dawn")}</>;
    case "empty": return <>{note("days.empty")}{button("inspect", "days.inspect")}</>;
    case "morning": {
      const notes = [...seen, ...asked];
      if (!selected) return <p>{t("lost.inspect")}</p>;
      return <>
        {line("lost.neighbour", `lost.claim.${selected}`)}
        {s.paired ? <>{line("lost.manager", `lost.clear.${selected}`)}{button("visit", "lost.continue")}</> : <>
          <p>{t("lost.pair")}</p>
          {!notes.includes(selected) ? button("ask", selected === "cloth" ? "lost.askCarpenter" : "lost.askMaker") : null}
          {button("quote-lamp", "lost.record.lamp")}
          {notes.map(id => <button key={id} type="button" class="ink-frame lost-choice" data-testid={`days-quote-${id}`}
            onClick={() => act(`quote-${id}`)}>{account(s, id)}</button>)}
        </>}
      </>;
    }
    case "visits": return <>
      {s.moves.filter(m => m === "granny" || m === "carpenter").map(m => m === "granny" ?
        <div>{line("lost.manager", "lost.askGrannyNight")}{line("lost.granny", route === "child" ? "lost.granny.child" : "lost.granny.apprentice")}</div> :
        <div>{line("lost.manager", "lost.askNight")}{line("lost.carpenter", route === "apprentice" ? "lost.carpenter.apprentice" : "lost.carpenter.child")}</div>)}
      {!did("granny") && button("granny", "lost.askGranny")}
      {!did("carpenter") && button("carpenter", "lost.askCarpenter")}
      {visited(s) && <><p>{t("days.atBell")}</p><div class="lost-actions">
        {button("afu", "days.afu")}{button("shitou", "days.shitou")}{button("both", "lost.both")}</div></>}
    </>;
    case "challenge": return <>{note("days.after")}{line("lost.neighbour", "days.blame")}{did("lock") ? line("lost.li", "days.admit") : line("lost.carpenter", "days.witness")}
      {button("clear", did("lock") ? "days.clear" : "days.recall")}{button("defer", "days.defer")}</>;
    case "offer": return <>
      {line("lost.neighbour", did("clear") ? "days.cleared" : "days.deferred")}
      {line("lost.li", did("register") ? "days.askHereRoll" : "days.askRoll")}
      {button("promise", did("register") ? "days.acceptSlip" : "days.promise")}
      {button("decline", did("register") ? "days.keepSlip" : "days.decline")}
    </>;
    case "work": case "morning5": return <Schedule s={s} act={act} />;
    case "timing": return <>
      <p>{t("days.timeQuestion")}</p>
      {button("strike", "days.strikeTime")}
      {button("twenty", "days.twenty")}
      {button("forty", "days.forty")}
    </>;
    case "reply": {
      const reply: MessageKey = found === "room" || found === "bank" ? `lost.report.${found}` :
        found ? `days.report.${found}` : did("order") ? "lost.report.remake" : "days.unknown";
      const answers = [
        selected && button("object", `lost.object.${selected}`),
        did("watch") && button("identify", found === "room" || found === "bank" ? `lost.identify.${found}` : "lost.identify.remake"),
      ].filter(Boolean);
      const place = found === "room" || found === "store" ? 0 : found ? 1 : answers.length;
      answers.splice(place, 0, button("report", reply));
      return <>{line("lost.neighbour", "lost.question")}{answers}</>;
    }
    case "ending": return <>
      <p data-testid="days-outcome">{t(`days.end.${outcome(s)}`)}</p>
      {found || did("finish") ? line("lost.maker", outcome(s) === "both" ? "days.end.pair" : found ? "lost.home" : "lost.new") : null}
      {!did("previewSearch") && <>
        {note(did("clear") ? "days.end.clear" : "days.end.defer")}
        {line("lost.li", did("register") ? `days.slip.${paid(s)}` : `days.end.${paid(s)}`)}
        {did("tea") && found === "store" ? line("days.teaOwner", "days.end.tea") : null}
      </>}
    </>;
  }
}

export function FiveDays({ onClose }: { onClose(): void }) {
  const [s, set] = useState(() => resumeDays(readPref(BOOKMARK)) ?? fromPreview(readPref("lost-trial-1")) ?? beginDays(nextRoute()));
  const sound = useCaseSound();
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("main")?.scrollTo(0, 0);
  }, [s.stage, s.doubt]);
  function save(next: LanternDays) {
    writePref(BOOKMARK, JSON.stringify({ route: next.route, moves: next.moves }));
    if (next.stage === "ending") sound.play(outcome(next) === "neither" ? "moment" : "job.peace");
    else if (s.stage === "ending") sound.stop();
    set(next);
  }
  const act = (m: Move) => { const next = stepDays(s, m); if (next !== s) save(next); };
  const { stage, selected } = s;
  const choosing = (stage === "closing" || stage === "morning") && !s.doubt;
  const closed = stage === "locked" || stage === "bell";
  const lit = stage === "lighting" || stage === "closing" || !!s.found || s.moves.includes("finish");
  const early = stage === "materials" || stage === "delivered";
  return (
    <main class="paper-page case-book five-days" data-lights={stage === "ending" ? outcome(s) : undefined} data-testid="five-days" data-stage={stage} aria-labelledby="days-title">
      <CloseCorner label={t("lost.close")} testid="days-close" onClose={onClose} />
      <header class="lost-header">
        <h1 id="days-title" tabIndex={-1} ref={title}>{t("lost.title")}</h1>
        <ol class="days-calendar">{[1, 2, 3, 4, 5].map(d => <li key={d} aria-current={d === dayOf(s.time) ? "step" : undefined}>{dayText(d)}</li>)}</ol>
        {sound.control}
        <span data-testid="days-clock">{hourOf(s.time)}</span>
      </header>
      <div class="lost-spread">
        <div class="lost-place">
          <Workshop testing={stage === "lighting"} choosing={choosing} lit={lit} selected={selected} act={act}
            scene={closed ? "closed" : early ? "early" : outcome(s) === "both" ? "pair" : dayOf(s.time) > 3 ? "clear" : undefined} />
          {choosing && <div class="lost-items">{OBJECTS.map(id => <InkAct key={id} seed={id} aria-pressed={selected === id}
            data-testid={`days-${id}`} onClick={() => act(id)}>{t(`lost.item.${id}`)}</InkAct>)}</div>}
          {s.moves.includes("examine") ? <Ledger s={s} /> : null}
        </div>
        <article class="lost-story" aria-live="polite">
          <h2>{t(titles[stage])}</h2>
          <Scene s={s} act={act} />
          {stage === "ending" && <button type="button" class="ink-frame lost-choice" data-testid="days-again"
            onClick={() => save(beginDays(nextRoute(s.route)))}>{t("days.again")}</button>}
        </article>
      </div>
    </main>
  );
}
