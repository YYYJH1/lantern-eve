import { atBell, beginDays, isObject, nextRoute, stepDays, type LanternDays, type Move } from "./lantern-days.ts";

/** Import the two-night preview once. Replay only the visits it records. Its player never checked the door or promised Li Er a place. */
export function fromPreview(raw: string | null): LanternDays | null {
  if (!raw) return null;
  try {
    const old = JSON.parse(raw);
    if (!old?.lamp || !Array.isArray(old.seen) || !old.seen.every(isObject) || old.seen.length > 3) return null;
    const early = old.stage === "lighting" || old.stage === "closing";
    if (!early && old.night !== "child" && old.night !== "apprentice") return null;
    let s = beginDays(early ? nextRoute() : old.night, 1);
    const play = (...actions: Move[]) => { for (const m of actions) s = stepDays(s, m); };
    play("preview", "examine");
    if (old.stage === "lighting") return s;
    play("closing", ...old.seen);
    if (old.stage === "closing") {
      if (s.seen.includes(old.selected)) play(old.selected);
      return s;
    }
    if (!s.seen.length) return null;
    play("previewDawn", "inspect");
    const asked = Array.isArray(old.asked) ? old.asked : old.asked ? [old.selected] : [];
    if (asked.length > 3 || !asked.every(isObject)) return null;
    for (const item of asked) play(item, "ask");
    if (isObject(old.selected)) play(old.selected);
    if (isObject(old.quote) || old.quote === "lamp") play(`quote-${old.quote}` as Move);
    if (old.stage === "morning") return s;
    if (!s.paired) return null;
    play("visit");
    if (old.granny && old.firstVisit === "granny") play("granny");
    if (old.carpenter) play("carpenter");
    if (old.granny) play("granny");
    const answer = "alibi" in old ? old.alibi : old.stage === "accounts" ? null : atBell(s);
    if (answer === "afu" || answer === "shitou" || answer === "both") play(answer);
    if (old.stage === "accounts") return s;
    if (s.stage !== "challenge") return null;
    play("previewSearch");
    if (old.destination === "remake") play("stock", "order");
    play("watch");
    if (old.destination === "room" || old.destination === "bank") play(old.destination);
    if (old.stage === "search" && !s.found && old.destination !== "remake") return s;
    if (old.destination !== "remake" && !s.found) return null;
    play("answer");
    if (old.doubt === "identify" || old.doubt === "object") play(old.doubt);
    if (old.stage === "reply") return s;
    if (old.stage !== "ending" || s.doubt) return null;
    play("report");
    if (old.destination === "remake") play("finish");
    play("parade");
    return s;
  } catch { return null; }
}
