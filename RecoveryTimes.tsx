import { useState } from "react";
import { money, type Analysis } from "./case";
import { snapshot } from "./review";
const times = [0, 5, 15, 30, 60, 120, 240, 480, 1440, 4320];
function label(m: number) {
  return !m ? "At payment" : m < 60 ? m + " min" : m / 60 + " h";
}
export function RecoveryTimes({ data }: { data: Analysis }) {
  const [time, choose] = useState(4320),
    [table, toggle] = useState(false);
  const current = snapshot(data, time, "proportional");
  const sets = [
    current,
    snapshot(data, time, "disputed"),
    snapshot(data, time, "other"),
  ];
  const total = data.disputed.total * 100;
  return (
    <section className="panel desk timing">
      <div className="heading">
        <h2>Recovery over time</h2>
        <label>
          Time from reported transfer{" "}
          <select value={time} onChange={(e) => choose(+e.target.value)}>
            {times.map((m) => (
              <option key={m} value={m}>
                {label(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        Proportional tracing allocates each debit by the share of disputed funds
        in the balance. Ranges include both existing spending orders. Later
        estimates carry the last observed balance forward.
      </p>
      <div className="columns">
        <div>
          <h3>Top three vs first recipient</h3>
          <button onClick={() => toggle(!table)}>
            {table ? "Show chart" : "Show table"}
          </button>
          {times.map((m) => {
            const x = snapshot(data, m, "proportional");
            return (
              <button
                key={m}
                className={"period " + (time === m ? "selected" : "")}
                onClick={() => choose(m)}
              >
                <span>{label(m)}</span>
                {table ? (
                  <span>
                    {money(x.top / 100)} vs {money(x.first / 100)}
                  </span>
                ) : (
                  <span className="bars">
                    <i style={{ width: (x.top / total) * 100 + "%" }} />
                    <i style={{ width: (x.first / total) * 100 + "%" }} />
                  </span>
                )}
              </button>
            );
          })}
          <p>Top three in mint · First recipient in gold</p>
        </div>
        <div>
          <h3>
            {label(time)} · {money(current.top / 100)} in top three
          </h3>
          <p>
            First recipient {money(current.first / 100)} · Cash{" "}
            {money(current.cash / 100)}
          </p>
          <div className="queue">
            {current.ranking.map(([id, n]) => {
              const values = sets.map((s) => (s.balances.get(id) || 0) / 100);
              return (
                <p key={id}>
                  <b>
                    {id} · {money(n / 100)}
                  </b>
                  <br />
                  {money(Math.min(...values))} – {money(Math.max(...values))} ·
                  Step{" "}
                  {data.proportional.events.findIndex((e) => e.b === id) + 1} ·
                  Score {data.scores.find((a) => a.id === id)?.score}
                </p>
              );
            })}
          </div>
          <a className="gold" href="#board">
            Create review case →
          </a>
        </div>
      </div>
    </section>
  );
}
