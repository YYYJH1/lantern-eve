import { useEffect, useRef, useState } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import { refusalKey } from "../deals.ts";
import type { NotebookEntry } from "../notebook.ts";
import type { Play } from "../play.ts";
import type { Scene } from "../scene.ts";
import { firstDayWitnessChoices, type firstDayReview } from "../tutorial.ts";
import { InkAct } from "./ink.tsx";
import { TrailPeople } from "./source-trail.tsx";
import { sourceWords } from "./source-text.ts";
import { WitnessQuestion } from "./witness-question.tsx";

const STEPS = ["source", "witness", "judgment"] as const;
const ANSWERS = ["damage", "noDamage", "insufficient"] as const;
type Step = (typeof STEPS)[number];
type Answer = (typeof ANSWERS)[number];

function Record({ entry, label, lang }: { entry: NotebookEntry; label: string; lang: Lang }) {
  return (
    <section data-testid="deduction-record" data-id={entry.id}>
      <h4>{label}</h4>
      <p>{pick(entry.text, lang)}</p>
      <p class="deduction-attribution">{sourceWords(entry.source, lang)}</p>
    </section>
  );
}

export function DeductionReview({ review, play, lang, scene, sprites, canJudge, onClose }: {
  review: NonNullable<ReturnType<typeof firstDayReview>>;
  play: Play;
  lang: Lang;
  scene: Scene | null;
  sprites: boolean;
  canJudge: boolean;
  onClose(): void;
}) {
  const { claim, account, accepted } = review;
  const [step, setStep] = useState<Step>("source");
  const [attempt, setAttempt] = useState<Answer | null>(null);
  const currentStep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    currentStep.current?.focus();
  }, [step]);
  const { pair } = play.flows.state;
  const samePair = pair.a === account?.id && pair.b === claim.id;
  const outcome = attempt === "insufficient" && samePair ? pair.outcome : null;
  const waiting = attempt === "insufficient" && samePair && pair.waiting !== null;
  const confirmed = accepted || outcome?.ok === true;
  const wrong = attempt === "damage" || attempt === "noDamage" ? attempt : null;
  const refusal = outcome?.ok === false ? outcome.reason ?? "unknown" : null;
  const verdict = confirmed ? "correct" : refusal !== null ? "refused" : wrong !== null ? "wrong" : "";
  let feedback = "";
  if (confirmed) feedback = t("deduction.correct");
  else if (refusal !== null) feedback = refusal === "not_shown" ? t("pairing.wrong") : t(refusalKey("judge", refusal), { reason: refusal });
  else if (wrong !== null) feedback = t(`deduction.wrong.${wrong}`);
  const choices = account === null ? [] : firstDayWitnessChoices(claim, account);

  const go = (next: Step): void => {
    if (waiting || (next !== "source" && account === null)) return;
    setAttempt(null);
    setStep(next);
  };
  const answer = (value: Answer): void => {
    if (account === null || confirmed || pair.waiting !== null) return;
    if (value === "insufficient") {
      if (!canJudge) return;
      play.flows.setPair(account.id, claim.id);
      play.flows.answer("unsupported");
    }
    setAttempt(value);
  };
  const next = (target: "witness" | "judgment") => (
    <InkAct seed={`deduction-${target}`} data-testid="deduction-next" onClick={() => go(target)}>
      {t(target === "witness" ? "deduction.toWitness" : "deduction.toJudgment")}
    </InkAct>
  );
  const witnessRecord = account === null ? null : (
    <div class="deduction-records"><Record entry={account} label={t("deduction.witness")} lang={lang} /></div>
  );
  const index = STEPS.indexOf(step);

  return (
    <section class="deduction-review" data-testid="deduction-review" data-step={step} aria-label={t("deduction.title")}>
      <header class="deduction-head">
        <h3 class="pairing-title">{t("deduction.title")}</h3>
        <InkAct seed="deduction-close" data-testid="deduction-close" disabled={waiting} onClick={onClose}>{t("deduction.close")}</InkAct>
      </header>
      <ol class="deduction-steps" aria-label={t("deduction.steps")}>
        {STEPS.map((item, i) => (
          <li key={item}>
            <button type="button" ref={item === step ? currentStep : undefined} aria-current={item === step ? "step" : undefined}
              disabled={item !== step && (waiting || (i > index && !confirmed))} onClick={() => { if (item !== step) go(item); }}>
              {t(`deduction.${item}`)}
            </button>
          </li>
        ))}
      </ol>
      <div class="deduction-body" data-state={verdict}>
        {step === "source" ? (
          <>
            <div class="deduction-records"><Record entry={claim} label={t("deduction.claim")} lang={lang} /></div>
            <TrailPeople claim={claim} lang={lang} />
            {claim.chain.length > 0 ? <p class="deduction-attribution">{t("deduction.source.lead")}</p> : null}
            {account === null ? <p>{t("deduction.source.wait")}</p> : next("witness")}
          </>
        ) : null}
        {step === "witness" && account !== null ? (
          !confirmed && choices.length > 1 && account.source.kind === "heard" ? (
            <WitnessQuestion choices={choices} witness={account.source.whoId} scene={scene} sprites={sprites} lang={lang} signal=""
              compare={<>{witnessRecord}{next("judgment")}</>} />
          ) : <>{witnessRecord}{next("judgment")}</>
        ) : null}
        {step === "judgment" && account !== null ? (
          <>
            <div class="deduction-records">
              <Record entry={claim} label={t("deduction.claim")} lang={lang} />
              <Record entry={account} label={t("deduction.witness")} lang={lang} />
            </div>
            <h4>{t("deduction.question")}</h4>
            <div class="deduction-answers" role="group" aria-label={t("deduction.question")}>
              {ANSWERS.map((value) => (
                <button key={value} type="button" class="deduction-answer"
                  data-testid={`deduction-answer-${value === "noDamage" ? "no-damage" : value}`}
                  aria-pressed={confirmed ? value === "insufficient" : attempt === value}
                  disabled={confirmed || pair.waiting !== null || (value === "insufficient" && !canJudge)} onClick={() => answer(value)}>
                  {t(`deduction.answer.${value}`)}
                </button>
              ))}
            </div>
            <p class="deduction-feedback" data-testid="deduction-feedback" data-state={verdict} role="status">{feedback}</p>
          </>
        ) : null}
      </div>
      {index > 0 ? (
        <div class="deduction-actions">
          <InkAct seed="deduction-back" data-testid="deduction-back" disabled={waiting} onClick={() => go(STEPS[index - 1] ?? "source")}>
            {t("deduction.back")}
          </InkAct>
        </div>
      ) : null}
    </section>
  );
}
