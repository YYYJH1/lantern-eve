import { type Lang, pick, t } from "../../i18n/index.ts";
import type { NotebookEntry } from "../notebook.ts";
import type { Play } from "../play.ts";
import type { Scene } from "../scene.ts";
import type { SliceFrame } from "../slice.ts";
import { firstDayWitnessChoices, type firstDayTrail } from "../tutorial.ts";
import { signalClass } from "./guide.tsx";
import { InkAct } from "./ink.tsx";
import { WitnessQuestion } from "./witness-question.tsx";

interface Props {
  trail: NonNullable<ReturnType<typeof firstDayTrail>>;
  judgments: SliceFrame["judgments"];
  play: Play;
  lang: Lang;
  scene: Scene | null;
  sprites: boolean;
  verbs: ReadonlySet<string>;
  onClose(): void;
}

export function TrailPeople({ claim, lang }: { claim: NotebookEntry; lang: Lang }) {
  const named = claim.chain.filter((person) => person !== null);
  const pending = claim.chain.at(-1) === null;
  if (named.length === 0) return null;
  return (
    <ol class="trail-people" aria-label={t("trail.route")}>
      {named.map((person, index) => {
        const stillToAsk = pending && index === named.length - 1;
        return (
          <li key={`${person.id ?? pick(person, lang)}-${index}`} data-testid="source-trail-person" data-person={person.id} data-pending={stillToAsk}>
            {pick(person, lang)}{stillToAsk ? <span class="trail-pending">{t("trail.pending")}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The route the manager actually learned, ending at the next person or at the accounts to compare. */
export function SourceTrail({ trail, judgments, play, lang, scene, sprites, verbs, onClose }: Props) {
  const { claim, account, source } = trail;
  const { pair } = play.flows.state;
  if (account !== null && ((pair.a === account.id && pair.b === claim.id) || judgments?.some((j) => j.a === account.id && j.b === claim.id && j.relation === "unsupported"))) return null;
  const partner = play.state.talk?.npc ?? null;
  const next = source?.action?.npc ?? null;
  const finishTalk = next !== null && partner !== null && partner !== next;
  const askingHere = next !== null && partner === next;
  // Selecting two notes only changes the page, even while an answer's time remains to be paid.
  const canCompare = verbs.has("judge") && play.playing && pair.waiting === null;
  const choices = account === null ? [] : firstDayWitnessChoices(claim, account);
  const compare = account === null ? null : (
    <InkAct seed="trail-compare" class={signalClass(play, "source-trail-compare")} data-sig="source-trail-compare" data-testid="source-trail-compare" disabled={!canCompare} onClick={() => play.flows.setPair(account.id, claim.id)}>
      {t("pairing.title")}
    </InkAct>
  );
  const follow = (): void => {
    if (source?.action == null) return;
    onClose();
    if (askingHere) play.askSource(claim.id, claim.text);
    else play.flows.run({ ...source, action: { ...source.action, item: claim.id } });
  };
  return (
    <section class="source-trail" data-testid="source-trail" data-claim={claim.id} aria-label={t("trail.title")}>
      <h3 class="pairing-title">{t("trail.title")}</h3>
      <p class="trail-claim">{pick(claim.text, lang)}</p>
      <TrailPeople claim={claim} lang={lang} />
      {account !== null ? (
        choices.length > 1 && account.source.kind === "heard" ? (
          <WitnessQuestion key={`${claim.id}:${account.id}`} choices={choices} witness={account.source.whoId} scene={scene} sprites={sprites} lang={lang} signal={signalClass(play, "source-trail-witness")} compare={compare} />
        ) : compare
      ) : finishTalk ? (
        <InkAct seed="trail-leave" data-testid="source-trail-leave" disabled={!play.playing} onClick={() => play.leave()}>{t("talk.btn.leave")}</InkAct>
      ) : next !== null ? (
        <InkAct seed="trail-next" data-testid="source-trail-next" disabled={!play.playing || (askingHere ? play.owing || !(verbs.has("ask_source") || verbs.has("askSource")) : !verbs.has("move"))} onClick={follow}>
          {t("trail.follow", { name: pick(claim.chain.at(-2) ?? { zh: next, en: next }, lang) })}
        </InkAct>
      ) : null}
    </section>
  );
}
