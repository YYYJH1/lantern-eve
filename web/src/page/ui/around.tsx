import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import { speechOffers } from "../flows.ts";
import type { ViewFrame } from "../frame.ts";
import type { Confirm, Play } from "../play.ts";
import type { Scene } from "../scene.ts";
import { type OffReason, readVerbsOff } from "../hud.ts";
import { signalClass } from "./guide.tsx";
import { actState, HINT, LABEL, MAP_ACTS, type MapAct, offWords } from "./map-acts.ts";
import { lookGroups, otherGroups, Picker, type PickerGroup, type PickerOption } from "./picker.tsx";
import { InkAct, Underline } from "./ink.tsx";

/** Which of the acts outside a talk the frame offers now. */
export function aroundVerbs(play: Play, enabled: ReadonlySet<string>): readonly MapAct[] {
  if (!play.playing || play.state.talk !== null) return [];
  return MAP_ACTS.filter((act) => actState(act, enabled, new Map()).on);
}

const PICKER_TITLE = { look: "picker.look.title", speak: "picker.speak.title" } as const;

/** The small confirm of an act that is done at once and not taken back: what it does, where the act needs saying, and the two buttons of a request. */
function ActConfirm({ confirm, lang, play }: { confirm: Confirm; lang: Lang; play: Play }) {
  const yes = useRef<HTMLButtonElement>(null);
  // It takes the keyboard as it opens, so that Enter says yes, and Escape says not now.
  useLayoutEffect(() => {
    yes.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      play.dismissConfirm();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [play, confirm.act]);
  const title = confirm.act === "rally" ? t("act.rally") : pick(confirm.name, lang);
  return (
    <section class="request act-confirm paper-slip" data-testid="act-confirm" data-act={confirm.act} role="dialog" aria-label={title}>
      <h3 class="request-title">{title}</h3>
      {confirm.act === "meal" ? null : <p class="act-confirm-line">{t(`confirm.${confirm.act}`)}</p>}
      <div class="request-buttons">
        <button type="button" class="ink-frame" ref={yes} data-testid="request-confirm" onKeyDown={(event) => (event.repeat ? event.preventDefault() : undefined)} onClick={() => play.confirmAct()}>
          <span>{t("request.confirm")}</span>
        </button>
        <InkAct seed="act-cancel" data-testid="request-cancel" onClick={() => play.dismissConfirm()}>
          {t("request.cancel")}
        </InkAct>
      </div>
    </section>
  );
}

export interface AroundProps {
  lang: Lang;
  scene: Scene | null;
  frame: ViewFrame | null;
  play: Play;
  enabled: ReadonlySet<string>;
}

/** How long the reason an act cannot be done stays under the strip, in milliseconds. */
const WHY_MS = 4200;

/**
 * The few things the manager can do where they stand: listen in, look closely, call for helpers, speak up. All four are there from the start; one
 * that cannot be done now is grey, and its reason (the core's, `hud.verbs_off`) is its title and is said under the strip when it is pressed.
 * A frame that gives no reasons has only the acts it offers. No act shows its minutes.
 */
export function AroundYou({ lang, scene, frame, play, enabled }: AroundProps) {
  const [choosing, setChoosing] = useState<"look" | "speak" | null>(null);
  /** The kind of speech a task asked for (`evidence` or `meal`): the list of what to say is cut down to it. */
  const [only, setOnly] = useState<string | null>(null);
  /** The reason an act that was pressed cannot be done, for a few seconds. */
  const [why, setWhy] = useState<{ act: MapAct; reason: OffReason } | null>(null);
  const close = useCallback(() => setChoosing(null), []);
  const off = readVerbsOff(frame?.hud ?? {});
  const free = play.playing && play.state.talk === null;
  const states = new Map(MAP_ACTS.map((act) => [act, actState(act, enabled, off)] as const));
  const on = (act: MapAct): boolean => free && states.get(act)?.on === true;
  // A task's button asked to speak up: open the list when the player may, with the kind of speech it asked for. The wish is kept for a
  // little while (see `Flows.afterFrame`), so a player who is not where they may speak yet gets the list when they are.
  const wish = play.flows.state.suggest?.verb === "speak" ? "speak" : null;
  const may = wish !== null && on("speak");
  useEffect(() => {
    if (!may) return;
    const kind = play.flows.state.suggest?.kind ?? null;
    play.flows.takeSuggestion(null);
    // The meal is one thing: its button has the confirm of the meal itself, and not a list with a button of the same name.
    const meal = kind === "meal" ? (frame?.player?.offers.speak ?? []).find((offer) => offer.body?.kind === "meal") : undefined;
    if (meal?.body != null) {
      setChoosing(null);
      play.askFirst({ act: "meal", body: meal.body, name: meal.name });
      return;
    }
    play.dismissConfirm();
    setOnly(kind);
    setChoosing("speak");
  }, [wish, may]);
  const stillOn = choosing === null || on(choosing);
  useEffect(() => {
    if (!stillOn) setChoosing(null);
  }, [stillOn]);
  // A confirm goes with its act: what cannot be done any longer is not asked about.
  const confirm = play.state.confirm;
  const lapsed = confirm !== null && !on(confirm.act === "rally" ? "rally" : "speak");
  useEffect(() => {
    if (lapsed) play.dismissConfirm();
  }, [lapsed]);
  // The reason is said for a few seconds, and goes when the act can be done after all.
  useEffect(() => {
    if (why === null) return;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);
  useEffect(() => {
    if (why !== null && on(why.act)) setWhy(null);
  }, [why !== null && on(why.act)]);

  // An act is shown if the frame offers it, or says why it does not.
  const shown = free ? MAP_ACTS.filter((act) => states.get(act)?.on === true || states.get(act)?.reason !== null) : [];
  if (shown.length === 0) return null;

  const press = (act: MapAct): void => {
    const state = states.get(act);
    play.dismissConfirm();
    if (state?.on !== true) {
      setChoosing(null);
      if (state?.reason != null) setWhy({ act, reason: state.reason });
      return;
    }
    setWhy(null);
    if (act === "look" || act === "speak") {
      // The list the player opens themselves has all of it.
      setOnly(null);
      setChoosing((now) => (now === act ? null : act));
      return;
    }
    setChoosing(null);
    if (act === "listen") play.listen();
    else play.askRally();
  };

  const groups = (verb: "look" | "speak"): PickerGroup[] => {
    if (verb === "look") return lookGroups(scene, frame?.player ?? null, lang);
    return otherGroups(verb, frame?.player ?? null, lang).map((group) => (group.id === "offered" ? { ...group, options: speechOffers(group.options, only) } : group));
  };

  const choose = (verb: "look" | "speak", option: PickerOption, group: PickerGroup): void => {
    setChoosing(null);
    if (verb === "look") play.look(option.id);
    // The full statement is made on the statement card, where the manager is asked first and sees the three choices.
    else if (option.body?.kind === "statement") play.flows.onCard?.();
    // Laying out all that is held is asked about first. One piece of it is shown at once.
    else if (option.body?.kind === "evidence" && option.body.evidence === undefined) play.askFirst({ act: "show", body: option.body, name: option.name });
    else if (option.body != null) play.other("speak", option.body, option.name);
    else play.other("speak", group.id === "notebook" ? { entry: option.id } : { choice: option.id }, option.name);
  };

  return (
    <div class="around" data-testid="around">
      <div class="verbs" role="group" aria-label={t("dialogue.around")}>
        {shown.map((act) => {
          const state = states.get(act);
          const grey = state?.on !== true;
          return (
            <button
              key={act}
              type="button"
              class={`verb ink-act${choosing === act ? " is-open" : ""}${grey ? " is-off" : ""}${signalClass(play, `verb-${act}`)}`}
              data-sig={`verb-${act}`}
              data-testid={`verb-${act}`}
              data-off={state?.reason ?? ""}
              aria-disabled={grey}
              aria-haspopup={!grey && (act === "look" || act === "speak") ? "dialog" : undefined}
              aria-expanded={!grey && (act === "look" || act === "speak") ? choosing === act : undefined}
              title={grey && state?.reason != null ? offWords(act, state.reason) : t(HINT[act])}
              onClick={() => press(act)}
            >
              <span>{t(LABEL[act])}</span>
              <Underline seed={act} />
            </button>
          );
        })}
      </div>
      {why === null ? null : (
        <p class="around-why" role="status" data-testid="around-why" data-act={why.act} data-reason={why.reason}>
          {offWords(why.act, why.reason)}
        </p>
      )}
      {confirm === null || lapsed ? null : (
        <div class="slips">
          <ActConfirm confirm={confirm} lang={lang} play={play} />
        </div>
      )}
      {choosing === null ? null : (
        <div class="slips">
          <Picker
            inline
            testId={`picker-${choosing}`}
            title={t(PICKER_TITLE[choosing])}
            groups={groups(choosing)}
            empty={choosing === "look" ? t("picker.look.empty") : t("picker.other.empty")}
            onPick={(option, group) => choose(choosing, option, group)}
            onClose={close}
          />
        </div>
      )}
    </div>
  );
}
