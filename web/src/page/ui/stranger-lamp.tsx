import { useId } from "preact/hooks";
import { t } from "../../i18n/index.ts";
import { parts, type Part } from "../stranger.ts";
import { Circle } from "./ink.tsx";

/** Neither the drawing nor the places to inspect depend on the stranger's story. */
export function StrangerLamp({ selected, onCheck, scene }: {
  selected: Part | null;
  onCheck?: (part: Part) => void;
  scene: "inn" | "ferry" | "lit" | "left" | "gone" | "string";
}) {
  const id = useId();
  const parade = scene !== "inn" && scene !== "ferry";
  const lit = scene === "inn" || scene === "lit";
  const sample = lit || scene === "left";
  const paint = (key: string) => `url(#${id}-${key})`;
  return (
    <figure class="stranger-lamp">
      <svg viewBox="0 0 460 300" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-mist`} x2="0" y2="1">
            <stop stop-color="#435767" /><stop offset=".57" stop-color="#c9beb0" /><stop offset="1" stop-color="#718893" />
          </linearGradient>
          <linearGradient id={`${id}-canal`} x2=".15" y2="1">
            <stop stop-color="#405564" /><stop offset=".38" stop-color="#abb6b0" /><stop offset="1" stop-color="#485969" />
          </linearGradient>
          <radialGradient id={`${id}-wood`} cy="0" r=".84">
            <stop stop-color={lit ? "#d09053" : "#946c51"} /><stop offset="1" stop-color="#462c2b" />
          </radialGradient>
          <radialGradient id={`${id}-halo`}>
            <stop stop-color="#ffd773" stop-opacity=".92" /><stop offset="1" stop-color="#ffbe4d" stop-opacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-silk`} r=".7" cy=".53">
            <stop stop-color={lit ? "#fffad0" : "#e4c991"} />
            <stop offset=".55" stop-color={lit ? "#ffcb64" : "#cea674"} />
            <stop offset="1" stop-color={lit ? "#cf5329" : "#966046"} />
          </radialGradient>
          <pattern id={`${id}-lattice`} width="32" height="54" patternUnits="userSpaceOnUse">
            <path d="M16 0v13L30 27 16 41v13M16 13 2 27l14 14M0 27h32" fill="none" stroke="#412f2e" stroke-width="4" />
          </pattern>
          <g id={`${id}-festive`}>
            <circle r="34" fill={paint("halo")} />
            <path d="M0-15v-9m0 39v10" stroke="#712825" stroke-width="2" />
            <ellipse rx="16" ry="14" fill="#ca3e24" stroke="#732c21" />
            <ellipse rx="11" ry="14" fill="#f68238" />
            <ellipse rx="6" ry="14" fill="#ffdd74" />
            <path d="M-7-14H7M-7 14H7" stroke="#713628" stroke-width="4" />
            <path d="M0 21v9" stroke="#d44a27" stroke-width="4" />
          </g>
          <path id={`${id}-cloud`} d="M-35 9c9-1 13-6 14-11 2-10 13-12 18-7 4-16 26-13 26 0 14 1 14 20 1 20H4q-7 0-13 5c-8 6-19 3-24 1 14 1 17-9 27-10h25c9 0 9-11 2-11-5 0-6 6-2 6m-22-4c-8-8-14 6-6 5 6-1 12-2 12-9 0-9 13-12 15-3M-37 13q9 0 15-6" />
          <path id={`${id}-knot`} d="M230 209l-13 10c-8 6 0 13 7 6l12-11c4-4-3-9-6-5l-11 12 11 12 11-12-11-12c-3-4-10 1-6 5l12 11c7 7 15 0 7-6Z" />
        </defs>

        <g transform={scene === "ferry" ? "translate(-114 -64) scale(1.65)" : undefined}>
          <path fill={paint("mist")} d="M0 0h460v230H0Z" />
          <circle cx="115" cy="59" r="18" fill="#efe4c8" />
          <path fill="#fff6cf" opacity=".3" d="M40 64q26-7 55-3t64 3q-38 5-119 0m271 24q47-9 119-3Z" />
          <path fill="#667883" opacity=".68" d="M0 71q35-13 75 9l24 12 35-13q10-4 42 11t92 13l60-21q14-11 41 1t91-29v109H0Z" />
          <path fill="#425965" d="M0 118q52-26 104-8l35-13 15 4 64-12 72 26 66-25 66 13 38-14v75H0Z" />
          <path fill={paint("canal")} d="M0 148h460v80H0Z" />
          <g stroke="#35434a" stroke-width="2">
            <path d="M36 159V97h49v18h28v13h35v24Z" fill="#b3b6aa" />
            <path d="M32 99q23-5 34-22 8 13 29 20l-9 4H34Zm52 16q16-4 19-12 6 13 24 14H84Zm25 13q14-1 21-10 9 11 27 12l-48 2Z" fill="#35434a" />
            <path d="M40 146h70v9l-70 9Z" fill="#495762" />
            <path d="M51 112h25v23H51ZM92 125h12v12H92Zm28 10h12v10h-12Z" fill="#efb664" />
            <path d="M59 112v23m8-23v23m-16-14h25m22 5v11m28-2v10" />
          </g>
          <path d="M298 159q24 0 50-28t42-4q16 14 49 17v20l-43-2c-2-38-45-42-51 0Z" fill="#657178" stroke="#394752" stroke-width="2"/>
          <path d="M317 146q16-8 31-25t40-5q21 19 44 20m-103 6v-9m12-1v-9m13-2v-9m15 6v-9m15 11v-9m15 20v-9m13 16v-9" stroke="#374750" stroke-width="3" fill="none" />
          <path d="M342 161q5 18 11 17 10-8 28 1 6 5 20-18Z" fill="#dee4c5" opacity=".4" />
          <g stroke="#fce6b1" opacity=".7">
            <path d="M51 168h28m-20 4h13m-25 4h31m10-15h12m-16 6h10m232 19h69m-40-4h12m-41 9h35M98 203h37m-32-5h19" />
          </g>
          <g transform={scene === "ferry" ? "translate(-54 -182) scale(2)" : undefined}>
            <path fill="#2d3c45" d="M89 183q21 8 63-2l-10 10h-45Zm11 3q4-24 19-9l4 9Z" />
            <path stroke="#3a434b" stroke-width="2" d="m132 176 24 22M88 193h47m-33 3h19" />
            <path d="M104 176q7-10 12 9m-16-1q4-17 11 1m-15 1q16 5 47 0" stroke="#b09c77" fill="none" />
          </g>
        </g>
        {scene === "ferry" ? <g stroke="#513c30" stroke-width="2">
          <path d="M279 300l77-39h104v39Z" fill="#ae734b" />
          <path d="M303 288h157M331 274h129M348 300l42-39m12 39 15-39" stroke="#68493b" />
          <path d="M363 271v-54h17v54q-8 5-17 0" fill="#81553b" />
          <ellipse cx="371.5" cy="217" rx="8.5" ry="3" fill="#dbac79"/>
          <path d="M251 246q54 46 128-8m-16-5q8 4 17 0m-17 5q8 4 17 0" fill="none" stroke="#d7bc83" stroke-width="3"/>
        </g> : <>
          {parade && <>
            <path fill="#172341" opacity=".54" d="M0 0h460v220H0Z" />
            <path fill="#242637" d="M192 167q53 12 97-10l-10 16-73 6Z" />
            <path d="M216 156v18m27-24v22m27-26v20" stroke="#362f32" stroke-width="2" />
            {([[63,101],[102,114],[139,124],[216,156],[243,150],[270,146],[302,133],[331,113],[357,94],[382,94],[405,113]] as const).map(([x, y]) =>
              <g key={x} transform={`translate(${x} ${y})`}>
                <use href={`#${id}-festive`} transform="scale(.35)" />
                <path class="water-glint" style={{ animationDelay: `-${x * 9}ms` }} d="M-4 1h8m-11 4h5m-3 4h11" transform={`translate(0 ${182 - y})`}
                  opacity=".65" stroke="#ffc369" stroke-width="2"/>
              </g>)}
          </>}
          <path d="M0 1H460v231H0ZM24 15v190h412V15Z" fill="#2f2226" fill-rule="evenodd" />
          <path fill={paint("lattice")} d="M17 10h33v200H17Zm393 0h33v200h-33Z"/>
          <path fill="none" stroke="#472e2b" stroke-width="10" d="M49 7v202M411 7v202M0 16h460M0 205h460" />
          <path stroke="#966046" stroke-width="1.5" d="M54 16v184M406 16v184M50 200h359M15 8h431M0 211h460" />
          <path d="M0 224h460v76H0Z" fill={paint("wood")} />
          <path d="M0 242h460M0 278h460M0 227h460" stroke="#361e22" opacity=".7" />
          <path d="M44 236h63q12 0 22-3 13-4 61-3m149 37q47 4 121-3M0 286q62 2 92 0c56-6 98 0 154 2s122-3 166-2M128 262h67m80-17h144m-187 34h71" stroke="#f5b572" fill="none" opacity=".42" />
          <ellipse cx="231" cy="247" rx="143" ry="23" fill={paint("halo")} opacity={lit ? ".55" : "0"} />
          <ellipse cx="90" cy="269" rx="53" ry="6" fill="#281921" opacity=".65" />
          <path d="M71 237l7 27q0 8 36 3l9-30Z" fill="#c5c3ae" stroke="#3b3031" stroke-width="2"/>
          <path d="M76 253q23 10 43 0m-42 5q22 10 41 0" fill="none" stroke="#446275" stroke-width="2" />
          <ellipse cx="97" cy="237" rx="26" ry="6" fill="#693a25" stroke="#e2d3b1" stroke-width="3" />

          {scene === "string" && <>
            <path d="M50 9Q230 148 410 9" fill="none" stroke="#452322" stroke-width="3" />
            {[94, 160, 230, 300, 366].map(x =>
              <use key={x} href={`#${id}-festive`} transform={`translate(${x} ${109 - (230 - x) ** 2 / 466}) scale(1.3)`} />)}
          </>}
          {sample && <g>
            <ellipse cx="230" cy="286" rx="30" ry="4" fill="#311b20" opacity=".6" />
            <circle cx="230" cy="126" r="152" fill={paint("halo")} opacity={lit ? ".83" : "0"} />
            <path d="M230 0v24l-51 24m51-24 51 24" stroke="#4d251e" fill="none" stroke-width="3" />
            <path d="M227 0v24l-41 19" stroke="#e7994d" fill="none" />
            <g stroke="#5c271e" stroke-width="3">
              <path d="M174 42h112l32 15-7 125-32 17h-98l-32-17-7-125Z" fill="#8f3823"/>
              <path d="m142 62 37 8 6 114-36-9Z" fill={lit ? "#df7834" : "#a86b45"} />
              <path d="m318 62-37 8-6 114 36-9Z" fill={lit ? "#ee9744" : "#b78155"} />
              <path d="M179 68h102l-6 116h-90Z" fill={paint("silk")} />
            </g>
            <g fill="none" stroke="#f5b962" stroke-width="2">
              <path d="m145 58 34 7h102l34-7m-139-12h108m-132 133 36 8h84l36-8m-121 16h86"/>
              <path d="M151 59q21-4 31-12m-3 17 13-17m88 17-12-17m42 12q-22-6-30-12" stroke-width="1"/>
            </g>
            <g fill="none" stroke="#a63c27" stroke-width="2">
              <path d="M188 92V77h16m52 0h16v15m-3 61v22h-18m-42 0h-18v-22"/>
              <path d="M191 86h6v-6m66 0v6h6m-75 78h6v8m60 0v-8h6" />
              <use href={`#${id}-cloud`} transform="translate(230 119)" stroke-width="2.6"/>
              <use href={`#${id}-cloud`} transform="translate(163 122) rotate(-3) scale(.36 .9)"/>
              <use href={`#${id}-cloud`} transform="translate(298 122) rotate(3) scale(-.36 .9)"/>
              <path d="M208 144q15 5 32-1t22 0m-38 7q21-6 28-2m-55-53q17 0 24-6t19-2"/>
            </g>
            <path d="M179 67l6 118m96-118-6 118" stroke="#7b4221" stroke-width="8" />
            <path d="M180 68l6 116m94-116-6 116" stroke="#fbc676" stroke-width="3"/>
            <path d="m274 102 11 2-1 17-11-3Z" fill="#d89850" stroke="#6b331e" stroke-width="2" />
            <path d="m275 104 9 6m-9-2 9 6m-9-2 8 6m-8-2 3 2" stroke="#ffebb6" stroke-width="2"/>
            <path d="M229 197v54m3-54v52" stroke="#6b171a" stroke-width="3"/>
            <use href={`#${id}-knot`} fill="none" stroke="#721518" stroke-width="6"/>
            <use href={`#${id}-knot`} fill="none" stroke="#fc7240" stroke-width="2"/>
            <circle cx="230" cy="221" r="2.5" fill="#ffe086" />
            <path d="M224 241h12l9 38q-14 6-30 0Z" fill="#b8231e" stroke="#691821" stroke-width="2"/>
            <path d="m226 244-7 35m10-35-2 37m6-37 5 35m-3-35 7 34" stroke="#f96a35" stroke-width="2"/>
            <path d="M224 239h12m-13 6h14" stroke="#fabe57" stroke-width="4"/>
            <circle cx="230" cy="205" r="5" fill="#649886" stroke="#fada82" stroke-width="2"/>
          </g>}
        </>}
      </svg>
      {onCheck && parts.map(part => (
        <button key={part} type="button" class={`sample-part sample-${part}`} data-testid={`stranger-hit-${part}`}
          aria-pressed={selected === part} aria-label={t(`stranger.part.${part}`)} onClick={() => onCheck(part)}>
          {selected === part && <Circle kind="round" />}
        </button>
      ))}
    </figure>
  );
}
