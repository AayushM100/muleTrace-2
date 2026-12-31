import { useState } from "react";
import { Activity, ArrowRight } from "lucide-react";
import { money, type Frame, type Analysis } from "./case";

export function Signals({
  data,
  full,
  open,
  investigate,
}: {
  data: Analysis;
  full: Frame;
  open: (id: string) => void;
  investigate: (id: string) => void;
}) {
  const [query, search] = useState("");
  const filtered = data.scores.filter((a) =>
    a.id.toLowerCase().includes(query.toLowerCase()),
  );
  const [id, select] = useState(data.scores[0]?.id);
  const focus = filtered.find((a) => a.id === id) || filtered[0];
  const metrics = data.evaluation;
  const percent = (n: number | null) =>
    n == null ? "—" : (n * 100).toFixed(1) + "%";
  return (
    <>
      <div className="stats">
        {Object.entries({
          Accounts: data.scores.length,
          "Review ≥ 30": data.scores.filter((a) => a.score >= 30).length,
          "Connected groups": new Set(data.scores.map((a) => a.cluster)).size,
          Devices: Object.keys(data.devices).length,
          Beneficiaries: Object.keys(data.beneficiaries).length,
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <div className="columns">
        <section className="panel">
          <span className="gold">
            <Activity size={18} />
            Account review · full dataset
          </span>
          <p>
            Scores prioritize investigation. They do not establish guilt or
            predict a probability.
          </p>
          <input
            className="search"
            placeholder="Find account"
            aria-label="Find account"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="queue">
            {filtered.map((a) => (
              <button
                className={"rank " + (a === focus ? "focus" : "")}
                key={a.id}
                onClick={() => select(a.id)}
              >
                <small>{a.score}</small>
                <div>
                  {a.id}
                  <small>Group {a.cluster}</small>
                </div>
                <span style={{ width: a.score + "%" }} />
                <b>{a.band}</b>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
          {!focus && <p>No matching accounts.</p>}
        </section>
        <aside>
          {focus && (
            <>
              <span className="gold">
                {focus.band} · {focus.score}/100
              </span>
              <h2>Account {focus.id}</h2>
              {focus.reasons.map((r) => (
                <p key={r}>{r}</p>
              ))}
              {!focus.reasons.length && <p>No matching rules.</p>}
              {Object.entries(data.devices)
                .filter(([, owners]) => owners.includes(focus.id))
                .map(([d, owners]) => (
                  <p key={d}>
                    Device {d} · {owners.join(", ")}
                  </p>
                ))}
              {Object.entries(data.beneficiaries)
                .filter(([, owner]) => owner === focus.id)
                .map(([key]) => (
                  <p key={key}>Beneficiary {key}</p>
                ))}
              {full.accounts.has(focus.id) && (
                <button onClick={() => open(focus.id)}>Open in network</button>
              )}
              <h3>Trace a transfer</h3>
              <div className="ledger queue">
                {data.transfers
                  .filter((e) => [e.a, e.b].includes(focus.id))
                  .map((e) => (
                    <button key={e.id} onClick={() => investigate(e.id)}>
                      <small>
                        {e.id} · {e.t}
                      </small>
                      {e.a} → {e.b}
                      <b>{money(e.amount)}</b>
                    </button>
                  ))}
              </div>
            </>
          )}
        </aside>
      </div>
      {metrics && (
        <section className="panel evaluation">
          <span className="gold">
            Synthetic account labels · review threshold 30
          </span>
          <p>
            Precision {percent(metrics.precision)} · Recall{" "}
            {percent(metrics.recall)} · {metrics.tp} detected · {metrics.fn}{" "}
            missed · {metrics.fp} false alerts · {metrics.tn} correctly cleared
          </p>
          <small>
            These results cover only the labeled accounts in this synthetic
            graph.
          </small>
        </section>
      )}
    </>
  );
}
