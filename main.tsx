import { useGraphViewport } from "./graphViewport";
import { analyze, DEMO_KEY } from "./analysis";
import { AccessForm, SignIn, Profile, useInvestigator } from "./Auth";
import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Shrink,
  Maximize,
  Minimize,
  Fingerprint,
  ArrowUpRight,
  ArrowRight,
  Network,
  Play,
  Pause,
  Minus,
  Plus,
  RotateCcw,
  Move,
  Download,
  Upload,
  Menu,
  X,
  ScanLine,
  Activity,
  Landmark,
  ShieldCheck,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif";
import "@fontsource/instrument-serif/400-italic.css";
import "./style.css";
import "./entrance.css";
import Globe from "./Globe";
import {
  replay,
  money,
  type Account,
  type Frame,
  type Policy,
  type Analysis,
  type TracedTransfer,
} from "./case";
import sample from "./demo.csv?raw";

import demo from "./synthetic.json?raw";
import { Cases, SaveCase, type Saved, type Stored } from "./Cases";
import { Review, tools } from "./Desk";
import { useBoards } from "./boards";
import { RecoveryTimes } from "./RecoveryTimes";
import { Rings } from "./Rings";
import { Signals } from "./Signals";
type Choose = (id: string) => void;
const pages: Record<string, string> = {
  dashboard: "Dashboard",
  network: "Network",
  signals: "Signals",
  rings: "Rings",
  trail: "Money Trail",
  recovery: "Recovery",
  report: "Case Report",
  cases: "Cases",
  alerts: "Review",
};
const label = (id: string) => (id === "ATM" ? id : "Account " + id);
function save(data: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Home({ start }: { start: () => void }) {
  return (
    <main className="home">
      <Globe />
      <div className="rays" />
      <section>
        <h1>
          Trace the money.
          <br />
          <em>Uncover the network.</em>
        </h1>
        <p>
          Follow stolen funds across accounts and see where
          <br className="wide" /> investigators could recover the most.
        </p>
        <button className="launch" onClick={start}>
          <span>
            <ScanLine size={19} />
            ₹1,00,000 demo case
          </span>
          <strong>
            Trace funds <ArrowRight size={17} />
          </strong>
        </button>
      </section>
    </main>
  );
}
function Graph({
  children,
  full,
  state,
  selected,
  choose,
}: {
  children?: React.ReactNode;
  full: Frame;
  state: Frame;
  selected: string;
  choose: Choose;
}) {
  type Point = { x: number; y: number };
  const [moved, place] = useState(new Map<string, Point>());

  const drag = useRef<{
    pointer: number;
    id: string;
    start: Point;
    offset: Point;
    active: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const levels: Account[][] = [],
    pos = new Map<string, { x: number; y: number; layer: number }>();
  for (const a of full.accounts.values()) {
    const layer =
      Math.max(-1, ...Array.from(a.sources, (id) => pos.get(id)?.layer ?? -1)) +
      1;
    (levels[layer] ??= []).push(a);
    pos.set(a.id, { layer, x: 0, y: 0 });
  }
  const compact = levels.some((l) => l.length >= 3);
  const w = Math.max(900, 176 + (levels.length - 1) * (compact ? 208 : 186));
  const h = compact
    ? Math.max(620, ...levels.map((l) => l.length * 86 + 172))
    : levels.some((l) => l.length > 1)
      ? 610
      : 450;
  const {
    viewport,
    shell,
    canvas,
    view,
    viewBox,
    background,
    zoomBy,
    fit,
    reset,
    toggle,
    fullscreen,
  } = useGraphViewport(w, h);
  levels.forEach((l, i) =>
    l.forEach((a, j) => {
      const x = 88 + (i * (w - 176)) / Math.max(1, levels.length - 1);
      const y = compact
        ? 96 + ((h - 172) * (j + 0.5)) / l.length
        : l.length === 1
          ? h / 2
          : j === 0
            ? 155
            : h - 155;
      Object.assign(pos.get(a.id)!, { x, y });
    }),
  );
  if (compact && pos.has("ATM")) {
    const exit = pos.get("ATM")!;
    const sender = pos.get(full.events.find((e) => e.b === "ATM")!.a)!;
    if (levels[exit.layer].length >= 3) {
      exit.x = sender.x;
      exit.y = h - 40;
    }
  }
  // Keep the label on its original side when the pointer crosses the midline.
  const above = new Set(
    [...pos].filter(([, p]) => p.y < h / 2).map(([id]) => id),
  );
  for (const [id, p] of moved) if (pos.has(id)) Object.assign(pos.get(id)!, p);
  useLayoutEffect(() => {
    const el = viewport.current,
      point = pos.get(selected);
    if (
      !el ||
      !point ||
      drag.current ||
      fullscreen ||
      view.frame ||
      view.zoom !== 1 ||
      view.x ||
      view.y
    )
      return;
    const x = (point.x / w) * el.scrollWidth,
      y = (point.y / h) * el.scrollHeight;
    if (x < el.scrollLeft + 64 || x > el.scrollLeft + el.clientWidth - 64)
      el.scrollLeft = x - el.clientWidth / 2;
    if (y < el.scrollTop + 42 || y > el.scrollTop + el.clientHeight - 42)
      el.scrollTop = y - el.clientHeight / 2;
  }, [selected, view, fullscreen]);
  function pointer(e: React.PointerEvent<SVGGElement>) {
    const matrix = e.currentTarget.ownerSVGElement!.getScreenCTM()!.inverse();
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix);
  }
  function begin(e: React.PointerEvent<SVGGElement>, id: string) {
    if (!e.isPrimary || e.button !== 0 || drag.current) return;
    const p = pointer(e),
      node = pos.get(id)!;
    suppressClick.current = false;
    drag.current = {
      id,
      pointer: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      offset: { x: p.x - node.x, y: p.y - node.y },
      active: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent<SVGGElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    if (
      !d.active &&
      Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) < 4
    )
      return;
    d.active = true;
    suppressClick.current = true;
    const p = pointer(e),
      box = e.currentTarget.getBBox();
    // Constrain both the marker and its caption to the visible, zoomed viewport.
    const el = viewport.current!,
      svg = e.currentTarget.ownerSVGElement!;
    const matrix = svg.getScreenCTM()!,
      rect = el.getBoundingClientRect();
    // Map the visible panel back to graph units after a pan or zoom.
    function clamp(
      value: number,
      start: number,
      extent: number,
      offset: number,
      size: number,
      limit: number,
    ) {
      const low = Math.max(0, start) - offset + 8;
      const high = Math.min(limit, start + extent) - offset - size - 8;
      return high < low
        ? (low + high) / 2
        : Math.max(low, Math.min(high, value));
    }
    const x = clamp(
      p.x - d.offset.x,
      (rect.left - matrix.e) / matrix.a,
      el.clientWidth / matrix.a,
      box.x,
      box.width,
      w,
    );
    const y = clamp(
      p.y - d.offset.y,
      (rect.top - matrix.f) / matrix.d,
      el.clientHeight / matrix.d,
      box.y,
      box.height,
      h,
    );
    place((prev) => new Map(prev).set(d.id, { x, y }));
  }
  function finish(e: React.PointerEvent<SVGGElement>) {
    if (drag.current?.pointer === e.pointerId) drag.current = null;
  }
  return (
    <div
      ref={shell}
      className={fullscreen ? "graphShell expanded" : "graphShell"}
    >
      <div className="graph">
        <div className="controls">
          {(
            [
              ["Zoom out", Minus, -0.2],
              ["Reset zoom", RotateCcw, 0],
              ["Zoom in", Plus, 0.2],
            ] as const
          ).map(([title, Icon, z]) => (
            <button
              key={title}
              title={title}
              onClick={() => (z ? zoomBy(z) : reset())}
            >
              <Icon size={17} />
            </button>
          ))}
          <button
            title="Fit to Screen"
            aria-label="Fit to Screen"
            onClick={fit}
          >
            <Shrink size={17} />
          </button>
          <button
            title="Reset account positions"
            aria-label="Reset account positions"
            onClick={() => place(new Map())}
          >
            <Move size={17} />
          </button>
          <button
            title={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            onClick={toggle}
          >
            {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
        <div
          className="scroll"
          ref={viewport}
          {...background}
          style={!compact && !fullscreen ? { maxHeight: "none" } : undefined}
        >
          <svg
            ref={canvas}
            width="100%"
            style={{
              minWidth:
                fullscreen || view.frame ? 0 : w * (compact ? 0.78 : 0.74),
              aspectRatio: view.frame && !fullscreen ? w + "/" + h : undefined,
              minHeight: view.frame && !fullscreen ? "45dvh" : undefined,
              maxHeight: view.frame && !fullscreen ? "68dvh" : undefined,
              display: "block",
            }}
            viewBox={viewBox}
          >
            <defs>
              {["#c9aaff", "#70d7c7", "#edc67c"].map((color, i) => (
                <radialGradient key={i} id={"orb" + i} cx=".32" cy=".22" r=".8">
                  <stop stopColor="white" />
                  <stop offset=".35" stopColor={color} />
                  <stop
                    offset="1"
                    stopColor={["#483e85", "#165359", "#775230"][i]}
                  />
                </radialGradient>
              ))}
              <linearGradient id="edge">
                <stop stopColor="#7ac9c5" />
                <stop offset="1" stopColor="#f1d49c" />
              </linearGradient>
            </defs>
            {full.events.map(({ a, b, id, v }, i) => {
              const { x, y } = pos.get(a)!,
                end = pos.get(b)!,
                mid = (x + end.x) / 2;
              const back = x > end.x;
              const lane = compact ? 80 : 29;
              // Shift lower-branch labels away from the central account caption.
              const offset =
                compact || back
                  ? 0
                  : y === h / 2 && end.y > y
                    ? 13
                    : end.y === h / 2 && y > end.y
                      ? -13
                      : 0;
              const bend = Math.min(24, Math.abs(x - end.x) / 2);
              const path = back
                ? `M${x} ${y} V${lane + bend} Q${x} ${lane} ${x - bend} ${lane} H${end.x + bend} Q${end.x} ${lane} ${end.x} ${lane + bend} V${end.y}`
                : `M${x} ${y} C${mid} ${y},${mid} ${end.y},${end.x} ${end.y}`;
              return (
                <g key={id} opacity={i < state.events.length ? 1 : 0.15}>
                  <path
                    d={path}
                    stroke={
                      x === end.x || y === end.y ? "#abd2c5" : "url(#edge)"
                    }
                    fill="none"
                    strokeWidth="2"
                  />
                  <circle r="3" fill="#fff2cc">
                    <animateMotion
                      dur="2.8s"
                      repeatCount="indefinite"
                      path={path}
                    />
                  </circle>
                  <text
                    x={mid + (x === end.x ? 38 : offset)}
                    y={back ? lane - 8 : (y + end.y) / 2 - 8}
                  >
                    {money(v)}
                  </text>
                </g>
              );
            })}
            {[...full.accounts.values()].map(({ id, role }, i) => {
              const { x, y } = pos.get(id)!,
                on = id === selected;
              return (
                <g
                  key={id}
                  className="node"
                  aria-pressed={on}
                  onPointerDown={(e) => begin(e, id)}
                  onPointerMove={move}
                  onPointerUp={finish}
                  onPointerCancel={finish}
                  onLostPointerCapture={finish}
                  transform={`translate(${x} ${y})`}
                  tabIndex={0}
                  role="button"
                  aria-label={label(id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      choose(id);
                    }
                  }}
                  onClick={(e) => {
                    if (!suppressClick.current || e.detail === 0) choose(id);
                    suppressClick.current = false;
                  }}
                  opacity={state.accounts.has(id) ? 1 : 0.4}
                >
                  {compact ? (
                    <>
                      <rect
                        x="-52"
                        y="-21"
                        width="104"
                        height="42"
                        rx="10"
                        fill={on ? "#443c30" : "#0e1d23"}
                        stroke={on ? "#ebd19d" : "#65aea6"}
                      />
                      <text className="balance" y="-2">
                        {id.slice(0, 9)}
                      </text>
                      <text className="role" y="15">
                        {state.accounts.has(id)
                          ? money(state.accounts.get(id)!.left)
                          : "—"}
                      </text>
                    </>
                  ) : (
                    <>
                      <circle
                        r={i ? 37 : 52}
                        stroke={on ? "#efd39c" : "#c4ffff55"}
                        fill="#101922df"
                        strokeDasharray={on ? "" : "2 4"}
                        strokeWidth="2"
                      />
                      <circle
                        r={i ? 25 : 34}
                        fill={`url(#orb${i ? (on ? 2 : 1) : 0})`}
                      />
                      <text
                        className="letter"
                        y={id.length >= 5 ? 4 : 6}
                        style={id.length >= 5 ? { fontSize: 13 } : undefined}
                      >
                        {id.slice(0, 5)}
                      </text>
                      <g
                        transform={
                          "translate(0 " +
                          (above.has(id) ? -86 : i ? 78 : 92) +
                          ")"
                        }
                      >
                        <rect
                          x="-64"
                          y="-23"
                          width="128"
                          height="57"
                          rx="9"
                          fill={on ? "#3b3d35" : "#0a1014"}
                          stroke={on ? "#edd5a0" : "#405254"}
                          strokeWidth={on ? 2 : 1}
                        />
                        <text className="balance" y="0">
                          {state.accounts.has(id)
                            ? money(state.accounts.get(id)!.left)
                            : "—"}
                        </text>
                        <text className="role" y="20">
                          {role}
                        </text>
                      </g>
                    </>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      {children}
    </div>
  );
}
function Ledger({
  events,
  open,
  current,
}: {
  events: TracedTransfer[];
  open: Choose;
  current?: string;
}) {
  return (
    <div className="ledger">
      {events.map((e) => (
        <button key={e.id} onClick={() => open(current === e.b ? e.a : e.b)}>
          <small>{e.t}</small>
          <span>
            {e.a} → {e.b}
          </span>
          <b>
            {money(e.v)}
            {e.original !== e.v && <small> of {money(e.original)}</small>}
          </b>
        </button>
      ))}
    </div>
  );
}
function History({ a }: { a: Account }) {
  let sum = 0;
  const series = a.events.map(
    (e) => (sum = Math.max(0, sum + (e.b === a.id ? e.v : -e.v))),
  );
  const peak = Math.max(...series, 1);
  return (
    <svg
      className="history"
      viewBox="0 0 100 40"
      role="img"
      aria-label={"Balance after each transfer " + series.map(money).join(", ")}
    >
      {Array.from({ length: 24 }, (_, i) => {
        const n = Math.floor((i * series.length) / 24);
        const y = 38 - (35 * series[n]) / peak;
        return (
          <path
            key={i}
            d={`M${2 + i * 4} 39 V${y}`}
            stroke={n === series.length - 1 ? "#e9d3aa" : "#91a2a8"}
            strokeDasharray="1 3"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <title>
              {a.events[n].t} · {money(series[n])}
            </title>
          </path>
        );
      })}
    </svg>
  );
}
function Detail({ account: a, choose }: { account?: Account; choose: Choose }) {
  if (!a)
    return <aside>Select a connected account or advance the replay.</aside>;
  return (
    <aside>
      <span className="gold">
        <Landmark size={20} />
        {a.role}
      </span>
      <h2>{label(a.id)}</h2>
      <div className="amount">
        <small>
          {a.id === "ATM" ? "Cash withdrawn" : "Estimated remaining"}
        </small>
        <h2>{money(a.left)}</h2>
        <History a={a} />
      </div>
      <div className="pair">
        <div>
          Received<b>{money(a.incoming)}</b>
        </div>
        <div>
          Sent<b>{money(a.out)}</b>
        </div>
      </div>
      <h3>
        <Activity size={18} /> Full dataset ·{" "}
        {a.score == null ? "Withdrawal" : a.band + " · " + a.score + "/100"}
      </h3>
      {a.reasons.length ? (
        a.reasons.map((r) => <p key={r}>{r}</p>)
      ) : (
        <p>No matching review rules.</p>
      )}
      <h3>Linked transfers</h3>
      <Ledger events={a.events} current={a.id} open={choose} />
      {/* Account navigation includes senders and receivers. */}
      <div className="links">
        {[...new Set([...a.sources, ...a.targets])].map((id) => (
          <button key={id} onClick={() => choose(id)}>
            {id}
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
    </aside>
  );
}
function Explorer({
  full,
  initial,
  trail,
}: {
  full: Frame & { frame: (n: number) => Frame };
  initial: string;
  trail: boolean;
}) {
  const [n, setN] = useState(trail ? 1 : full.events.length),
    [playing, play] = useState(false),
    [selected, choose] = useState(trail ? full.events[0].b : initial);
  const state = full.frame(n),
    last = state.events.at(-1)!;
  function seek(next: number) {
    setN(next);
    choose(full.events[next - 1].b);
  }
  useEffect(() => {
    if (!playing) return;
    if (n >= full.events.length) {
      play(false);
      return;
    }
    const t = setTimeout(() => seek(n + 1), 1550);
    return () => clearTimeout(t);
  }, [playing, n]);
  return (
    <div className="workspace">
      <section>
        <Graph {...{ full, state, selected, choose }}>
          <div className="timeline">
            <button
              title={playing ? "Pause" : "Play"}
              onClick={() => {
                if (n === full.events.length) seek(1);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <div>
              <span>
                {last.t} IST · {last.a} → {last.b} · {money(last.v)}
              </span>
              <input
                aria-label="Transfer"
                type="range"
                min={1}
                max={full.events.length}
                value={n}
                onChange={(e) => {
                  play(false);
                  seek(+e.target.value);
                }}
              />
            </div>
            <small>
              {n} / {full.events.length}
            </small>
          </div>
        </Graph>
        {trail && <Ledger events={state.events} open={choose} />}
      </section>
      <Detail account={state.accounts.get(selected)} choose={choose} />
    </div>
  );
}
function RingPreview({ raw, seed }: { raw: string; seed: string }) {
  const [result, set] = useState<Analysis>(),
    [id, select] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    let live = true;
    analyze(raw, seed)
      .then((next) => {
        if (live) {
          set(next);
          select(next.disputed.events[0].b);
        }
      })
      .catch(() => {
        if (live) fail("Preview unavailable. Try Trace to reopen the group.");
      });
    return () => {
      live = false;
    };
  }, [raw, seed]);
  if (!result) return <p>{error || "Drawing trail…"}</p>;
  const frame = replay(result),
    account = frame.accounts.get(id);
  return (
    <div className="ringPreview panel">
      <h3>Traced flow · {seed}</h3>
      <Graph full={frame} state={frame} selected={id} choose={select} />
      {account && (
        <p className="gold">
          {id} · {account.role} · {money(account.left)}{" "}
          {id === "ATM" ? "withdrawn" : "remaining"} · {account.band || "Exit"}{" "}
          {account.score}
        </p>
      )}
    </div>
  );
}
function UploadCase({ load }: { load: (text: string) => void }) {
  const [error, set] = useState("");
  return (
    <section className="panel upload">
      <Upload size={36} />
      <h2>Import transactions</h2>
      <p>
        Use synthetic data only. Upload a transaction CSV or an FZ-2 graph JSON
        with accounts, devices, beneficiaries and transfers. Limit 1 MB and
        1,000 transfers. Select the reported transfer after import.
      </p>
      <p>Transaction ID, Sender, Receiver, Amount, Timestamp</p>
      <label className="primary">
        Choose CSV or JSON
        <input
          hidden
          type="file"
          accept=".csv,.json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = "";
            try {
              if (file.size > 1000000) throw Error("Choose a CSV under 1 MB.");
              load(await file.text());
            } catch (err) {
              set(err instanceof Error ? err.message : "Unable to read file");
            }
          }}
        />
      </label>
      <button onClick={() => save(sample, "demo.csv")}>Download CSV</button>
      <button onClick={() => save(demo, "synthetic.json")}>
        Download graph
      </button>
      <button onClick={() => load(demo)}>Use FZ-2 demo</button>
      <p role="alert">{error}</p>
    </section>
  );
}
function App() {
  const { user, pending } = useInvestigator();
  const [demoMode, setDemoMode] = useState(
    () => sessionStorage.getItem(DEMO_KEY) === "active",
  );
  useLayoutEffect(() => {
    if (user) {
      sessionStorage.removeItem(DEMO_KEY);
      setDemoMode(false);
    }
  }, [user?.id]);
  function exitDemo() {
    sessionStorage.removeItem(DEMO_KEY);
    sessionStorage.removeItem("mt-demo-v1-guest");
    history.replaceState(null, "", location.pathname + location.search);
    setDemoMode(false);
    window.scrollTo(0, 0);
  }
  if (!user && !demoMode)
    return (
      <main className="landing entrance">
        <div className="entrySky">
          <Globe />
          <div className="rays" />
        </div>
        <header>
          <div className="brand">
            <Fingerprint />
            MuleTrace<span>India</span>
          </div>
        </header>
        <section className="welcome">
          <h1>
            Trace the money.
            <br />
            <em>Uncover the network.</em>
          </h1>
          <p>
            Follow stolen funds across accounts and see where investigators
            could recover the most.
          </p>
        </section>
        <section className="accessCard auth">
          <div className="gold">
            <ShieldCheck size={18} /> Investigator access
          </div>
          <AccessForm pending={pending} />
          <div className="entryDivider">or</div>
          <button
            className="tryDemo"
            onClick={() => {
              sessionStorage.setItem(DEMO_KEY, "active");
              setDemoMode(true);
            }}
          >
            <ScanLine size={18} />
            Try demo
            <ArrowRight size={16} />
          </button>
          <small>Explore synthetic data without an account.</small>
        </section>
      </main>
    );
  return <Workspace user={user} exitDemo={exitDemo} />;
}

function Workspace({
  user,
  exitDemo,
}: {
  user: ReturnType<typeof useInvestigator>["user"];
  exitDemo: () => void;
}) {
  const [lastUser, setLastUser] = useState<string | null>(null);
  useEffect(() => {
    if (lastUser && lastUser !== user?.id) {
      window.location.reload();
      return;
    }
    if (user) setLastUser(user.id);
  }, [user?.id, lastUser]);
  const [page, setPage] = useState(() => {
      const requested = location.hash.slice(1);
      return Object.hasOwn(pages, requested) ||
        Object.hasOwn(tools, requested) ||
        requested === "upload"
        ? requested
        : "network";
    }),
    [menu, toggle] = useState(false),
    [raw, setRaw] = useState(demo),
    [data, setData] = useState<Analysis | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [policy, setPolicy] = useState<Policy>("disputed"),
    [id, select] = useState("X"),
    [saved, setSaved] = useState<Saved | null>(null),
    [dirty, setDirty] = useState(false),
    [notes, note] = useState("");
  useEffect(() => {
    if (page !== location.hash.slice(1))
      history.replaceState(null, "", "#" + page);
    window.scrollTo(0, 0);
    load(demo, null);
    function route() {
      setPage(location.hash.slice(1));
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);
  function go(p: string) {
    toggle(false);
    location.hash = p;
  }

  async function load(
    r: string,
    p: string | null = "dashboard",
    tx?: string,
    stored?: Stored,
  ) {
    setBusy(true);
    setError("");
    try {
      const next = await analyze(r, tx);
      const changingSeed = !!tx && !stored && raw === r;
      if (!changingSeed) {
        note(stored?.notes ?? "");
        setSaved(stored ?? null);
      }
      setDirty(changingSeed);
      const mode = stored?.policy ?? "disputed";
      setRaw(r);
      setData(next);
      setPolicy(mode);
      select(next[mode].ranking[0] || next[mode].events[0].b);
      if (p) go(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setBusy(false);
    }
  }
  function open(id: string) {
    select(id);
    go("network");
  }
  const desk = useBoards(user?.id);
  const [mode, switchMode] = useState("population");
  const home = !Object.hasOwn(tools, page) && !pages[page] && page !== "upload";
  const full = data
    ? { ...replay(data, policy), frame: (n: number) => replay(data, policy, n) }
    : null;
  const {
    events = [],
    accounts = new Map<string, Account>(),
    ranked = [],
    total = 0,
    left = 0,
  } = full || {};
  const title = saved
    ? saved.name +
      " · Revision " +
      saved.revision +
      (dirty ? " · Unsaved changes" : "")
    : raw === demo
      ? "FZ-2 · Synthetic demo"
      : "Imported · Synthetic";
  const stats = {
    "Reported amount": money(total),
    "Estimated remaining": money(left),
    "Cash withdrawn": money(full?.cash ?? 0),
    "Linked transfers": events.length + " / " + data?.transfers.length,
    Accounts: accounts.size - Number(accounts.has("ATM")),
  };
  const summary =
    "The top " +
    Math.min(3, ranked.length) +
    " accounts hold an estimated " +
    money(ranked.slice(0, 3).reduce((s, a) => s + a.left, 0)) +
    " in disputed funds.";
  const disclaimer =
    (policy === "disputed" ? "Disputed funds first" : "Other funds first") +
    " · Reported transfer " +
    data?.seed +
    ". Balances and recoverability are unverified. Scores use the full synthetic graph.";
  function report() {
    if (!data) return;
    save(
      [
        title,
        ...Object.entries(stats).map(([k, v]) => k + " — " + v),
        ranked.length ? summary : "No traced funds remain in accounts.",
        "Disputed first · " + money(data.disputed.left) + " remaining",
        "Other first · " + money(data.other.left) + " remaining",
        disclaimer,
        "",
        "Account review · full synthetic graph",
        ...data.scores.map((a) =>
          [a.id, "Group " + a.cluster, a.band, a.score, ...a.reasons].join(
            " | ",
          ),
        ),
        "",
        "Accounts by estimated remaining funds",
        ...ranked.map((a) =>
          [a.id, a.role, money(a.left), ...a.reasons].join(" | "),
        ),
        "",
        "Traced transfers (IST)",
        ...events.map((e) =>
          [
            e.id,
            e.t,
            e.a + " → " + e.b,
            money(e.v),
            "of " + money(e.original),
          ].join(" | "),
        ),
        "",
        "Analyst notes",
        notes,
      ].join("\n"),
      "MuleTrace-report.txt",
    );
  }
  if (lastUser && lastUser !== user?.id) return null;
  return (
    <div className={home ? "landing" : "app"}>
      <header>
        <a className="brand" href="#home" onClick={() => toggle(false)}>
          <Fingerprint />
          MuleTrace<span>India</span>
        </a>
        <nav className={menu ? "show" : ""}>
          {Object.entries(pages).map(([p, name]) => (
            <a
              key={p}
              className={
                page === p || (p === "alerts" && Object.hasOwn(tools, page))
                  ? "active"
                  : ""
              }
              href={"#" + p}
              onClick={() => toggle(false)}
            >
              {name}
            </a>
          ))}
        </nav>
        <button className="new" onClick={() => go("upload")}>
          <Plus size={16} />
          New case
        </button>
        {user ? (
          <Profile email={user.email} />
        ) : (
          <button className="signin" onClick={exitDemo}>
            Exit demo
          </button>
        )}
        <button
          className="menu"
          aria-label="Menu"
          onClick={() => toggle(!menu)}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </header>
      {busy && (
        <div className="loading" role="status">
          Analyzing synthetic graph…
        </div>
      )}
      {error && (
        <div role="alert" className="failure">
          {error} <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      {home ? (
        <Home start={() => load(demo, "network")} />
      ) : (
        <main className="content">
          {page === "cases" && (
            <p>
              <a className="gold" href="#board">
                Open demo and team review cases →
              </a>
            </p>
          )}
          {Object.hasOwn(tools, page) ? (
            data ? (
              <Review
                desk={desk}
                user={user?.id}
                page={page}
                raw={raw}
                data={data}
                load={load}
                save={save}
                mode={mode}
                switchMode={switchMode}
              />
            ) : (
              <p>Loading investigation…</p>
            )
          ) : page === "rings" ? (
            <Rings
              preview={(tx, graph) => (
                <RingPreview
                  key={tx + (graph ? "population" : raw)}
                  raw={graph ? JSON.stringify(graph) : raw}
                  seed={tx}
                />
              )}
              data={data}
              open={(tx, graph, destination) =>
                load(
                  graph ? JSON.stringify(graph) : raw,
                  destination || "network",
                  tx,
                )
              }
            />
          ) : page === "cases" ? (
            user ? (
              <Cases
                download={save}
                restore={(s) => load(s.raw, "dashboard", s.seed, s)}
              />
            ) : (
              <section className="panel upload">
                <ShieldCheck size={32} />
                <h2>Your cases</h2>
                <p>
                  Sign in to reopen investigations and view your saved reports.
                </p>
                <SignIn label="Sign in to view cases" />
              </section>
            )
          ) : page === "upload" ? (
            <UploadCase load={load} />
          ) : !data || !full ? (
            <button onClick={() => load(demo, null)}>Retry analysis</button>
          ) : (
            <>
              <div className="heading">
                <h2>{page === "network" ? "Network explorer" : pages[page]}</h2>
                <span className="gold">
                  <ShieldCheck size={18} />
                  {title}
                </span>
              </div>
              <div className="options">
                <label>
                  Reported transfer
                  <select
                    value={data.seed}
                    onChange={(e) => load(raw, page, e.target.value)}
                  >
                    {data.transfers.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.id} · {e.a} → {e.b} · {money(e.amount)} · {e.t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Attribution
                  <select
                    value={policy}
                    onChange={(e) => {
                      const p = e.target.value;
                      if (p !== "disputed" && p !== "other") return;
                      setPolicy(p);
                      setDirty(true);
                      select(data[p].ranking[0] || data[p].events[0].b);
                    }}
                  >
                    <option value="disputed">Disputed funds first</option>
                    <option value="other">Other funds first</option>
                  </select>
                </label>
                {page !== "signals" && (
                  <button onClick={() => go("signals")}>
                    <Activity size={16} />
                    {data.scores.filter((a) => a.score >= 30).length} for review
                  </button>
                )}
                {user ? (
                  <SaveCase
                    draft={{ raw, seed: data.seed, notes, policy }}
                    current={saved}
                    onSave={(s) => {
                      setSaved(s);
                      setDirty(false);
                    }}
                  />
                ) : (
                  <SignIn label="Sign in to save" />
                )}
              </div>
              {page === "signals" ? (
                <Signals
                  key={data.seed}
                  data={data}
                  full={full}
                  open={open}
                  investigate={(tx) => load(raw, "network", tx)}
                />
              ) : ["network", "trail"].includes(page) ? (
                <>
                  <Explorer
                    key={JSON.stringify([page, data.seed, policy])}
                    full={full}
                    initial={id}
                    trail={page === "trail"}
                  />
                  {page === "trail" && <RecoveryTimes data={data} />}
                </>
              ) : (
                <>
                  <div className="stats">
                    {Object.entries(stats).map(([k, v]) => (
                      <div key={k}>
                        <small>{k}</small>
                        <h2>{v}</h2>
                      </div>
                    ))}
                  </div>
                  <div className="columns">
                    <section className="panel">
                      <span className="gold">
                        <Network size={19} />
                        Recovery priority
                      </span>
                      <h2>
                        {ranked.length
                          ? summary
                          : "No traced funds remain in accounts."}
                      </h2>
                      {(page === "dashboard" ? ranked.slice(0, 3) : ranked).map(
                        (a, i) => (
                          <button
                            className="rank"
                            key={a.id}
                            onClick={() => open(a.id)}
                          >
                            <small>{String(i + 1).padStart(2, "0")}</small>
                            <div>
                              {label(a.id)}
                              <small>
                                {a.role} ·{" "}
                                {page === "recovery"
                                  ? a.reasons.join(" · ") || "No review signals"
                                  : a.reasons.length + " signals"}
                              </small>
                            </div>
                            <span
                              style={{ width: (100 * a.left) / left + "%" }}
                            />
                            <b>{money(a.left)}</b>
                            <ArrowUpRight size={17} />
                          </button>
                        ),
                      )}
                      <p>{disclaimer}</p>
                      <p>Estimated remaining under each assumption</p>
                      <div className="pair">
                        <div>
                          Disputed first<b>{money(data.disputed.left)}</b>
                        </div>
                        <div>
                          Other first<b>{money(data.other.left)}</b>
                        </div>
                      </div>
                      <p>
                        Missing opening balances default to zero. These are
                        scenarios, not guaranteed limits.
                      </p>
                      <button
                        className="primary"
                        onClick={() =>
                          go(page === "dashboard" ? "recovery" : "network")
                        }
                      >
                        {page === "dashboard"
                          ? "Review all accounts"
                          : "Explore network"}{" "}
                        <ArrowRight size={17} />
                      </button>
                    </section>
                    <aside>
                      {page === "report" && (
                        <>
                          <h3>Analyst notes</h3>
                          <textarea
                            placeholder="Add observations…"
                            value={notes}
                            maxLength={20000}
                            onChange={(e) => {
                              note(e.target.value);
                              setDirty(true);
                            }}
                          />
                          <button className="primary" onClick={report}>
                            <Download size={16} />
                            Export report
                          </button>
                        </>
                      )}
                      <h3>Money trail · IST</h3>
                      <Ledger events={events} open={open} />
                      <button onClick={() => go("trail")}>
                        <Play size={15} />
                        Replay trail
                      </button>
                    </aside>
                  </div>
                  {page === "recovery" && <RecoveryTimes data={data} />}
                </>
              )}
            </>
          )}
        </main>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
