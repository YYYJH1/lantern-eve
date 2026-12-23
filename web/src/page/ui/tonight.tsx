import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { type Lang, type MessageKey, t } from "../../i18n/index.ts";
import { sentenceName } from "../festival/words.ts";
import type { Play } from "../play.ts";
import type { Scene } from "../scene.ts";
import type { Tonight, TonightProgramme, TonightRole, TonightStalls } from "../tonight.ts";
import { zhNumeral } from "./format.ts";
import { CloseCorner, Underline } from "./ink.tsx";
import { personName } from "./names.ts";
import { count } from "./paper-text.ts";

/** The name of the hold of the world while the sheet is up. */
const HOLD = "tonight";

type RowId = "light" | "lead" | "speak" | "front" | "back" | "slots";

interface Props {
  play: Play;
  /** `player.tonight` of the frame; the sheet puts itself away when the frame has none, or the parade has no way to go. */
  tonight: Tonight | null;
  scene: Scene | null;
  lang: Lang;
}

/**
 * Tonight's arrangements: a sheet over the map with who lights the main lantern, who leads the parade and who speaks, who has the stalls of the market
 * and who is on the programme, and under each row the people who have asked for it, each with a phrase that goes to them. The world stands still while
 * it is up. Esc or the corner puts it away.
 */
export function TonightSheet({ play, tonight, scene, lang }: Props) {
  const shown = tonight !== null && tonight.way !== "none";
  const sheet = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!shown) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = sheet.current;
    dialog?.showModal();
    play.hold.set(HOLD, true);
    return () => {
      dialog?.close();
      play.hold.set(HOLD, false);
      opener?.focus({ preventScroll: true });
    };
  }, [play, shown]);
  useEffect(() => {
    if (!shown) play.closeTonight();
  }, [play, shown]);
  if (!shown) return null;

  const names = (ids: readonly string[]): string => ids.map((id) => personName(scene, lang, id)).join(lang === "zh" ? "、" : ", ");
  const family = (id: "fam_li" | "fam_zhou"): string => t(id === "fam_li" ? "tonight.family_li" : "tonight.family_zhou");
  const goTo = (npc: string): void => {
    // the world is let go first, so that the walk that is ordered goes at once
    play.hold.set(HOLD, false);
    play.talkOrWalk(npc);
    play.closeTonight();
  };
  const asked = (list: readonly string[]) =>
    list.length === 0 ? null : (
      <ul class="tonight-asked">
        {list.map((npc) => (
          <li key={npc} data-testid="tonight-asked" data-npc={npc}>
            <span>{t("tonight.asked", { name: scene === null ? npc : sentenceName(scene, npc, true)[lang] })}</span>
            <button type="button" class="phrase" data-testid="tonight-go" onClick={() => goTo(npc)}>
              {t("leads.go")}
              <Underline seed={npc} />
            </button>
          </li>
        ))}
      </ul>
    );
  const row = (id: RowId, label: MessageKey, has: ComponentChildren, list: readonly string[]) => (
    <div class="tonight-row" data-testid="tonight-row" data-row={id}>
      <dt>{t(label)}</dt>
      <dd>
        {has}
        {asked(list)}
      </dd>
    </div>
  );
  const one = (value: TonightRole, none: string) =>
    value.npc === null ? (
      <p class="tonight-none" data-testid="tonight-none">
        {none}
      </p>
    ) : (
      <p data-testid="tonight-has">{personName(scene, lang, value.npc)}</p>
    );
  const left = (n: number) => (
    <span class="tonight-left" data-testid="tonight-left" data-left={n}>
      {n === 0 ? t("tonight.full") : t("tonight.left", { n: count(lang, n) })}
    </span>
  );
  const market = (value: TonightStalls) => (
    <p>
      {value.npcs.length === 0 ? null : <span data-testid="tonight-has">{names(value.npcs)}</span>}
      {left(value.left)}
    </p>
  );
  const stage = (value: TonightProgramme) => (
    <p>
      {value.npcs.map(({ npc, slot }) => (
        <span key={npc} class="tonight-slot" data-testid="tonight-has">
          {t("tonight.slot", { n: lang === "zh" ? zhNumeral(slot) : slot, name: personName(scene, lang, npc) })}
        </span>
      ))}
      {left(value.left)}
    </p>
  );

  return (
    <dialog
      ref={sheet}
      class="paper-page tonight-sheet"
      data-testid="tonight-sheet"
      aria-labelledby="tonight-title"
      aria-describedby="tonight-lead"
      onCancel={(event) => {
        event.preventDefault();
        play.closeTonight();
      }}
      onKeyDown={(event) => {
        // the keys of the page outside are not for this sheet: Esc would put away something under it as well
        event.stopPropagation();
      }}
    >
      <CloseCorner label={t("notebook.close")} testid="tonight-close" onClose={() => play.closeTonight()} />
      <header class="tonight-head">
        <h2 id="tonight-title" class="sheet-title">
          {t("tonight.title")}
        </h2>
        <p id="tonight-lead">{t("tonight.lead")}</p>
      </header>
      <div class="tonight-body">
        <dl class="tonight-rows">
          {row("light", "tonight.row_light", one(tonight.light, t(tonight.together ? "tonight.none_light_peace" : "tonight.none_light_apart")), tonight.light.asked)}
          {row("lead", "tonight.row_lead", one(tonight.lead, t("tonight.none_lead")), tonight.lead.asked)}
          {row("speak", "tonight.row_speak", one(tonight.speak, t("tonight.none_speak")), tonight.speak.asked)}
          {row("front", "tonight.row_front", market(tonight.front), tonight.front.asked)}
          {row("back", "tonight.row_back", market(tonight.back), tonight.back.asked)}
          {row("slots", "tonight.row_slots", stage(tonight.slots), tonight.slots.asked)}
        </dl>
      </div>
      {tonight.slighted !== "" ? (
        <p class="tonight-note" data-testid="tonight-note" data-note="slighted">
          {t("tonight.slighted", { a: family(tonight.slighted === "fam_li" ? "fam_zhou" : "fam_li"), b: family(tonight.slighted) })}
        </p>
      ) : !tonight.together && tonight.light.npc === null ? (
        <p class="tonight-note" data-testid="tonight-note" data-note="apart">
          {t("tonight.apart")}
        </p>
      ) : null}
    </dialog>
  );
}
