import { analysisFetch } from "./analysis";
import { useEffect, useState } from "react";
import { ArrowRight, Orbit, Download } from "lucide-react";
import { money, type Analysis, type Ring } from "./case";

interface Scan {
  accounts: number;
  transfers: number;
  rings: (Ring & { graph: object })[];
}

export function Rings({
  data,
  open,
  preview,
}: {
  data: Analysis | null;
  preview: (tx: string, graph?: object) => React.ReactNode;
  open: (tx: string, graph?: object, destination?: string) => void;
}) {
  const [scan, setScan] = useState<Scan>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [local, setLocal] = useState(false);
  const [index, select] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    analysisFetch("/rings", { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then(setScan)
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [attempt]);
  const [sort, order] = useState(false);
  const source = local ? data?.rings : scan?.rings;
  const rings = sort
    ? source?.slice().sort((a, b) => b.priority - a.priority)
    : source;
  const focus = rings?.[index];
  const graph = focus && "graph" in focus ? (focus.graph as object) : undefined;
  return (
    <>
      <div className="heading">
        <h2>Ring discovery</h2>
        <span className="gold">
          <Orbit size={18} />
          Synthetic · FZ-2
        </span>
      </div>
      <details className="guide">
        <summary>Quick guide · investigate a ring</summary>
        <p>
          Choose a candidate, follow its money trail, then open Review cases to
          save the evidence. Priority starts at 40 with up to 25 for size (two
          per member), 15 for shared devices, 10 for cash and 10 for windows up
          to 20 minutes.
        </p>
      </details>
      <div className="options">
        <button
          onClick={() => {
            select(0);
            order(!sort);
          }}
        >
          {sort ? "Sort by group size" : "Sort by priority"}
        </button>
        <label>
          Scan source
          <select
            value={local ? "case" : "population"}
            onChange={(e) => {
              select(0);
              setLocal(e.target.value === "case");
            }}
          >
            <option value="population">
              30,000 transfers · Synthetic population
            </option>
            <option value="case" disabled={!data}>
              Current case · {data?.transfers.length} transfers
            </option>
          </select>
        </label>
        {!local && (
          <a className="gold" href="/fz2-30000.json.gz" download>
            <Download size={16} />
            Download population (.json.gz)
          </a>
        )}
      </div>
      {!rings ? (
        failed ? (
          <button
            onClick={() => {
              fail(false);
              retry(attempt + 1);
            }}
          >
            Scan unavailable · Retry
          </button>
        ) : (
          <p role="status">Scanning for coordinated transfers…</p>
        )
      ) : (
        <>
          <div className="stats">
            {Object.entries({
              Transfers: local ? data?.transfers.length : scan?.transfers,
              Accounts: local ? data?.scores.length : scan?.accounts,
              "Candidate rings": rings.length,
              "Distinct members": new Set(rings.flatMap((r) => r.members)).size,
              "Shared devices": new Set(rings.flatMap((r) => r.shared)).size,
            }).map(([label, n]) => (
              <div key={label}>
                <small>{label}</small>
                <h2>{n?.toLocaleString("en-IN")}</h2>
              </div>
            ))}
          </div>
          <div className="columns">
            <section className="panel">
              <span className="gold">
                <Orbit size={18} />
                Candidates by {sort ? "priority" : "group size"}
              </span>
              <p>
                Discovery runs before a reported transfer is chosen. Review
                these patterns for possible coordination.
              </p>
              {!focus && <h3>No qualifying patterns found</h3>}
              <div className="queue">
                {rings.map((r, i) => (
                  <button
                    key={i}
                    className={"ringRow " + (index === i ? "focus" : "")}
                    aria-pressed={index === i}
                    onClick={() => select(i)}
                  >
                    <span className="gold">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>
                      {r.kind} · {r.priority}/100
                      <small>
                        {r.start} IST · {r.members.length} accounts
                      </small>
                    </span>
                    <span>
                      {money(r.amount)}
                      <small>First transfer</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
            {focus && (
              <section className="panel ringDetail">
                <span className="gold">
                  Candidate {index + 1} · {focus.transactions.length} transfers
                </span>
                <h2>{focus.kind}</h2>
                <p>
                  Priority {focus.priority}/100 · {focus.minutes} min ·{" "}
                  {money(focus.cash)} cash out
                </p>
                <p>
                  {focus.kind === "Split and reconverge"
                    ? "At least three accounts moved similar amounts from one sender to the same collector."
                    : "Funds returned to the sender through two intermediary accounts."}{" "}
                  Each relay forwarded 75–125% of its latest credit within 10
                  minutes.
                </p>
                <small>Members</small>
                <p>{focus.members.join(" · ")}</p>
                <small>Shared devices</small>
                <p>{focus.shared.join(" · ") || "None observed"}</p>
                <small>Evidence window · IST</small>
                <p>
                  {focus.start} → {focus.end}
                </p>
                <button
                  className="primary"
                  onClick={() => open(focus.seed, graph)}
                >
                  Trace {focus.seed} <ArrowRight size={16} />
                </button>
                <button onClick={() => open(focus.seed, graph, "trail")}>
                  Follow money
                </button>
                <button onClick={() => open(focus.seed, graph, "board")}>
                  Create review case
                </button>
                <p>
                  {local
                    ? "Uses the full current case."
                    : "Opens only this evidence window as a new case. Save any current work first."}
                </p>
              </section>
            )}
          </div>
          {focus && preview(focus.seed, graph)}
        </>
      )}
    </>
  );
}
