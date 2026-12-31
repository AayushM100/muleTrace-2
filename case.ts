export type Policy = "disputed" | "other";
export interface Score {
  id: string;
  cluster: number;
  band: "Low" | "Review" | "Elevated" | "High";
  score: number;
  reasons: string[];
}
interface Link {
  id: string;
  a: string;
  b: string;
  t: string;
}
export interface TracedTransfer extends Link {
  v: number;
  original: number;
}
interface Scenario {
  events: TracedTransfer[];
  total: number;
  cash: number;
  left: number;
  ranking: string[];
  balances: Record<string, number>;
}
export interface Ring {
  priority: number;
  minutes: number;
  cash: number;
  kind: string;
  members: string[];
  shared: string[];
  seed: string;
  amount: number;
  start: string;
  end: string;
  transactions: string[];
}
export interface Analysis extends Record<Policy, Scenario> {
  proportional: Scenario;
  rings: Ring[];
  seed: string;
  scores: Score[];
  transfers: (Link & { amount: number })[];
  devices: Record<string, string[]>;
  beneficiaries: Record<string, string>;
  evaluation: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
    precision: number | null;
    recall: number | null;
  } | null;
}
export interface Account {
  id: string;
  reasons: string[];
  score?: number;
  band?: Score["band"];
  role: string;
  incoming: number;
  out: number;
  left: number;
  sources: Set<string>;
  targets: Set<string>;
  events: TracedTransfer[];
}
export interface Frame extends Scenario {
  accounts: Map<string, Account>;
  ranked: Account[];
}
export const money = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export async function analyze(
  raw: string,
  transaction?: string,
): Promise<Analysis> {
  const query = transaction ? "?" + new URLSearchParams({ transaction }) : "";
  const response = await fetch("/api/analyze" + query, {
    method: "POST",
    body: raw,
  });
  if (
    response.status >= 500 ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    throw Error(
      "Analysis service unavailable. Start the Python API and retry.",
    );
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || "Analysis failed");
  return data;
}

// Replay only the server-attributed portion of each transfer, in paise.
export function replay(
  result: Analysis,
  policy: Policy = "disputed",
  steps?: number,
): Frame {
  const scenario = result[policy];
  const events = scenario.events.slice(0, steps);
  const accounts = new Map<string, Account>();
  const evidence = new Map(result.scores.map((a) => [a.id, a]));
  function get(id: string) {
    if (!accounts.has(id))
      accounts.set(id, {
        id,
        reasons: [],
        ...evidence.get(id),
        role: "Receiver",
        incoming: 0,
        out: 0,
        left: 0,
        sources: new Set(),
        targets: new Set(),
        events: [],
      });
    return accounts.get(id)!;
  }
  events.forEach((e, i) => {
    const a = get(e.a),
      b = get(e.b),
      amount = Math.round(e.v * 100);
    a.out += amount;
    if (i) a.left -= amount;
    b.incoming += amount;
    b.left += amount;
    a.events.push(e);
    b.events.push(e);
    a.targets.add(e.b);
    b.sources.add(e.a);
  });
  for (const a of accounts.values()) {
    a.incoming /= 100;
    a.out /= 100;
    a.left /= 100;
    a.role =
      a.id === "ATM"
        ? "Cash withdrawal"
        : a.id === events[0].a
          ? "Source"
          : a.targets.has("ATM")
            ? "Exit account"
            : a.sources.size > 1
              ? "Collector"
              : a.targets.size > 1
                ? "Splitter"
                : "Receiver";
  }
  return {
    ...scenario,
    events,
    accounts,
    ranked: scenario.ranking
      .map((id) => accounts.get(id))
      .filter((a) => a !== undefined),
  };
}
