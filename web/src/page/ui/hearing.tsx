import { CompareCitations } from "./compare-citations.tsx";
import { type Lang, pick, t } from "../../i18n/index.ts";
import { nextStep, questionForLine, type Speech } from "../hearing.ts";
import type { NotebookEntry } from "../notebook.ts";
import type { Play } from "../play.ts";
import type { Clarified, StatementCard } from "../slice.ts";
import { CLERK, isOpeningAccount } from "../tutorial.ts";
import { InkAct } from "./ink.tsx";
import { partName } from "./statement-text.ts";
import { bare } from "./format.ts";

/** Ask about one passage at a time. The cast comes from the meeting, the quote from an acquired observation. */
export function Hearing({ speech, heard, entries, card, play, lang }: {
  speech: Speech; heard: Clarified; entries: readonly NotebookEntry[]; card: StatementCard; play: Play; lang: Lang;
}) {
  const step = nextStep(speech);
  const { wrong, day } = speech.result;
  const questions = speech.lines.filter(line => wrong.length ? wrong.includes(line.part) : line.part === "cause");
  const present = (npc: string) => heard.audience.some(row => row.npc === npc);
  const pending = step === "amend" || step === "proof";
  const manager = t("clarify.exchange.manager");
  return (
    <section class="hearing" data-testid="hearing" data-step={step}>
      {step !== "settled" && step !== "amend" ? <p class="hearing-next">{t(`hearing.next.${step}`)}</p> : null}
      {questions.map(line => {
        const option = card.parts.find(p => p.part === line.part)?.options.find(o => o.id === line.option);
        if (!option) return null;
        const { id, source, topic, admitted } = questionForLine(line, entries);
        const account = topic === "rumour" ? entries.find(e => e.id === id && isOpeningAccount(e)) : null;
        const respondent = account ? CLERK : source?.whoId;
        const zhou = topic === "drunk" && present("zhou_zhanggui");
        const neighbours = heard.audience.filter(row => row.npc !== respondent && !["li_er", "zhou_dalang", "old_he"].includes(row.npc));
        const asking = zhou ? "zhou_zhanggui" : (neighbours.find(row => row.after !== "for") ?? neighbours[0])?.npc;
        const speaker = asking ? pick(play.nameOf(asking), lang) : t("hearing.margin");
        const here = respondent && present(respondent);
        const back = () => {
          play.flows.dismissStated();
          if (id) play.flows.pointAt(id, { entry: id, part: line.part, option: line.option });
          else play.flows.returnToDraft(line.part);
        };
        return (
          <details class="hearing-line" data-testid={`hearing-${line.part}`} key={line.part} open={pending}>
            <summary>{t("hearing.ask", { part: partName(line, lang) })}</summary>
            <p><strong>{manager}</strong>{t("hearing.read", { text: bare(pick(option.text, lang)) })}</p>
            <p data-testid="hearing-question"><strong>{speaker}</strong>{t(zhou ? "hearing.zhou" : source?.part === "lamp" ? "case.talk.lamp.press" : `hearing.q.${topic}`)}</p>
            {account ? (
              <p data-testid="hearing-witness" data-here={!!here}>
                <strong>{here ? pick(play.nameOf(CLERK), lang) : manager}</strong>
                {here ? t("clarify.clerk.here") : t("clarify.clerk.away", { note: bare(pick(account.text, lang)) })}
              </p>
            ) : admitted ? (
              <p data-testid="hearing-admitted"><strong>{manager}</strong>{t("hearing.read", { text: bare(pick(admitted.text, lang)) })}</p>
            ) : source ? (
              <p data-testid="hearing-witness" data-here={!!here}>
                <strong>{here ? pick(source.who, lang) : manager}</strong>
                {here ? t(`case.talk.${source.part}.limit`) : t("hearing.cite", { name: pick(source.who, lang), words: t(`case.talk.${source.part}.limit`) })}
              </p>
            ) : <p><strong>{manager}</strong>{t(`hearing.seek.${topic}`)}</p>}
            {source && !pending && topic !== "rumour" ? <p><strong>{manager}</strong>{t(`hearing.infer.${topic}`)}</p> : null}
            <CompareCitations ids={line.notes} entries={entries} lang={lang} onReturn={() => {
              play.flows.dismissStated();
              play.flows.returnToDraft(line.part);
            }} />
            <InkAct seed={line.part} data-testid="hearing-open" onClick={back}>{t(id ? "hearing.open" : "hearing.edit")}</InkAct>
          </details>
        );
      })}
      {step !== "settled" ? <p class="hearing-when">{t(day < 5 ? "hearing.tomorrow" : "hearing.final")}</p> : null}
    </section>
  );
}
