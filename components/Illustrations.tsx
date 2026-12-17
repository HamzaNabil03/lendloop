import type { ReactNode } from "react";

// Drawn by hand as SVG: no image files to load, sharp at any size. The colors
// are fixed, like a picture's, and come from the palette in globals.css.
const GREEN = "#1f6f54";
const DEEP = "#185a44";
const PALE = "#e1ebe6";
const LIGHT = "#f7f8f6";
const STEEL = "#cfd9d5";
const AMBER = "#f2b84b";
const INK = "#1c2321";

const DRILL =
  "M10 0H84L96 8H128V16H96L84 24H52L60 74H66A6 6 0 0 1 72 80V92A6 6 0 0 1 66 98H26A6 6 0 0 1 20 92V80A6 6 0 0 1 26 74H30L22 24H10A10 10 0 0 1 0 14V10A10 10 0 0 1 10 0Z";

const SAW_TEETH = Array.from(
  { length: 16 },
  (_, i) => `L${150 - i * 9 - 4.5} ${35 + i * 1.1} L${150 - i * 9 - 9} ${27 + i * 1.1}`,
).join(" ");

function Drill() {
  return (
    <>
      <path d={DRILL} fill={AMBER} />
      <path d="M96 8H128V16H96Z" fill={STEEL} />
      <path d="M20 80H72V92A6 6 0 0 1 66 98H26A6 6 0 0 1 20 92Z" fill={INK} />
      <path d="M14 8H52M14 15H52" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    </>
  );
}

function Hammer() {
  return (
    <>
      <rect x="22" y="22" width="13" height="118" rx="6" fill={AMBER} />
      <path d="M48 6C64 6 72 14 78 28C68 22 58 22 48 24Z" fill={STEEL} />
      <rect x="4" y="4" width="46" height="24" rx="4" fill={STEEL} />
    </>
  );
}

function House({ color }: { color: string }) {
  return (
    <>
      <rect x="8" y="32" width="64" height="48" fill={LIGHT} />
      <path d="M0 36L40 4L80 36Z" fill={color} />
      <rect x="18" y="52" width="16" height="28" fill={color} />
      <rect x="46" y="48" width="16" height="14" fill={AMBER} />
    </>
  );
}

/** The shared shed: every tool has its place, and one is out on loan. */
export function ToolWall() {
  return (
    <svg
      className="tool-wall"
      viewBox="0 0 440 330"
      role="img"
      aria-label="A wall of shared tools. A hammer, a saw and a wrench hang in place. The drill is out on loan: its outline holds a tag that says it is back on Friday."
    >
      <defs>
        <pattern id="pegs" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="11" cy="11" r="2.2" fill={DEEP} />
        </pattern>
      </defs>
      <rect width="440" height="330" rx="14" fill={GREEN} />
      <rect width="440" height="330" rx="14" fill="url(#pegs)" />

      <g transform="translate(36 34)">
        <Hammer />
      </g>

      <g transform="translate(150 44)">
        <path
          d={`M0 0L150 12V27${SAW_TEETH}L0 44Z`}
          fill={STEEL}
          transform="translate(156 0) scale(-1 1)"
        />
        <path
          fillRule="evenodd"
          fill={AMBER}
          d="M0 -8H-8A16 16 0 0 0 -24 8V40A16 16 0 0 0 -8 56H8L14 -8ZM-8 8H-2L-5 38H-8A4 4 0 0 1 -12 34V12A4 4 0 0 1 -8 8Z"
          transform="translate(226 0) scale(-1 1) translate(62 0)"
        />
      </g>

      <g transform="translate(392 176) rotate(14)">
        <rect x="-8" y="-40" width="16" height="104" rx="8" fill={STEEL} />
        <circle cy="-46" r="23" fill={STEEL} />
        <path d="M-8 -72H8V-48L0 -42L-8 -48Z" fill={GREEN} />
        <circle cy="54" r="4" fill={GREEN} />
      </g>

      <g transform="translate(136 158) scale(1.35)">
        <path d={DRILL} fill={DEEP} stroke={AMBER} strokeWidth="2.2" strokeDasharray="6 5" />
      </g>
      <g transform="rotate(-5 284 246)">
        <path d="M232 196L246 226" stroke={LIGHT} strokeWidth="2" />
        <path d="M236 222H344A6 6 0 0 1 350 228V262A6 6 0 0 1 344 268H236L222 245Z" fill={LIGHT} />
        <circle cx="238" cy="245" r="4" fill={GREEN} />
        <text x="252" y="251" fontSize="16" fontWeight="600" fill={INK}>
          Back Friday
        </text>
      </g>
    </svg>
  );
}

function Scene({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 280 160" aria-hidden="true">
      <rect width="280" height="160" rx="10" fill={PALE} />
      {children}
    </svg>
  );
}

function ShedScene() {
  return (
    <Scene>
      <rect x="62" y="62" width="156" height="78" fill={LIGHT} />
      <path d="M46 66L140 18L234 66Z" fill={GREEN} />
      <rect x="78" y="74" width="124" height="66" fill={DEEP} />
      <g transform="translate(94 82) scale(.36)">
        <Hammer />
      </g>
      <g transform="translate(128 84) scale(.5)">
        <Drill />
      </g>
      <path d="M30 140H250" stroke={GREEN} strokeWidth="4" strokeLinecap="round" />
    </Scene>
  );
}

function CalendarScene() {
  const days = Array.from({ length: 21 }, (_, i) => i);
  return (
    <Scene>
      <rect x="64" y="24" width="152" height="116" rx="8" fill={LIGHT} />
      <path d="M64 48V32A8 8 0 0 1 72 24H208A8 8 0 0 1 216 32V48Z" fill={GREEN} />
      <path d="M96 16V32M184 16V32" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <rect x="91" y="83" width="78" height="20" rx="5" fill={AMBER} />
      {days.map((day) => (
        <circle
          key={day}
          cx={80 + (day % 7) * 20}
          cy={67 + Math.floor(day / 7) * 26}
          r="3.5"
          fill={day >= 8 && day <= 11 ? INK : STEEL}
        />
      ))}
      <circle cx="214" cy="132" r="18" fill={GREEN} stroke={PALE} strokeWidth="4" />
      <path d="M206 132L212 138L223 126" fill="none" stroke={LIGHT} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </Scene>
  );
}

function ReturnScene() {
  return (
    <Scene>
      <g transform="translate(14 62)">
        <House color={GREEN} />
      </g>
      <g transform="translate(186 62)">
        <House color={INK} />
      </g>
      <g fill="none" stroke={GREEN} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M60 54C92 16 188 16 218 50M218 50L216 36M218 50L204 48" />
        <path d="M176 126C156 138 124 138 104 126M104 126L108 138M104 126L117 124" />
      </g>
      <g transform="translate(108 46) scale(.54)">
        <Drill />
      </g>
    </Scene>
  );
}

const STEPS = [
  {
    scene: <ShedScene />,
    title: "List what you own",
    text: "Add the tools that sit in your garage, with their condition.",
  },
  {
    scene: <CalendarScene />,
    title: "Ask for your dates",
    text: "Pick a tool and the days you need it. Its owner says yes or no.",
  },
  {
    scene: <ReturnScene />,
    title: "Borrow it, bring it back",
    text: "The owner marks it returned, and it is free for the next neighbor.",
  },
];

/** What the stage shows before, or instead of, the 3D scene. */
export function StageScenes() {
  return (
    <>
      <div className="stage-scene">
        <ToolWall />
      </div>
      {STEPS.map(({ scene, title }) => (
        <div key={title} className="stage-scene">
          {scene}
        </div>
      ))}
    </>
  );
}

export function HowItWorks() {
  return (
    <ol className="steps">
      {STEPS.map(({ scene, title, text }) => (
        <li key={title}>
          {scene}
          <div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
