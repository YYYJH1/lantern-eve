/**
 * The box of a talk: a sentence typed in place of pressing a button. "Speak" or Enter sends it for the core to say which act it
 * means (`Flows.speak`), and the card then asks before anything is done. Over the box the page says that the person is listening, or
 * why there is no card.
 */
import { useLayoutEffect, useRef } from "preact/hooks";
import { type Lang, t } from "../../i18n/index.ts";
import type { Play } from "../play.ts";
import { InkAct } from "./ink.tsx";

/** The codes of a call that mean the model service did not take the key. */
const KEY_REFUSED: ReadonlySet<string> = new Set(["http_401", "http_403"]);

export function TypedBox({ lang, play, npc, name }: { lang: Lang; play: Play; npc: string; name: string }) {
  const flows = play.flows;
  const typing = flows.state.typing?.npc === npc ? flows.state.typing : null;
  const draft = typing?.draft ?? "";
  const outcome = typing?.outcome ?? null;
  const player = play.view?.player;
  const waiting = flows.listeningForWords;
  const held = waiting || player?.listening != null || player?.thinking != null || play.owing || draft.trim() === "";
  // The newest call that read a sentence, looked up as the box is drawn: the list of calls may come after the frame.
  const call = outcome === "unheard" ? play.hostClient.state.calls.list.find((entry) => entry.category === "intent") : undefined;
  const refused = KEY_REFUSED.has(call?.code ?? "");
  const box = useRef<HTMLTextAreaElement>(null);
  // The box grows with what is in it, up to the height the style sheet gives three lines.
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [draft, lang]);
  // After "Reword" the caret goes to the end of what is in the box.
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null || !flows.takeCaret()) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  });
  return (
    <div class="typed" data-testid="typed">
      {waiting ? (
        <p class="typed-note" data-testid="typed-listening" role="status">
          {t("typed.listening", { name })}
        </p>
      ) : outcome === null ? null : (
        <p class="typed-note" data-testid="typed-hint" data-outcome={outcome} role="status">
          {t(refused ? "typed.key" : outcome === "unclear" ? "typed.unclear" : "typed.unheard", { name })}
        </p>
      )}
      <div class="typed-row">
        <textarea
          ref={box}
          data-testid="typed-box"
          rows={1}
          maxLength={200}
          spellcheck={false}
          autocomplete="off"
          aria-label={t("typed.placeholder", { name })}
          placeholder={t("typed.placeholder", { name })}
          value={draft}
          readOnly={waiting}
          onInput={(event) => flows.type(npc, event.currentTarget.value)}
          onKeyDown={(event) => {
            // Enter sends and Shift+Enter starts a new line. The Enter that takes a choice of an input method does neither.
            if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            flows.speak();
          }}
        />
        <InkAct seed="typed-speak" class="typed-speak" data-testid="typed-speak" disabled={held} onClick={() => flows.speak()}>
          {t("typed.speak")}
        </InkAct>
      </div>
    </div>
  );
}
