import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { t, type MessageKey } from "../../i18n/index.ts";
import type { BoatInspection } from "../play.ts";
import { Circle, CloseCorner, InkAct } from "./ink.tsx";

const PLACES = ["bow", "side", "rope"] as const;
type Pick = (typeof PLACES)[number] | "clear";

interface Props {
  inspection: BoatInspection;
  day: number;
  knowsRail: boolean;
  onClose(): void;
  onConfirm(finding: "side" | "clear"): void;
  onNote(entry: string): void;
}

export function BoatInspectionSheet({ inspection, day, knowsRail, onClose, onConfirm, onNote }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [miss, setMiss] = useState<MessageKey | null>(null);
  const searching = inspection.mode === "inspect";
  const scratched = inspection.mode === "inspect" ? inspection.scratched : inspection.entry !== null;
  const mark = searching ? picked : scratched ? "side" : null;
  const state = searching ? picked === null ? "looking" : "selected" : scratched ? "marked" : "empty";
  const prompt: MessageKey = picked === null ? "boat.find" : picked === "side" && scratched ? "boat.pale" : `boat.pick.${picked}`;
  const empty = knowsRail ? "boat.empty" : day <= 2 ? "boat.rail" : "boat.watch";
  const words: MessageKey = searching ? miss ?? prompt : scratched ? "boat.result" : empty;

  useLayoutEffect(() => {
    const dialog = sheet.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const entry = inspection.mode === "recorded" ? inspection.entry : null;

  const select = (spot: Pick | null): void => {
    setPicked(spot);
    setMiss(spot === null ? "boat.outside" : null);
  };
  const confirm = (): void => {
    if (picked === null) return;
    if (picked === (scratched ? "side" : "clear")) {
      onConfirm(picked === "side" ? "side" : "clear");
      return;
    }
    setMiss(picked === "clear" ? "boat.again" : "boat.miss");
    setPicked(null);
  };

  return (
    <dialog
      ref={sheet}
      class="paper-page boat-inspection"
      data-testid="boat-inspection"
      data-mode={inspection.mode}
      data-state={state}
      aria-labelledby="boat-inspection-title"
      aria-describedby="boat-inspection-status"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <CloseCorner label={t("notebook.close")} testid="boat-inspection-close" onClose={onClose} />
      <h2 id="boat-inspection-title">{t(inspection.mode === "review" ? "boat.review.title" : "boat.inspect.title")}</h2>
      <figure class="boat-scene" data-testid="boat-scene" onClick={() => { if (searching) select(null); }}>
        <img src={`${import.meta.env.BASE_URL}evidence/ferry-boat.webp`} width="1536" height="1024" alt={t(!searching && scratched ? "boat.scene.scratched" : "boat.scene")} draggable={false} />
        {scratched ? <span class="boat-scratches" aria-hidden="true"><i /><i /><i /></span> : null}
        {searching ? PLACES.map((spot) => (
          <button type="button" key={spot} class={`boat-spot boat-${spot}`} data-testid={`boat-${spot}`}
            aria-label={t(`boat.spot.${spot}`)} aria-pressed={picked === spot}
            onClick={(event) => { event.stopPropagation(); select(spot); }} />
        )) : null}
        {mark !== null && mark !== "clear" ? <Circle class={`boat-mark boat-${mark}`} /> : null}
      </figure>
      <div class="boat-result">
        <p id="boat-inspection-status" data-testid="boat-inspection-status" role="status">{t(words)}</p>
        {searching ? (
          <div class="boat-actions">
            <InkAct seed="boat-clear" data-testid="boat-clear" aria-pressed={picked === "clear"} onClick={() => select("clear")}>{t("boat.clear")}</InkAct>
            <InkAct seed="boat-confirm" data-testid="boat-confirm" disabled={picked === null} onClick={confirm}>{t("boat.confirm")}</InkAct>
          </div>
        ) : null}
        {inspection.mode === "recorded" ? (
          entry === null ? <InkAct seed="boat-done" data-testid="boat-done" onClick={onClose}>{t("boat.done")}</InkAct> :
          <InkAct seed="boat-note" data-testid="boat-inspection-note" onClick={() => onNote(entry)}>{t("boat.openNote")}</InkAct>
        ) : null}
      </div>
    </dialog>
  );
}
