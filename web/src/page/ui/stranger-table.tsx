import { useId } from "preact/hooks";

function CarryingPole() {
  return <>
    <g fill="none" stroke="#483024">
      <path d="M288 83Q370 60 460 23" stroke-width="11" />
      <path d="M287 80Q369 57 460 20" stroke="#d8a562" stroke-width="5" />
      {[298, 427].map((x, i) => <g key={x} transform={`translate(${x} 0)`}>
        <path d={`M-37 137 0 ${i ? 34 : 79} 37 137`} stroke-width="3" />
        <path d="M-38 122h76l-9 47h-58Z" fill="#b17b49" stroke-width="3" />
        <path d="M-35 132h70m-68 8h66m-64 8h62" stroke="#e4b376" stroke-width="4" />
        <path d="M-25 125l4 29m9-29 2 29m35-29-4 29m-9-29-2 29M-38 124h76" stroke-width="3" />
      </g>)}
    </g>
  </>;
}

function TeaSet() {
  return <>
    <ellipse cx="177" cy="220" rx="103" ry="17" fill="#3a2226" opacity=".58" />
    <g stroke="#472622" stroke-width="3">
      <path d="M255 158c80-38 48 58 4 49v-12c26 4 51-51 1-24Z" fill="#8b412a" />
      <path d="M147 177q-32-9-47-38H79q15 12 27 41t44 26Z" fill="#ab5630"/>
      <path d="M168 139c-45 17-47 66-20 78 20 9 87 10 107 0 32-19 21-62-19-78Z" fill="#984628" />
      <ellipse cx="201" cy="142" rx="41" ry="8" fill="#6c3125" />
      <path d="M157 139q45-36 88 0-45 10-88 0Z" fill="#b96134" />
      <ellipse cx="201" cy="119" rx="10" ry="7" fill="#833522" />
    </g>
    <path d="M140 181q4-16 23-24m9-22q11-8 26-8m-103 17 12 16" fill="none" stroke="#e99352" stroke-width="4" />
    <path d="M149 210q52 19 110-2" stroke="#79331e" stroke-width="5" fill="none" />
    {[90, 345].map(x => <g key={x} transform={`translate(${x} ${x === 90 ? 212 : 199})`}>
      <ellipse cx="-7" cy="48" rx="60" ry="10" fill="#372024" opacity=".52" />
      <ellipse cy="42" rx="51" ry="11" fill="#97a99e" stroke="#343638" stroke-width="2"/>
      <path d="M-40 0q2 49 40 45Q38 49 40 0Z" fill="#e9e0c8" stroke="#343638" stroke-width="2" />
      <path d="M-38 11q38 17 76 0M-33 24q33 14 66 0" fill="none" stroke="#3f6575" stroke-width="4" />
      <ellipse rx="39" ry="9" fill="#91552b" stroke="#fcf2d4" stroke-width="4"/>
      <path d="M-25-1q10-5 29-4" stroke="#f1bc61" stroke-width="2" fill="none" />
      <path d="M2-14c-18-23 21-22 0-50m11 45c-5-11 12-13 7-25" fill="none" stroke="#f9f3db" opacity=".7" stroke-width="3" />
    </g>)}
  </>;
}

function Counter() {
  return <>
    <path d="M54 144h203l43 127-147 6-138-8Z" fill="#473232" stroke="#382527" stroke-width="4" />
    <path d="M61 132q56-7 100 7 46-14 99-5l36 124q-87-7-139 13-47-16-134-9Z" fill="#dfcba0" stroke="#5c4032" stroke-width="3" />
    <path d="M161 139l-4 132" stroke="#a98961" stroke-width="6" />
    <g fill="none" stroke="#ac785c">
      <path d="M67 145q55-3 85 5l-2 104q-48-11-112-6Zm105 4q34-8 79-4l30 99q-47-5-113 9Z" />
      {[0, 1, 2, 3].map(i => <path key={i} d={`M${84 + 17 * i} 146l${-23 + 5 * i} 102M${185 + 17 * i} 146l${2 + 5 * i} 101`} />)}
    </g>
    <path d="M99 156l-5 25m-1 6-4 19m-5 11-1 8m32-62-2 17m17-10-2 36m8 13-1 15m65-78 1 11m3 9 2 29m11-54 6 32" stroke="#776049" stroke-width="4" />
    <g transform="translate(264 113) rotate(-9)">
      <path d="M-5 7H103l22 162H-2Z" fill="#492c24" opacity=".55" />
      <path d="M0 0h110l22 159H9Z" fill="#f7e7bd" stroke="#7a5136" stroke-width="2" />
      <path d="M10 8h92l19 142H18Z" stroke="#ba7053" fill="none" />
      <path d="M86 25l8 69M67 24l2 20m1 8 5 27M51 26l3 49m-18-50 3 23" stroke="#684938" stroke-width="4" />
      <path d="M30 96h36l4 36H33Z" stroke="#a72e23" stroke-width="4" fill="none" />
      <path d="M41 104h17l2 20H43Z" fill="#b73526" />
    </g>
    {[[41,200],[31,219],[59,215],[392,149],[415,168],[404,194]].map(([x,y]) => <g key={x} transform={`translate(${x} ${y})`}>
      <ellipse cy="3" rx="17" ry="12" fill="#654525" stroke="#392418" stroke-width="2" />
      <ellipse rx="17" ry="11" fill="#cca363" stroke="#64452b" stroke-width="2" />
      <path d="M-5-4H5v8H-5Z" fill="#593a28" stroke="#f4ce7f" stroke-width="2" />
    </g>)}
  </>;
}

export function StrangerTable({ tea }: { tea: boolean }) {
  const id = useId();
  return <figure class="stranger-lamp">
    <svg viewBox="0 0 460 300" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stop-color={tea ? "#94aca9" : "#8393a4"} /><stop offset="1" stop-color="#f8e7c1" />
        </linearGradient>
        <radialGradient id={`${id}-desk`} cy="0" r=".95">
          <stop stop-color="#d6a66c" /><stop offset="1" stop-color="#61372b" />
        </radialGradient>
      </defs>
      <path fill={`url(#${id}-sky)`} d="M0 0h460v156H0Z" />
      <path d="M0 23q59-11 106 21 35-11 57-8t45-10q24-9 75 25 49-33 84-24L460 9v82H0Z" fill="#6e8786" opacity=".7" />
      <path d="M0 62q45-22 116-5t98-2q18-8 48-1t73-5q43-40 125 4v74H0Z" fill="#486466" />
      <path d="M0 90h460v37H0Z" fill="#91aaab" />
      <path d="M110 94h70m-33 5h49m-97 4h34m141 8h50m-13-8h21m30-8h39" stroke="#e9e3c7" stroke-width="2" />
      {[30,188,253,377].map(x => <g key={x} transform={`translate(${x} 0)`}>
        <path d="M-21 62h51v29h-51Z" fill="#ded7be" stroke="#344049" stroke-width="2"/>
        <path d="M-33 63Q-3 58 3 41q16 15 37 20l-8 5h-55Z" fill="#35434a" />
        <path d="M-13 72h12v14h-12ZM10 70h9v21h-9Z" fill="#535555" />
      </g>)}
      <path d="M0 0h18v119h424V0h18v155H0ZM93 0h11v120H93Zm236 0h11v120h-11Z" fill="#392829" />
      <path d="M17 116h426M14 10h431M98 0v114M334 0v114" stroke="#80513b" stroke-width="4" />
      {tea && <CarryingPole />}
      <path d="M0 154h460v146H0Z" fill={`url(#${id}-desk)`} />
      <path d="M0 156h460M0 193h460M0 237h460M0 283h460" stroke="#41252a" stroke-width="2" opacity=".72"/>
      <path d="M23 166q55 4 104 0m166 107q76-11 167-2M0 289h157m-157-89h100m182-21h147" stroke="#eeb574" fill="none" opacity=".52" />
      {tea ? <TeaSet /> : <Counter />}
    </svg>
  </figure>;
}
