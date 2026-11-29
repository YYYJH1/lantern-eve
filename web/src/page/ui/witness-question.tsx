import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { type Lang, pick, t } from "../../i18n/index.ts";
import type { Scene } from "../scene.ts";
import type { WitnessChoice } from "../tutorial.ts";
import { Portrait } from "./portrait.tsx";

export function WitnessQuestion({ choices, witness, scene, sprites, lang, signal, compare }: {
  choices: readonly WitnessChoice[];
  witness: string;
  scene: Scene | null;
  sprites: boolean;
  lang: Lang;
  signal: string;
  compare: ComponentChildren;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const selected = choices.find((choice) => choice.id === picked);
  const state = selected === undefined ? "unanswered" : selected.id === witness ? "correct" : "wrong";
  const cast = new Map(scene?.cast.map((person, index) => [person.id, { person, index }]));
  const position = (id: string): number => cast.get(id)?.index ?? cast.size;
  const order = [...choices].sort((a, b) => position(a.id) - position(b.id));
  const name = selected === undefined ? "" : pick(selected.name, lang);
  const feedback = selected === undefined ? "" : state === "correct" ? t("witness.right", { name }) : selected.via === null
    ? t("witness.wrong", { name }) : t("witness.retold", { name, source: pick(selected.via, lang) });

  return (
    <section class={`witness-question${signal}`} data-testid="witness-question" data-sig="source-trail-witness" data-state={state} aria-label={t("witness.question")}>
      <h4>{t("witness.question")}</h4>
      <div class="witness-choices" role="group" aria-label={t("witness.question")}>
        {order.map((choice) => {
          const { id } = choice;
          const person = cast.get(id)?.person;
          return (
            <button key={id} type="button" class="witness-choice" data-testid="witness-choice" data-person={id} aria-pressed={id === picked} onClick={() => setPicked(id)}>
              {person === undefined ? null : <Portrait person={person} size={42} sprites={sprites} />}
              <span>{pick(choice.name, lang)}</span>
            </button>
          );
        })}
      </div>
      <p class="witness-feedback" data-testid="witness-feedback" role="status">{feedback}</p>
      {state === "correct" ? compare : null}
    </section>
  );
}
