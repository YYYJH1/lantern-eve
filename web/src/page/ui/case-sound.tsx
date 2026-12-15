import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../i18n/index.ts";
import { CUE_SECONDS, type CueId } from "../audio/cues.ts";
import { Engine } from "../audio/engine.ts";
import { volumeGain } from "../audio/plan.ts";
import { soundPrefs } from "../audio/settings.ts";

/** The town is still behind the book. Only an explicit move into the parade plays a phrase. */
export function useCaseSound() {
  const prefs = soundPrefs();
  const [on, setOn] = useState(prefs.value.on);
  const sound = useRef<Engine | null>(null);
  const timer = useRef<number | undefined>(undefined);
  function stop() {
    window.clearTimeout(timer.current);
    sound.current?.dispose();
    sound.current = null;
  }
  useEffect(() => {
    const off = prefs.subscribe(() => {
      setOn(prefs.value.on);
      if (!prefs.value.on) stop();
    });
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      off();
      document.removeEventListener("visibilitychange", stop);
    };
  }, [prefs]);
  function play(cue: CueId) {
    stop();
    const { on, effects } = prefs.value;
    if (!on || !effects || document.hidden || typeof AudioContext === "undefined") return;
    try {
      const engine = sound.current = new Engine();
      engine.setVolumes({ master: 1, music: 0, ambience: 0, effects: volumeGain(effects) }, 0);
      engine.start();
      engine.cue(cue);
      timer.current = window.setTimeout(stop, (CUE_SECONDS[cue] + 0.2) * 1000);
    } catch {
      // A browser may refuse to open a sound device. The ending is still playable.
      stop();
    }
  }
  const control = <label class="case-sound"><input type="checkbox" data-testid="case-sound" checked={on}
    onChange={event => prefs.setOn(event.currentTarget.checked)} />{t("sound.title")}</label>;
  return { control, play, stop };
}
