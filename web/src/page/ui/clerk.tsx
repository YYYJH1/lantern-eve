import { t } from "../../i18n/index.ts";
import { answerClerk, clerkScene, SHOPKEEPER, type Choice } from "../clerk.ts";
import type { ViewFrame } from "../frame.ts";
import type { Play } from "../play.ts";
import { InkAct } from "./ink.tsx";

export function ClerkRequest({ play, frame, npc }: { play: Play; frame: ViewFrame | null; npc: string }) {
  const s = play.state.clerk;
  if (!frame || !s || play.isReadOnly) return null;
  const scene = clerkScene(s, npc, frame.time);
  const reply = npc === SHOPKEEPER && s.decided === frame.time.day && (s.decision === "stay" || s.decision === "refused")
    ? s.decision : null;
  if (!scene && !reply) return null;
  function choose(choice: Choice) {
    const state = play.state.clerk;
    if (!frame || !state || play.state.talk?.npc !== npc) return;
    const trust = frame.relations.get(SHOPKEEPER)?.card?.trust;
    play.state.clerk = answerClerk(state, npc, frame.time, choice, trust === "friendly" || trust === "close");
    play.touch();
  }
  const act = (choice: Choice) => <InkAct seed={choice} data-testid={`clerk-${choice}`} onClick={() => choose(choice)}>{t(`clerk.do.${choice}`)}</InkAct>;
  return (
    <div class="clerk-request" data-testid="clerk-request" data-line={reply ?? scene} aria-live="polite">
      {reply ? <>
        <p><strong>{t("lost.manager")}　</strong>{t("clerk.do.ask")}</p>
        <p><strong>{t("days.zhou")}　</strong>{t(`clerk.zhou.${reply}`)}</p>
      </> : scene && <p>{t(`clerk.line.${scene}`)}</p>}
      {scene === "present" || scene === "later" ? <div>{act("plead")}{act("work")}{act("decline")}</div> : null}
      {scene === "ask" ? act("ask") : null}
    </div>
  );
}
