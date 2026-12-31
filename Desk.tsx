import benchmark from "./benchmark.json";
import { useEffect, useMemo, useState } from "react";
import { SignIn } from "./Auth";
import { analyze, analysisFetch } from "./analysis";
import { money, type Analysis } from "./case";
import {
  defaults,
  evaluate,
  factors,
  review,
  source,
  type Source,
  type Alert,
} from "./review";
import type { Boards } from "./boards";
import "./review.css";

export const tools: Record<string, string> = {
  alerts: "Alerts",
  rules: "Rules",
  accuracy: "Accuracy",
  data: "Data",
  board: "Review cases",
  team: "Team",
};
const pct = (n: number) =>
  Number.isFinite(n) ? (n * 100).toFixed(1) + "%" : "—";
interface Props {
  page: string;
  desk: Boards;
  user?: string;
  data: Analysis;
  raw: string;
  load: (raw: string, page: string, seed?: string) => void;
  save: (body: string, name: string) => void;
  mode: string;
  switchMode: (m: string) => void;
}
function Team({ desk, user }: Pick<Props, "desk" | "user">) {
  const { board: b, role, actor, send } = desk;
  const [name, set] = useState(""),
    [id, setId] = useState(""),
    [alias, rename] = useState(""),
    [access, grant] = useState("Viewer");
  return (
    <div className="columns">
      <section className="panel">
        <h2>{b.name}</h2>
        {user ? (
          <>
            <p>Your investigator ID · {user}</p>
            <p>
              Give this ID to a team supervisor to join. Only material added to
              this board is shared. Personal archives stay private.
            </p>
            {desk.available && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send("create", "Owner", "", name);
                }}
              >
                <input
                  className="search"
                  required
                  maxLength={80}
                  placeholder="Team name"
                  value={name}
                  onChange={(e) => set(e.target.value)}
                />
                <button>Create team</button>
              </form>
            )}
          </>
        ) : (
          <>
            <p>
              Try the roles on a demo board in this tab. Sign in to create a
              shared team.
            </p>
            <SignIn label="Sign in for shared teams" />
          </>
        )}
        {Object.entries(b.members).map(([key, m]) => (
          <div className="record" key={key}>
            <b>
              {m.name} · {m.role}
            </b>
            <small>{key}</small>
            {role === "Supervisor" && actor !== key && (
              <>
                <button
                  onClick={() =>
                    send(
                      "member",
                      key,
                      m.role === "Viewer" ? "Analyst" : "Viewer",
                      m.name,
                    )
                  }
                >
                  Make {m.role === "Viewer" ? "analyst" : "viewer"}
                </button>
                <button onClick={() => send("remove", key)}>
                  Remove access
                </button>
              </>
            )}
          </div>
        ))}
        {role === "Supervisor" && b.id !== "demo" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send("member", id.trim(), access, alias);
            }}
          >
            <input
              className="search"
              placeholder="Member investigator ID"
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
            <input
              className="search"
              required
              placeholder="Display name"
              maxLength={80}
              value={alias}
              onChange={(e) => rename(e.target.value)}
            />
            <select
              aria-label="Member access"
              value={access}
              onChange={(e) => grant(e.target.value)}
            >
              <option>Viewer</option>
              <option>Analyst</option>
            </select>
            <button>Add member</button>
          </form>
        )}
      </section>
      <section className="panel">
        <h3>Board permissions</h3>
        <p>
          Viewers inspect shared evidence. Analysts can also share a dataset,
          mark alerts, create cases, add notes and export reports. The
          supervisor manages access, rules and case decisions.
        </p>
        {role === "Supervisor" && (
          <>
            <h3>Activity · last 200 actions</h3>
            <div className="queue">
              {b.log.map((a, i) => (
                <p key={i}>
                  {b.members[a.actor]?.name || a.actor} · {a.action} ·{" "}
                  {a.target} {a.detail}
                  <br />
                  <small>{new Date(a.time).toLocaleString()}</small>
                </p>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
function BoardCases({
  desk,
  save,
  data,
}: Pick<Props, "desk" | "save" | "data">) {
  const { board, send, role } = desk;
  const [filter, search] = useState(""),
    [status, change] = useState("All");
  const evidence = [
    "Synthetic investigation · " + data.seed,
    "Reported " + money(data.disputed.total),
    "Remaining " + money(data.disputed.left),
    "Cash " + money(data.disputed.cash),
    ...data.disputed.events.map((e) =>
      [e.t, e.id, e.a + " → " + e.b, money(e.v)].join(" · "),
    ),
  ].join("\n");
  return (
    <section className="panel">
      <h2>Review cases</h2>
      <p>
        Adding evidence shares it with {board.name}. Your private cases and
        notes remain in{" "}
        <a className="gold" href="#cases">
          Cases →
        </a>
      </p>
      <details>
        <summary>Preview current trail · {data.seed}</summary>
        <pre>{evidence}</pre>
      </details>
      {role !== "Viewer" && (
        <button
          className="primary"
          onClick={() =>
            send(
              "case",
              "",
              evidence.slice(0, 29950) +
                (evidence.length > 29950 ? "\nPartial trail" : ""),
              "Trail " + data.seed,
            )
          }
        >
          Create case from trail
        </button>
      )}
      <input
        className="search"
        placeholder="Search review cases"
        value={filter}
        onChange={(e) => search(e.target.value)}
      />
      <select
        aria-label="Case status filter"
        value={status}
        onChange={(e) => change(e.target.value)}
      >
        {["All", "Open", "Escalated", "Closed"].map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      {!board.cases.length && (
        <p>No review cases yet. Add a trail or create one from Alerts.</p>
      )}
      {board.cases
        .filter(
          (c) =>
            (status === "All" || status === c.status) &&
            c.name.toLowerCase().includes(filter.toLowerCase()),
        )
        .map((c) => {
          const report = [
            c.name,
            c.status,
            c.evidence,
            ...c.notes.map(
              (n) =>
                (board.members[n.author]?.name || n.author) + " · " + n.text,
            ),
          ].join("\n");
          return (
            <article key={c.id} className="record">
              <h3>
                {c.name} · {c.status}
              </h3>
              <details>
                <summary>Evidence and notes ({c.notes.length})</summary>
                <pre>{report}</pre>
              </details>
              {role !== "Viewer" && (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      if (
                        await send(
                          "note",
                          c.id,
                          String(new FormData(form).get("note")),
                        )
                      )
                        form.reset();
                    }}
                  >
                    <input
                      required
                      name="note"
                      className="search"
                      maxLength={4000}
                      placeholder="Investigation note"
                    />
                    <button>Add note</button>
                  </form>
                  <button onClick={() => save(report, "review.txt")}>
                    Download report
                  </button>
                </>
              )}
              {role === "Supervisor" &&
                ["Open", "Escalated", "Closed"]
                  .filter((x) => x !== c.status)
                  .map((x) => (
                    <button key={x} onClick={() => send("status", c.id, x)}>
                      {x === "Open"
                        ? "Reopen"
                        : x === "Escalated"
                          ? "Escalate"
                          : "Close case"}
                    </button>
                  ))}
            </article>
          );
        })}
    </section>
  );
}
function Rules({
  desk,
  all,
  prefix,
}: {
  desk: Boards;
  all: Alert[];
  prefix: string;
}) {
  const [values, edit] = useState(desk.board.rules || defaults);
  const suggestions = factors.flatMap((factor, i) => {
    const votes = all
      .filter((a) => a.signals.includes(i))
      .map((a) => desk.board.marks[prefix + a.id])
      .filter((x) => x && x !== "Unreviewed");
    const yes = votes.filter((v) => v === "Needs action").length;
    if (votes.length < 3 || yes * 2 === votes.length) return [];
    return [
      {
        factor,
        i,
        n: votes.length,
        weight: Math.max(
          0,
          Math.min(100, values[i] + (yes * 2 > votes.length ? 5 : -5)),
        ),
      },
    ];
  });
  return (
    <div className="columns">
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          desk.send("rules", "", JSON.stringify(values));
        }}
      >
        <h2>Scoring rules</h2>
        <p>
          Applies to this board’s alerts and accuracy checks. Archived reports
          keep their original scoring.
        </p>
        {values.map((v, i) => (
          <label key={i} className="rule">
            {factors[i]}
            {i >= 4 ? " · points" : ""}
            <input
              type="number"
              required
              min={i < 4 ? 1 : 0}
              max={i === 1 ? 1440 : 100}
              value={v}
              disabled={desk.role !== "Supervisor"}
              onChange={(e) =>
                edit(values.map((n, j) => (j === i ? +e.target.value : n)))
              }
            />
          </label>
        ))}
        {desk.role === "Supervisor" && (
          <>
            <button className="primary">Apply and rescore</button>
            <button type="button" onClick={() => edit(defaults)}>
              Reset defaults
            </button>
          </>
        )}
      </form>
      <section className="panel">
        <h3>Feedback suggestions</h3>
        <p>
          After three reviews share a signal, the majority suggests a five-point
          adjustment. Only a supervisor can apply changes.
        </p>
        {suggestions.map((s) => (
          <p key={s.i}>
            {s.factor} · {s.n} reviews · suggested {s.weight} points
          </p>
        ))}
        <h3>How scores work</h3>
        <p>
          Fast forwarding uses FIFO matching. A history spike requires three
          active days followed by at least three times the prior peak. A link
          requires two independently flagged peers, or one within a candidate
          ring. The total caps at 100.
        </p>
      </section>
    </div>
  );
}
function Accuracy({
  all,
  s,
  limit,
}: {
  all: Alert[];
  s: Source;
  limit: number;
}) {
  if (!Object.keys(s.labels).length)
    return (
      <p>
        No labels supplied. Add account labels 0 and 1 for an accuracy check.
      </p>
    );
  return (
    <>
      <div className="columns">
        {[false, true].map((simple) => {
          const m = evaluate(all, s.labels, limit, simple);
          return (
            <section className="panel" key={String(simple)}>
              <h3>
                {simple
                  ? "Baseline · 8 senders or receivers"
                  : "Review rules · ≥ " + limit}
              </h3>
              <h2>{pct(m.precision)} precision</h2>
              <p>
                Recall {pct(m.recall)} · False-alert rate {pct(m.falseRate)}
              </p>
              <p>
                {m.tp} detected · {m.fn} missed · {m.fp} false alerts · {m.tn}{" "}
                correctly excluded
              </p>
            </section>
          );
        })}
      </div>
      <section className="panel">
        <h3>Additional synthetic runs · default rules</h3>
        <p>
          {benchmark.datasets} new seeds ·{" "}
          {benchmark.payments.toLocaleString("en-IN")} transfers · same
          generator as the demo.
        </p>
        {[benchmark.review, benchmark.baseline].map((m, i) => (
          <p key={i}>
            {i ? "Simple baseline" : "Review rules"} ·{" "}
            {pct(m.tp / (m.tp + m.fp))} precision · {pct(m.tp / (m.tp + m.fn))}{" "}
            recall · {m.fp} false alerts · {m.fn} missed
          </p>
        ))}
        <p>
          {benchmark.rings.found} of {benchmark.rings.injected} injected groups
          matched exactly. Across their extracted trails the top three held{" "}
          {pct(benchmark.rings.top / benchmark.rings.remaining)} of remaining
          funds, compared with{" "}
          {pct(benchmark.rings.first / benchmark.rings.remaining)} at the first
          recipient under proportional tracing.
        </p>
        <h3>Coverage by discovered pattern</h3>
        {[...new Set(s.rings.map((r) => r.kind))].map((kind) => {
          const members = new Set(
            s.rings.filter((r) => r.kind === kind).flatMap((r) => r.members),
          );
          return (
            <p key={kind}>
              {kind} ·{" "}
              {all.filter((a) => members.has(a.id) && a.score >= limit).length}{" "}
              of {members.size} members alerted
            </p>
          );
        })}
        <p>
          Labels are used only for evaluation. These synthetic results describe
          the loaded file. Coverage counts members of discovered groups and does
          not measure unseen rings.
        </p>
      </section>
    </>
  );
}

function Alerts({
  desk,
  s,
  all,
  prefix,
  load,
  raw,
}: Pick<Props, "desk" | "load" | "raw"> & {
  all: Alert[];
  s: Source;
  prefix: string;
}) {
  const [q, query] = useState(""),
    [filter, change] = useState("All alerts"),
    [id, select] = useState(""),
    [count, more] = useState(50);
  const rules = desk.board.rules || defaults;
  const mark = (a: Alert) => desk.board.marks[prefix + a.id] || "Unreviewed";
  const band = (a: Alert) =>
    a.score >= 80
      ? "High"
      : a.score >= 60
        ? "Elevated"
        : a.score >= rules[3]
          ? "Review"
          : "Below threshold";
  const filtered = all.filter(
    (a) =>
      a.id.toLowerCase().includes(q.toLowerCase()) &&
      (filter === "All accounts" ||
        filter === mark(a) ||
        (mark(a) !== "Looks ordinary" &&
          (filter === "All alerts"
            ? a.score >= rules[3]
            : a.score >= rules[3] && filter === band(a)))),
  );
  const a = filtered.find((x) => x.id === id) || filtered[0];
  const ring = a && s.rings[a.ring];
  const report = a
    ? [
        "Synthetic account " + a.id,
        "Score " + a.score,
        "Incoming " +
          money(a.incoming / 100) +
          " · Outgoing " +
          money(a.out / 100),
        ...a.signals.map((i) => factors[i] + " +" + rules[i]),
        "Rules " + rules.join(", "),
        "Latest 100 payments or fewer",
        ...a.rows.slice(-100).map((row) => row.join(" · ")),
      ].join("\n")
    : "";
  return (
    <div className="columns">
      <section className="panel">
        <h3>Accounts · {filtered.length}</h3>
        <input
          className="search"
          placeholder="Search account"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <select
          aria-label="Alert filter"
          value={filter}
          onChange={(e) => change(e.target.value)}
        >
          {[
            "All alerts",
            "High",
            "Elevated",
            "Review",
            "Needs action",
            "Looks ordinary",
            "All accounts",
          ].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <div className="queue">
          {filtered.slice(0, count).map((x) => (
            <button
              className={"ringRow " + (x === a ? "focus" : "")}
              key={x.id}
              onClick={() => select(x.id)}
            >
              <b className="gold">{x.score}</b>
              <span>
                {x.id} · {band(x)}
                <small>
                  {factors[x.signals[0]] || "No warning signs"}{" "}
                  {x.ring >= 0 ? " · Ring " + (x.ring + 1) : ""}
                </small>
              </span>
              <small>{mark(x)}</small>
            </button>
          ))}
        </div>
        {count < filtered.length && (
          <button onClick={() => more(count + 50)}>Show more</button>
        )}
      </section>
      {a && (
        <section className="panel">
          <span className="gold">
            {band(a)} · {a.score}/100
          </span>
          <h2>{a.id}</h2>
          <p>
            {money(a.incoming / 100)} received · {money(a.out / 100)} sent ·{" "}
            {a.rows.length} payments
          </p>
          {a.signals.map((i) => (
            <p key={i}>
              +{rules[i]} · {factors[i]}
            </p>
          ))}
          <p>
            Forwarded quickly {pct(a.fast / a.incoming)} · {a.senders.size}{" "}
            senders · {a.receivers.size} receivers
          </p>
          {a.devices.length > 0 && (
            <p>Shared devices · {a.devices.join(", ")}</p>
          )}
          <p>Ordinary activity · {a.ordinary || "Insufficient evidence"}</p>
          {desk.role !== "Viewer" && (
            <>
              {["Needs action", "Looks ordinary", "Unreviewed"].map((v) => (
                <button
                  key={v}
                  aria-pressed={mark(a) === v}
                  onClick={() => desk.send("mark", prefix + a.id, v)}
                >
                  {v}
                </button>
              ))}
              <button
                className="primary"
                onClick={async () => {
                  if (await desk.send("case", "", report, "Alert " + a.id))
                    location.hash = "board";
                }}
              >
                Create case · {desk.board.name}
              </button>
            </>
          )}
          {ring && (
            <button
              onClick={() =>
                load(
                  ring.graph ? JSON.stringify(ring.graph) : raw,
                  "trail",
                  ring.seed,
                )
              }
            >
              Follow ring {a.ring + 1}
            </button>
          )}
          <details>
            <summary>Payments around the alert</summary>
            <div className="queue">
              {a.rows.map(([tx, from, to, v, t]) => (
                <p
                  className={ring?.transactions.includes(tx) ? "gold" : ""}
                  key={tx}
                >
                  {t} · {from} → {to} · {money(v)}
                </p>
              ))}
            </div>
          </details>
        </section>
      )}
    </div>
  );
}
function Data({
  s,
  desk,
  load,
  raw,
  mode,
  switchMode,
}: Pick<Props, "desk" | "load" | "raw" | "mode" | "switchMode"> & {
  s: Source;
}) {
  const [error, fail] = useState("");
  async function upload(files: FileList) {
    try {
      fail("");
      const list = Array.from(files);
      if (list.reduce((v, f) => v + f.size, 0) > 1000000)
        throw Error("Limit files to 1 MB.");
      const res = await analysisFetch("/review/combine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(await Promise.all(list.map((f) => f.text()))),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.detail);
      switchMode("current");
      load(result.raw, "data", result.reports[0]);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const owners = new Set(Object.values(s.devices).flat());
  const accounts = new Set([
    ...s.rows.flatMap((r) => [r[1], r[2]]),
    ...(s.ids || []),
  ]);
  accounts.delete("ATM");
  return (
    <div className="columns">
      <section className="panel">
        <h2>Data quality</h2>
        <p>
          {s.rows.length.toLocaleString("en-IN")} accepted payments ·{" "}
          {accounts.size} accounts
        </p>
        <p>
          {[...accounts].filter((a) => !owners.has(a)).length} without devices ·{" "}
          {Object.keys(s.labels).length} labels
        </p>
        <p>
          {s.rows[0][4]} → {s.rows.at(-1)?.[4]} IST
        </p>
        <p>
          Invalid batches are rejected in full. No rows are silently dropped.
        </p>
        <a className="gold" href="/fz2-30000.json.gz" download>
          Download synthetic population ↓
        </a>
        {mode === "current" && (
          <a className="gold" href="#trail">
            Open current money trail →
          </a>
        )}
        {mode === "current" &&
          desk.board.id !== "demo" &&
          desk.role !== "Viewer" && (
            <details>
              <summary>Share current dataset</summary>
              <p>
                Replaces the shared dataset and clears its marks. All members
                can read the complete file.
              </p>
              <button onClick={() => desk.send("dataset", "", raw)}>
                Share with {desk.board.name}
              </button>
            </details>
          )}
        {mode === "team" && (
          <button onClick={() => load(raw, "dashboard")}>
            Open shared dataset
          </button>
        )}
      </section>
      {desk.role !== "Viewer" && (
        <section
          className="panel"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(e.dataTransfer.files);
          }}
        >
          <h3>Drop synthetic CSV or JSON files here</h3>
          <p>
            Include sender, receiver, amount and timestamp. Add optional
            accounts, devices, beneficiaries and reported transaction IDs in
            separate files. Up to eight files, 1 MB and 1,000 payments combined.
          </p>
          <input
            aria-label="Import review files"
            type="file"
            multiple
            accept=".csv,.json"
            onChange={(e) => {
              if (e.target.files) upload(e.target.files);
              e.target.value = "";
            }}
          />
          <p role="alert">{error}</p>
          <a href="#upload" className="gold">
            Get sample files →
          </a>
        </section>
      )}
    </div>
  );
}
let population: Promise<Source> | undefined;
export function Review(props: Props) {
  const { desk, page, user, mode, switchMode, data, raw } = props;
  const { board: b, role, send } = desk;
  const [remote, set] = useState<Source>(),
    [error, fail] = useState("");
  const shared = b.raw;
  const boardOnly = page === "team" || page === "board";
  const selected = mode === "team" && !shared ? "current" : mode;
  const input = selected === "team" ? shared! : raw;
  const local = useMemo(() => source(data, raw), [data, raw]);
  useEffect(() => {
    let active = true;
    fail("");
    set(undefined);
    if (boardOnly || selected === "current") return;
    const promise =
      selected === "population"
        ? (population ??= analysisFetch("/review/population").then((r) => {
            if (!r.ok) throw Error();
            return r.json();
          }))
        : analyze(input).then((d) => source(d, input));
    promise
      .then((s) => {
        if (active) set(s);
      })
      .catch(() => {
        population = undefined;
        if (active)
          fail("Unable to load this dataset. Switch sources and retry.");
      });
    return () => {
      active = false;
    };
  }, [selected, input, boardOnly, b.id]);
  const s = selected === "current" ? local : remote;
  const rules = b.rules || defaults;
  const all = useMemo(() => (s ? review(s, rules) : []), [s, rules]);
  const prefix =
    selected === "population"
      ? "population:"
      : selected === "team"
        ? "team:"
        : "file:" +
          Array.from(raw).reduce(
            (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619),
            2166136261,
          ) +
          ":";
  return (
    <div className="desk">
      <div className="heading">
        <h2>Investigation desk</h2>
        <span className="gold">
          {b.name} · {role} · {b.revision} updates
        </span>
      </div>
      <div className="options">
        {Object.entries(tools).map(([key, label]) => (
          <a
            className={page === key ? "active" : ""}
            href={"#" + key}
            key={key}
          >
            {label}
          </a>
        ))}
      </div>
      <fieldset disabled={desk.busy}>
        <div className="options">
          <label>
            Workspace
            <select
              aria-label="Workspace"
              value={b.id}
              onChange={(e) => {
                switchMode("population");
                desk.choose(e.target.value);
              }}
            >
              <option value="demo">Demo team</option>
              {desk.list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {b.id === "demo" ? (
            <label>
              Demo role
              <select
                value={role}
                onChange={(e) => send("role", "", e.target.value)}
              >
                {["Supervisor", "Analyst", "Viewer"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ) : (
            <button onClick={() => desk.choose(b.id)}>Refresh team</button>
          )}
          {!boardOnly && (
            <label>
              Review dataset
              <select
                value={selected}
                onChange={(e) => switchMode(e.target.value)}
              >
                <option value="population">Population · 30,000</option>
                <option value="current">Current investigation</option>
                {shared && <option value="team">Shared dataset</option>}
              </select>
            </label>
          )}
        </div>
        {(desk.error || error) && <p role="alert">{desk.error || error}</p>}
        {page === "team" ? (
          <Team desk={desk} user={user} />
        ) : page === "board" ? (
          <BoardCases {...props} />
        ) : !s ? (
          <p role="status">Checking transfers…</p>
        ) : (
          <>
            <div className="stats">
              {Object.entries({
                Payments: s.rows.length,
                Accounts: all.length,
                Alerts: all.filter((a) => a.score >= rules[3]).length,
                Rings: s.rings.length,
                Threshold: rules[3],
              }).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <h2>{v.toLocaleString("en-IN")}</h2>
                </div>
              ))}
            </div>
            {page === "rules" ? (
              <Rules
                key={b.id + b.revision}
                desk={desk}
                all={all}
                prefix={prefix}
              />
            ) : page === "accuracy" ? (
              <Accuracy s={s} all={all} limit={rules[3]} />
            ) : page === "data" ? (
              <Data {...props} mode={selected} s={s} />
            ) : (
              <Alerts
                key={prefix + b.id}
                {...props}
                raw={input}
                s={s}
                all={all}
                prefix={prefix}
              />
            )}
          </>
        )}
      </fieldset>
      <p>
        Synthetic evidence · Scores are for human review.{" "}
        {b.id === "demo"
          ? "Demo changes stay in this tab."
          : "Marks, cases and notes are shared with this team."}
      </p>
    </div>
  );
}
