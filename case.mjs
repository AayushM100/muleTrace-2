import Papa from "papaparse";
export const money = (n) => "₹" + n.toLocaleString("en-IN");
export function parse(csv) {
  const { data, errors } = Papa.parse(csv.trim(), {
    skipEmptyLines: "greedy",
    delimiter: ",",
  });
  if (
    errors.length ||
    data
      .shift()
      ?.map((x) => x.trim().toLowerCase().replaceAll("_", " "))
      .join() !== "transaction id,sender,receiver,amount,timestamp"
  )
    throw Error("Use the five columns in the sample CSV, in order.");
  if (!data.length || data.length > 1000)
    throw Error("Choose a file with 1–1,000 transactions.");
  const ids = new Set();
  return data
    .map((row, i) => {
      const [id, a, b, v, t] = row.map((x) => x.trim());
      if (
        row.length !== 5 ||
        !id ||
        ids.has(id) ||
        !a ||
        !b ||
        a === b ||
        a === "ATM" ||
        !/^\d+$/.test(v) ||
        +v <= 0 ||
        +v > 1e12 ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)
      )
        throw Error(
          "Check row " +
            (i + 2) +
            " for duplicate IDs, invalid accounts, amounts or times.",
        );
      ids.add(id);
      return { id, a, b, v: +v, t };
    })
    .sort((a, b) => a.t.localeCompare(b.t));
}
// Single complaint. Follow disputed rupees first and cap attribution at available funds.
export function trace(rows) {
  const accounts = new Map();
  function get(id) {
    if (!accounts.has(id))
      accounts.set(id, {
        id,
        incoming: 0,
        out: 0,
        left: 0,
        events: [],
        sources: new Set(),
        targets: new Set(),
      });
    return accounts.get(id);
  }
  const events = [];
  rows.forEach((r, i) => {
    const a = get(r.a),
      v = i ? Math.min(a.left, r.v) : r.v;
    if (!v) {
      if (!a.events.length) accounts.delete(a.id);
      return;
    }
    const b = get(r.b),
      event = { ...r, v };
    events.push(event);
    a.out += v;
    if (i) a.left -= v;
    b.incoming += v;
    b.left += v;
    a.targets.add(b.id);
    b.sources.add(a.id);
    a.events.push(event);
    b.events.push(event);
  });
  for (const a of accounts.values()) {
    a.reasons = [];
    if (a.sources.size > 1)
      a.reasons.push("Received funds from multiple accounts");
    if (a.targets.size > 1)
      a.reasons.push("Split funds across several destinations");
    if (a.targets.has("ATM")) a.reasons.push("Sent funds to a cash withdrawal");
    if (a.incoming && a.out >= a.incoming * 0.8)
      a.reasons.push("Forwarded at least 80% of receipts");
    a.role =
      a.id === "ATM"
        ? "Cash withdrawal"
        : a.id === rows[0]?.a
          ? "Source"
          : a.targets.has("ATM")
            ? "Exit account"
            : a.sources.size > 1
              ? "Collector"
              : a.targets.size > 1
                ? "Splitter"
                : "Receiver";
  }
  const ranked = [...accounts.values()]
    .filter((a) => a.id !== "ATM" && a.left)
    .sort((a, b) => b.left - a.left);
  return {
    events,
    accounts,
    ranked,
    total: rows[0]?.v || 0,
    left: ranked.reduce((s, a) => s + a.left, 0),
  };
}
