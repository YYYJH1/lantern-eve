import { useCaseSound } from "./case-sound.tsx";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { t, type MessageKey } from "../../i18n/index.ts";
import { fromPreview } from "../preview-bookmark.ts";
import { OBJECTS, VISIT_MINUTES, type ObjectId, activities, beginDays, bookmarkDays, canHelp, confessed, dayOf, held, hourOf, MISSED,
  nextRoute, outcome, paid, places, resumeDays, stepDays, takenAt, unsettled, visited,
  type LanternDays, type Move, type Place, type RecordId, type Stage } from "../lantern-days.ts";
import { readPref, writePref } from "../storage.ts";
import { CloseCorner, InkAct } from "./ink.tsx";
import { TurnBar, useMoreBelow } from "./more-below.tsx";
import { StrangerTable } from "./stranger-table.tsx";
import { Workshop } from "./workshop.tsx";

const BOOKMARK = "lost-five-2";
const titles = {
  materials: "days.head.materials", delivered: "days.head.delivered", lighting: "lost.head.lighting", closing: "lost.head.closing",
  locked: "days.head.locked", bell: "days.head.bell", empty: "days.head.empty", morning: "lost.head.morning", visits: "days.head.visits",
  challenge: "days.head.challenge", offer: "days.head.offer", work: "days.head.work", confront: "lost.head.confront",
  timing: "days.head.timing", reply: "lost.head.reply", morning5: "days.head.morning5", ending: "lost.head.ending",
} as const satisfies Record<Stage, MessageKey>;
const names = { room: "lost.afu", bank: "lost.shitou", store: "days.clerk", loft: "lost.maker" } as const;
const dayText = (n: number) => t("days.day", { d: n });
const whoIs = (p: Place) => t(`lost.who.${p}`);
const line = (speaker: MessageKey, words: MessageKey, testid?: string) =>
  <p class="lost-line" data-testid={testid}><strong>{t(speaker)}</strong>{t(words)}</p>;
const teaKey = ({ route }: LanternDays) => route === "clerk" ? "days.tea.left" : "days.tea.stay";
const seatKey = ({ route }: LanternDays) => route === "clerk" ? "lost.seat.left" : "lost.seat.stay";
const watchKey = ({ route }: LanternDays) => route === "clerk" || route === "maker" ? `days.watch.${route}` as const : `lost.watch.${route}` as const;
const grannyKey = ({ route }: LanternDays) => route === "child" ? "lost.granny.child" : "lost.granny.apprentice";
const carpenterKey = ({ route }: LanternDays) => route === "apprentice" ? "lost.carpenter.apprentice" : "lost.carpenter.child";
const tea = (s: LanternDays) => line("days.teaOwner", teaKey(s));
const watch = (s: LanternDays) => line("lost.watch", watchKey(s));
const account = (s: LanternDays, id: ObjectId) => t(s.seen.includes(id) ? `lost.record.${id}` : `lost.recalls.${id}`);
/** The record that was put by the last move, if the last move put one. */
const putLast = (s: LanternDays) => s.notice?.startsWith("press-") ? s.notice.slice("press-".length) as RecordId : null;

/** One entry of the notebook as it is put to somebody: who it comes from, and what it says. */
function entry(s: LanternDays, r: RecordId): { from: MessageKey; words: string } {
  switch (r) {
    case "lamp": return { from: "days.mine", words: t("lost.record.lampFull") };
    case "lock": return { from: "days.mine", words: `22:00　${t("days.clear")}` };
    case "gong": return { from: "days.mine", words: `23:00　${t("days.strike")}` };
    case "granny": return { from: "lost.granny", words: t(grannyKey(s)) };
    case "carpenter": return { from: "lost.carpenter", words: t(carpenterKey(s)) };
    case "watch": return { from: "lost.watch", words: t(watchKey(s)) };
    case "tea": return s.moves.includes("tea") ? { from: "days.teaOwner", words: t(teaKey(s)) }
      : { from: "days.mine", words: t(seatKey(s)) };
    default: return { from: s.seen.includes(r) ? "days.mine" : "days.heard", words: account(s, r) };
  }
}

/** What the manager says on putting a record that breaks a claim. */
function putting(s: LanternDays, r: RecordId): MessageKey {
  const p = s.found!;
  if (r === "watch") return `lost.face.${p}.watch`;
  // What the manager saw in the teahouse is said as the manager's own, unless the keeper has told it.
  return r === "tea" && !s.moves.includes("tea") ? "lost.face.store.seat" : `lost.face.${p}.other`;
}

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
  const first = s.edition === 1;
  const notes = [...s.seen, ...s.asked];
  return <details key={s.stage} class="days-ledger" data-testid="days-notes" open={s.stage === "reply" || s.stage === "timing"}>
    <summary>{t("days.ledger")}</summary>
    {first ? s.found ? (s.stage === "work" ? null : <Discovery s={s} />) : did("inspect") ? <p>{t("days.await")}</p> : null
      : s.found ? <><p>{t(`lost.find.${s.found}`)}</p>{confessed(s) ? line(names[s.found], `lost.face.${s.found}.own`) : null}</> : null}
    {did("watch") && (s.stage !== "work" || (!first && s.found)) ? watch(s) : null}
    {did("tea") ? tea(s) : null}
    {did("arrange") ? <p>{t("days.got.arrange")}</p> : null}
    {did("register") ? <p>{t("days.got.register")}</p> : null}
    {did("reserve") ? <p>{t("days.got.reserve")}</p> : null}
    {did("examine") ? <p>{t(first ? "lost.record.lamp" : "lost.record.lampFull")}</p> : null}
    {notes.map(id => <p key={id}><strong>{t(s.seen.includes(id) ? "days.mine" : "days.heard")}</strong> {account(s, id)}</p>)}
    {did("lock") ? <p>22:00　{t("days.clear")}</p> : null}
    {bell ? <p>23:00　{t("days.strike")}</p> : null}
    {did("stall") ? <p>23:00　{t(seatKey(s))}</p> : null}
    {s.moves.filter(m => m === "granny" || m === "carpenter").map(m => m === "granny"
      ? line("lost.granny", grannyKey(s)) : line("lost.carpenter", carpenterKey(s)))}
  </details>;
}

/** What the last act brought, which heads the page of errands. */
function News({ s }: { s: LanternDays }) {
  const n = s.notice;
  const put = putLast(s);
  if (put) {
    if (!confessed(s)) return <p class="lost-quote">{t(s.stage === "morning5" ? "lost.face.lateNoon" : "lost.face.lateEvening")}</p>;
    const p = s.found!;
    return <>
      {line("lost.manager", putting(s, put))}
      {line(names[p], `lost.face.${p}.own`, "days-answer-line")}
      {s.stage === "morning5" ? <p>{t("lost.morrow.late", { who: whoIs(p) })}</p> : null}
    </>;
  }
  if (n === "report" || n === "own") return s.told ? <p>{t(`lost.morrow.${s.told}`, { who: s.found ? whoIs(s.found) : "" })}</p> : null;
  if (n === "watch") return watch(s);
  if (n === "tea") return tea(s);
  const tried = places.find(p => p === n);
  if (tried) return s.found === tried ? <Discovery s={s} /> : <p class="lost-quote">{t(`days.no.${tried}`)}</p>;
  return n === "stock" || n === "order" || n === "hands" || n === "finish" || n === "honour"
    ? <p class="lost-quote">{t(`days.did.${n}`)}</p> : null;
}

function Schedule({ s, act }: { s: LanternDays; act(m: Move): void }) {
  const first = s.stage === "work";
  const did = (m: Move) => s.moves.includes(m);
  const work = activities(s);
  const entryJob = work.find(j => j.id === "honour");
  const finish = work.find(j => j.id === "finish");
  const clash = entryJob && finish && !finish.late && !entryJob.late && finish.end + entryJob.end - entryJob.start > entryJob.close;
  return <>
    <News s={s} />
    {first && did("watch") && !s.found && s.notice !== "watch" ? watch(s) : null}
    {s.edition === 1 && s.found && s.notice !== s.found ? <Discovery s={s} /> : null}
    {unsettled(s) ? <p class="lost-quote" data-testid="days-open">{t("lost.face.open")}</p> : null}
    {entryJob && !entryJob.late && <p class="lost-quote">{t(clash ? "days.conflict" : "days.remind")}</p>}
    <div class="days-jobs">
      {work.map(({ id, start, end, close, late }) => <button type="button" class="ink-frame lost-choice" key={id} disabled={late}
        data-testid={`days-${id}`} onClick={() => act(id)}>
        <span>{id === "press" ? t("lost.face.again", { who: whoIs(s.found!) })
          : t(start === end && id === "tea" ? "days.askHere" : start === end && id === "honour" ? "days.signHere" : `days.job.${id}`)}</span>
        <small>{late ? t("days.overrun", { end: hourOf(end), close: hourOf(close), minutes: end - close })
          : start === end ? t(id === "press" ? "lost.face.here" : "days.now") : t("days.hours", { from: hourOf(start), to: hourOf(end) })}</small>
      </button>)}
    </div>
    <InkAct seed="leave" data-testid={first ? "days-answer" : "days-parade"}
      onClick={() => act(first ? s.edition === 1 && s.found ? "recall" : "answer" : "parade")}>
      {t(first ? "days.answer" : "days.parade")}
    </InkAct>
    <div class="days-rules">
      {first ? <>
        {!did("order") ? line("lost.maker", "days.plan") : null}
        {canHelp(s) ? line("lost.maker", "days.help") : null}
        {!did("watch") ? <p>{t(s.edition === 2 && did("gong") ? "lost.plan.early" : "days.find")}</p> : null}
        {did("promise") ? <p>{t(did("register") ? "days.nearDue" : "days.due")}</p> : null}
      </> : <>
        <p>{t("days.noon")}</p>
        {!did("order") ? <p>{t("days.noOrder")}</p> : null}
      </>}
    </div>
  </>;
}

/** The notebook, laid out to be read from while somebody is questioned. A record that has been put stays, and cannot be put again. */
function Journal({ s, act }: { s: LanternDays; act(m: Move): void }) {
  return <section class="face-journal">
    <h2>{t("days.ledger")}</h2>
    {held(s).map(r => {
      const { from, words } = entry(s, r);
      const said = <><strong>{t(from)}</strong>{words}</>;
      const missed = s.misses.includes(r);
      if (missed || s.hits.includes(r)) return <p key={r} class={missed ? "is-missed" : "is-hit"} data-testid="days-tried">
        {missed ? <s>{said}</s> : <span>{said}</span>}<small>{t("lost.face.tried")}</small>
      </p>;
      return <button type="button" key={r} data-testid={`days-press-${r}`} onClick={() => act(`press-${r}`)}>{said}</button>;
    })}
  </section>;
}

/** The questions: what was said last, what there is to break, and how long there is for it. */
function Questions({ s, act }: { s: LanternDays; act(m: Move): void }) {
  const p = s.found!;
  const who = whoIs(p);
  const put = putLast(s);
  const missed = put && s.misses.includes(put) ? put : null;
  const hit = s.hits[0];
  const untouched = !hit && !s.misses.length;
  const said = missed ? undefined : "days-answer-line";
  return <>
    {untouched ? <p data-testid="days-find">{t(`lost.find.${p}`)}</p> : null}
    {hit ? <>
      {missed ? null : line("lost.manager", putting(s, hit))}
      {line(names[p], hit === "watch" ? `lost.face.${p}.afterWatch` : `lost.face.${p}.afterOther`, said)}
    </> : <>
      {untouched ? line("lost.manager", `lost.face.${p}.ask`) : null}
      {line(names[p], `lost.face.${p}.say`, said)}
    </>}
    {missed ? <>
      <p class="lost-quote lost-line"><strong>{t(entry(s, missed).from)}</strong>{entry(s, missed).words}</p>
      {line(names[p], s.misses.indexOf(missed) % 2 ? `lost.face.${p}.stall2` : `lost.face.${p}.stall1`, "days-answer-line")}
      {MISSED > 0 ? <p>{t("lost.face.missed")}</p> : null}
    </> : null}
    <div class="face-rule">
      <p>{t("lost.face.how", { who })}</p>
      {MISSED > 0 ? <p>{t("lost.face.cost")}</p> : null}
      <p>{t(dayOf(s.time) === 4 ? "lost.face.evening" : "lost.face.noon")}</p>
    </div>
    {s.misses.length >= 2 ? <p class="face-hint" data-testid="days-hint">{t(`lost.face.${p}.hint`)}</p> : null}
    <InkAct seed="leave" data-testid="days-leave" onClick={() => act("leave")}>{t("lost.face.leave")}</InkAct>
  </>;
}

function Scene({ s, act, looked }: { s: LanternDays; act(m: Move): void; looked: boolean }) {
  const { stage, selected, route, seen, asked, doubt, found } = s;
  const did = (m: Move) => s.moves.includes(m);
  const second = s.edition === 2;
  const button = (m: Move, key: MessageKey, values?: Record<string, string>) =>
    <button key={m} type="button" class="ink-frame lost-choice" data-testid={`days-${m}`} onClick={() => act(m)}>{t(key, values)}</button>;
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
      {looked ? note("lost.record.lampFull") : selected ?
        <>{line(selected === "cloth" ? "lost.afu" : "lost.maker", `lost.then.${selected}`)}{note(`lost.record.${selected}`)}</>
        : <p>{t("lost.look")}</p>}
      {button("lock", "days.lock")}
    </>;
    case "locked": return <>
      {line("lost.manager", "days.closed")}{line("lost.carpenter", "days.side")}
      {second ? <><p>{t("lost.tonight")}</p>{button("gong", "lost.night.post")}{button("stall", "lost.night.tea")}</>
        : button("gong", "days.gong")}
    </>;
    case "bell": return <>
      {did("stall") ? <p>{t(route === "clerk" ? "lost.bell.left" : "lost.bell.stay")}</p>
        : <><p>{t("days.strike")}</p>{line("lost.watch", second ? "lost.round" : "days.round")}</>}
      {button("dawn", "lost.dawn")}
    </>;
    case "empty": return <>{note("days.empty")}{button("inspect", "days.inspect")}</>;
    case "morning": {
      const notes = [...seen, ...asked];
      if (!selected) return <p>{t("lost.inspect")}</p>;
      return <>
        {line("lost.neighbour", `lost.claim.${selected}`)}
        {s.paired ? <>{line("lost.manager", `lost.clear.${selected}`)}<p>{t("lost.others")}</p>{button("visit", "lost.continue")}</> : <>
          <p>{t("lost.pair")}</p>
          {!notes.includes(selected) ? button("ask", selected === "cloth" ? "lost.askCarpenter" : "lost.askMaker") : null}
          {button("quote-lamp", "lost.record.lamp")}
          {notes.map(id => <button key={id} type="button" class="ink-frame lost-choice" data-testid={`days-quote-${id}`}
            onClick={() => act(`quote-${id}`)}>{account(s, id)}</button>)}
        </>}
      </>;
    }
    case "visits": {
      const visit = (m: "granny" | "carpenter", key: MessageKey) =>
        <button type="button" class="ink-frame lost-choice" data-testid={`days-${m}`} onClick={() => act(m)}>
          <span>{t(key)}</span><small>{t("days.hours", { from: hourOf(s.time), to: hourOf(s.time + VISIT_MINUTES) })}</small>
        </button>;
      return <>
        {s.moves.filter(m => m === "granny" || m === "carpenter").map(m => m === "granny" ?
          <div>{line("lost.manager", "lost.askGrannyNight")}{line("lost.granny", grannyKey(s))}</div> :
          <div>{line("lost.manager", "lost.askDoor")}{line("lost.carpenter", "lost.carpenter.door")}
            {line("lost.manager", "lost.askNight")}{line("lost.carpenter", carpenterKey(s))}</div>)}
        {!visited(s) && <div class="days-jobs">
          {!did("granny") && visit("granny", "lost.askGranny")}
          {!did("carpenter") && visit("carpenter", "lost.askCarpenter")}
        </div>}
        {visited(s) && <><p>{t("days.atBell")}</p><div class="lost-actions">
          {button("afu", "days.afu")}{button("shitou", "days.shitou")}{button("both", "lost.both")}</div></>}
      </>;
    }
    case "challenge": return <>{note("days.after")}{line("lost.neighbour", "days.blame")}{did("lock") ? line("lost.li", "days.admit") : line("lost.carpenter", "days.witness")}
      {button("clear", did("lock") ? "days.clear" : "days.recall")}{button("defer", "days.defer")}</>;
    case "offer": return <>
      {line("lost.neighbour", did("clear") ? "days.cleared" : "days.deferred")}
      {line("lost.li", did("register") ? "days.askHereRoll" : "days.askRoll")}
      {button("promise", did("register") ? "days.acceptSlip" : "days.promise")}
      {button("decline", did("register") ? "days.keepSlip" : "days.decline")}
    </>;
    case "work": case "morning5": return <Schedule s={s} act={act} />;
    case "confront": return <Questions s={s} act={act} />;
    case "timing": return <>
      <p>{t("days.timeQuestion")}</p>
      {button("strike", "days.strikeTime")}
      {button("twenty", "days.twenty")}
      {button("forty", "days.forty")}
    </>;
    case "reply": {
      const reply: MessageKey = found === "room" || found === "bank" ? `lost.report.${found}` :
        found ? `days.report.${found}` : did("order") ? "lost.report.remake" : "days.unknown";
      // Once the person has told, the answer is theirs to give or the manager's. Until then there are two wrong ones beside the honest one.
      const told = confessed(s);
      const answers = told ? [] : [
        selected && button("object", `lost.object.${selected}`),
        did("watch") && button("identify", found === "room" || found === "bank" ? `lost.identify.${found}` : "lost.identify.remake"),
      ].filter(Boolean);
      const place = found === "room" || found === "store" ? 0 : found ? 1 : answers.length;
      answers.splice(place, 0, button("report", unsettled(s) ? "lost.reply.open" : reply));
      if (told) answers.splice(1 - place, 0, button("own", "lost.reply.own", { who: whoIs(found!) }));
      return <>{putLast(s) && !told ? note("lost.face.lateEvening") : null}{line("lost.neighbour", "lost.question")}{answers}</>;
    }
    case "ending": {
      const after = second && found ? confessed(s) ? s.told === "tell" ? "tell" : "own" : "open" : null;
      return <>
        <p data-testid="days-outcome">{t(`days.end.${outcome(s)}`)}</p>
        {found || did("finish") ? line("lost.maker", outcome(s) === "both" ? "days.end.pair" : found ? "lost.home" : "lost.new") : null}
        {!did("previewSearch") && <>
          {note(did("clear") ? "days.end.clear" : "days.end.defer")}
          {line("lost.li", did("register") ? `days.slip.${paid(s)}` : `days.end.${paid(s)}`)}
          {did("tea") && found === "store" && (!second || confessed(s)) ? line("days.teaOwner", "days.end.tea") : null}
        </>}
        {after ? <p data-testid="days-after">{t(`lost.after.${found!}.${after}`)}</p> : null}
        <p class="days-fin">{t("lost.fin")}</p>
      </>;
    }
  }
}

export function FiveDays({ onClose }: { onClose(): void }) {
  const [s, set] = useState(() => resumeDays(readPref(BOOKMARK)) ?? resumeDays(readPref("lost-five-1")) ??
    fromPreview(readPref("lost-trial-1")) ?? beginDays(nextRoute()));
  /** Whether the lantern on the stand has been looked at since the last move. */
  const [looked, setLooked] = useState(false);
  const sound = useCaseSound();
  const title = useRef<HTMLHeadingElement>(null);
  const { leaf, more } = useMoreBelow<HTMLElement>(`${s.stage}-${s.hits.length}-${s.misses.length}`);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("main")?.scrollTo(0, 0);
  }, [s.stage, s.doubt, s.time, s.hits.length, s.misses.length]);
  function save(next: LanternDays) {
    writePref(BOOKMARK, bookmarkDays(next));
    if (next.stage === "ending") sound.play(outcome(next) === "neither" ? "moment" : "job.peace");
    else if (confessed(next) && !confessed(s)) sound.play("job.truth");
    else if (s.stage === "ending") sound.stop();
    set(next);
  }
  const act = (m: Move) => { const next = stepDays(s, m); setLooked(false); if (next !== s) save(next); };
  const { stage, selected } = s;
  const choosing = (stage === "closing" || stage === "morning") && !s.doubt;
  const closed = stage === "locked" || stage === "bell";
  const lit = stage === "lighting" || stage === "closing" || !!s.found || s.moves.includes("finish");
  const early = stage === "materials" || stage === "delivered";
  return (
    <main ref={leaf} class="paper-page case-book five-days" data-lights={stage === "ending" ? outcome(s) : undefined} data-testid="five-days" data-stage={stage} aria-labelledby="days-title">
      <CloseCorner label={t("lost.close")} testid="days-close" onClose={onClose} />
      <header class="lost-header">
        <h1 id="days-title" tabIndex={-1} ref={title}>{t("lost.title")}</h1>
        <ol class="days-calendar">{[1, 2, 3, 4, 5].map(d => <li key={d} aria-current={d === dayOf(s.time) ? "step" : undefined}>{dayText(d)}</li>)}</ol>
        {sound.control}
        <span data-testid="days-clock">{hourOf(s.time)}</span>
      </header>
      {stage === "materials" && !s.moves.length ? <p class="days-hello">{t("lost.hello")}</p> : null}
      <div class="lost-spread">
        {stage === "confront" ? <Journal s={s} act={act} /> : <div class="lost-place">
          {stage === "bell" && s.moves.includes("stall") ? <StrangerTable tea /> :
            <Workshop testing={stage === "lighting"} choosing={choosing} lit={lit} selected={selected} act={act}
              peek={stage === "closing" ? () => setLooked(true) : undefined}
              scene={closed ? "closed" : early ? "early" : outcome(s) === "both" ? "pair" : dayOf(s.time) > 3 ? "clear" : undefined} />}
          {choosing && <div class="lost-items">{OBJECTS.map(id => <InkAct key={id} seed={id} aria-pressed={selected === id}
            data-testid={`days-${id}`} onClick={() => act(id)}>{t(`lost.item.${id}`)}</InkAct>)}</div>}
          {s.moves.includes("examine") ? <Ledger s={s} /> : null}
        </div>}
        <article class="lost-story" aria-live="polite">
          <h2>{t(titles[stage])}</h2>
          <Scene s={s} act={act} looked={looked} />
          {stage === "ending" && <div class="days-again">
            <button type="button" class="ink-frame lost-choice" data-testid="days-again"
              onClick={() => save(beginDays(nextRoute(s.route)))}>{t("days.again")}</button>
            <p>{t("lost.anew")}</p>
          </div>}
        </article>
      </div>
      {more && stage === "confront" ? <TurnBar leaf={leaf} word={t("chips.turn")} testId="days-turn" /> : null}
    </main>
  );
}
