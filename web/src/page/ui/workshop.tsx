import { Circle } from "./ink.tsx";
import { t } from "../../i18n/index.ts";
import { OBJECTS, type ObjectId } from "../lantern-days.ts";

/** The same room at both visits. None of the workshop drawing depends on the night's route. */
export function Workshop({ testing, choosing, lit, selected, act, peek, scene }: {
  testing: boolean;
  choosing: boolean;
  lit: boolean;
  selected: ObjectId | null;
  act(a: ObjectId | "examine"): void;
  /** Looks at the lit lantern again, where looking is not a move. */
  peek?(): void;
  scene?: "early" | "closed" | "clear" | "pair";
}) {
  return (
    <figure class="workshop" data-scene={scene}>
      <svg viewBox="0 0 600 400" role="img" aria-label={t(scene === "closed" ? "days.view.closed" : scene === "pair" ? "days.view.pair" : lit ? "lost.scene.lit" : "lost.scene.empty")}>
        <defs>
          <linearGradient id="workshop-paper" x2="0" y2="1">
            <stop stop-color={lit ? "#e6ae66" : "#b5c8bd"} />
            <stop offset="1" stop-color={lit ? "#945940" : "#739084"} />
          </linearGradient>
          <radialGradient id="workshop-glow">
            <stop stop-color="#ffdf88" stop-opacity=".86" /><stop offset="1" stop-color="#ffdf88" stop-opacity="0" />
          </radialGradient>
          <radialGradient id="workshop-silk">
            <stop stop-color="#ffe99c" /><stop offset=".6" stop-color="#ffab52" /><stop offset="1" stop-color="#cf4433" />
          </radialGradient>
          <pattern id="workshop-lattice" width="48" height="58" patternUnits="userSpaceOnUse">
            <path d="M0 0H48V58H0ZM17 0V12H31V0M17 58V46H31V58M0 29H48" fill="none" stroke="#544038" stroke-width="3" />
          </pattern>
          <g id="workshop-carp" fill="#a02f29">
            <path d="M-27 -1Q-16 -15 0 -8Q12 -4 17 0L29 -8Q27 0 29 8L17 1Q-10 17 -27 -1M-9 -5L2 -14L5 -5" />
            <circle cx="-18" cy="-2" r="2" fill="#ffdd7e" />
          </g>
        </defs>
        <path fill="#372b2b" d="M0 0H600V400H0z" />
        <path fill="url(#workshop-paper)" d="M16 19H584V311H16z" />
        {[21, 419].map((x) => (
          <g key={x}>
            <rect x={x} y="39" width="160" height="181" fill={lit ? "#7b5a50" : "#d8e4ce"} stroke="#4c332b" stroke-width="10" />
            <rect x={x} y="39" width="160" height="181" fill="url(#workshop-lattice)" />
          </g>
        ))}
        <path d="M14 23H586M14 224H586M185 18V295M413 18V295" fill="none" stroke="#4b332e" stroke-width="15" />
        <path d="M0 306L600 299V400H0Z" fill="#715042" />
        <path d="M130 306L9 400M243 303L201 400M361 303L407 400M470 301L594 400M0 344L600 338" fill="none" stroke="#463533" stroke-width="2"/>
        <ellipse cx="314" cy="341" rx="251" ry="22" fill="#362833" opacity=".55" />
        <path d="M208 279V56H392V279M191 53H408" stroke="#452b26" stroke-width="11" fill="none" />
        <path d="M196 50H406M213 63V203M388 63V217" stroke="#b67e54" stroke-width="2" fill="none" />
        <path d="M300 56V72q0 12 8 4" stroke="#48372f" stroke-width="3" fill="none" />
        {lit ? (
          <g id="main-carp" transform={scene === "pair" ? "translate(-69 0)" : undefined}>
            <circle cx="300" cy="149" r="185" fill="url(#workshop-glow)" />
            <path d={testing ? "M300 68V88M300 199V224" : "M300 68V88M300 199V207"} stroke="#932e2b" stroke-width="4" />
            <path d="M266 86C220 100 219 171 266 197H334C381 172 378 99 334 86Z" fill="url(#workshop-silk)" stroke="#a03627" stroke-width="3" />
            {[-2, -1, 0, 1, 2].map((r) => <path key={r} d={`M${300 + r * 14} 89q${r * 24} 52 0 105`} fill="none" stroke="#c45e32" opacity=".65" />)}
            {[88, 195].map((y) => <rect key={y} x="262" y={y - 6} width="76" height="12" rx="3" fill="#7a3429" stroke="#edb65b" stroke-width="2" />)}
            <use href="#workshop-carp" transform="translate(288 123) rotate(-17)" />
            <use href="#workshop-carp" transform="translate(313 155) rotate(163)" />
            <g transform={testing ? undefined : "translate(0 -17)"} data-testid="lost-fringe">
              <path d="M294 220h12l4 29h-20Z" fill="#bc3f27" />
              <path d="M293 224h14M295 229v18M300 229v21M305 229v18" stroke="#f09844" stroke-width="2" />
            </g>
          </g>
        ) : null}
        {scene === "pair" ? <use href="#main-carp" transform="translate(138 0)" /> : null}
        <g stroke="#422f28" stroke-linejoin="round" stroke-width="3">
          <path fill="#593c2b" d="M66 269h21v94H66zM513 269h21v94h-21zM125 269h15v47h-15zM465 269h15v47h-15z"/>
          <path fill="#ac7045" d="M41 271l66-32h385l67 32H41" />
          <path fill="#744734" d="M41 271h518v20H41z" />
          <path fill="#d5a164" d="M111 283H489" stroke="#b78052" />
          <path d="M131 252l84 -9l49 11l-93 9zM365 252l65-9l32 15l-73 4z" fill="#d9be89" stroke="#946943" />
          <path d="M54 201l18 59h35l10-60M70 222l-31-61m39 60l-9-79m17 80l9-79m-2 79l22-65" fill="#986045" stroke="#583932" stroke-width="6" />
          <path d="M111 204q-15 16 -58 0" fill="none" stroke="#dba15e" />
          <path d="M442 241l14-18l36 1l13 19z" fill="#977955" />
          <ellipse cx="473" cy="223" rx="20" ry="5" fill="#e6ce97" />
        </g>
        {lit && (scene === "clear" || scene === "pair") &&
          (scene === "pair" ? [231, 369] : [300]).map(x =>
            <ellipse key={x} class="lamp-pool" cx={x} cy="257" rx="101" ry="16" fill="url(#workshop-glow)" opacity=".54" />)}
        {!scene ? <>
        <g transform="translate(522 191) rotate(-14)">
          <path d="M0 -21V6" stroke="#b3362b" stroke-width="4" />
          <path d="M-8 8H9L16 55Q0 61-16 55Z" fill="#c43026" stroke="#75201b" stroke-width="2" />
          {[-2, -1, 0, 1, 2].map((r) => <path key={r} d={`M${r * 3} 13l${r * 3} 40`} stroke="#f49338" stroke-width="2" />)}
          <circle r="9" fill="#df5833" stroke="#ffbc50" stroke-width="4" />
        </g>
        <g transform="translate(275 323) rotate(9)" stroke="#4a2d23" stroke-width="3" stroke-linejoin="round">
          <path d="M0 6L125 11" stroke="#c88c4b" stroke-width="10" />
          <path d="M-4 10L-10 -16L-32 -9L-36 -23L-12 -35L-8 -49L1 -36L9 -42L12 -20L17 5Z" fill="#d9a75b" />
          <circle cx="-12" cy="-25" r="3" fill="#382520" stroke="none" />
          <path d="M-9 -12L12 -19M-4 1L14 -5" stroke="#9e3923" stroke-width="5" />
        </g>
        {!testing ? (
          <g>
            <path d="M113 258l74-5l13 15l-3 37l-10 14l-64-7l-6-36Z" fill="#476f86" stroke="#2c4657" stroke-width="3" />
            <path d="M121 271l77-3M124 302l66 7M125 308l63 7M148 269l-4 35m31-35l-2 36" stroke="#a3b1a7" stroke-width="2" fill="none" />
          </g>
        ) : null}
        </> : null}
        {scene === "closed" ? (
          <g>
            <rect width="600" height="400" fill="#1d2e48" opacity=".75" />
            {[0, 300].map(x => <g key={x} transform={`translate(${x} 0)`}>
              <rect width="298" height="400" fill="#492f2c" stroke="#251c20" stroke-width="8" />
              <rect x="24" y="7" width="250" height="236" fill="#9b7455" stroke="#241c24" stroke-width="8" />
              {[65,107,149,191,233].map(u => <path key={u} d={`M${u} 8V244`} stroke="#4f332b" stroke-width="8"/>)}
              <path d="M24 72H274M24 180H274M22 383V267H274V383Z" fill="none" stroke="#291e22" stroke-width="9" />
            </g>)}
            <path d="M224 270H376" stroke="#aea078" stroke-width="14"/>
            <rect x="282" y="266" width="36" height="45" rx="6" fill="#c4af76" stroke="#342329" stroke-width="4" />
            <path d="M300 281V296" stroke="#342329" stroke-width="6"/>
          </g>
        ) : null}
      </svg>
      {testing ? <button class="workshop-hit at-lamp" data-testid="lost-lamp" aria-label={t("lost.examine")} onClick={() => act("examine")} /> : null}
      {peek ? <button class="workshop-hit at-lamp" data-testid="lost-lit-lamp" aria-label={t("lost.examine")} onClick={peek} /> : null}
      {choosing ? OBJECTS.map((id) => (
        <button key={id} class={`workshop-hit at-${id}`} data-testid={`lost-hit-${id}`} aria-pressed={selected === id} aria-label={t(`lost.item.${id}`)} onClick={() => act(id)}>
          {selected === id ? <Circle /> : null}
        </button>
      )) : null}
    </figure>
  );
}
