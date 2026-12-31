import type { Analysis, Ring } from "./case";
export const defaults = [80, 10, 8, 45, 34, 20, 18, 16, 12, 30];
export const factors = [
  "Forwarded share (%)",
  "Forwarding window (minutes)",
  "Distinct senders or receivers",
  "Alert threshold",
  "Fast pass-through",
  "Split or collect",
  "Money loop",
  "Shared device",
  "Activity above history",
  "Linked to alerts",
];
export type Row = [string, string, string, number, string];
export interface Source {
  rows: Row[];
  labels: Record<string, number>;
  devices: Record<string, string[]>;
  rings: (Ring & { graph?: object })[];
  loops?: string[];
  ids?: string[];
}
export function source(data: Analysis, raw: string): Source {
  const labels: Record<string, number> = Object.create(null);
  if (raw.trimStart().startsWith("{"))
    for (const a of JSON.parse(raw).accounts ?? [])
      if (a.label !== undefined)
        labels[String(a.account_id).trim()] = Number(a.label);
  return {
    rows: data.transfers.map((e) => [e.id, e.a, e.b, e.amount, e.t]),
    devices: data.devices,
    rings: data.rings,
    labels,
    ids: data.scores.map((s) => s.id),
    loops: data.scores
      .filter((s) => s.reasons.some((r) => r.includes("Time-ordered return")))
      .map((s) => s.id),
  };
}
export function instant(time: string) {
  return (
    Date.parse(
      (time.includes(" ") ? time.replace(" ", "T") : "2000-01-01T" + time) +
        "+05:30",
    ) / 60000
  );
}
function account(id: string) {
  return {
    id,
    rows: [] as Row[],
    incoming: 0,
    out: 0,
    fast: 0,
    credits: [] as [number, number][],
    head: 0,
    senders: new Set<string>(),
    receivers: new Set<string>(),
    days: new Map<string, number>(),
    devices: [] as string[],
    ring: -1,
    score: 0,
    signals: [] as number[],
    ordinary: "",
    simple: false,
  };
}
export function review(s: Source, rules: number[]) {
  const map = new Map<string, ReturnType<typeof account>>();
  function get(id: string) {
    if (!map.has(id)) map.set(id, account(id));
    return map.get(id)!;
  }
  s.ids?.forEach(get);
  for (const row of s.rows) {
    const [, a, b, v, t] = row,
      time = instant(t),
      day = t.includes(" ") ? t.slice(0, 10) : "day",
      sender = get(a);
    let amount = Math.round(v * 100);
    sender.rows.push(row);
    sender.out += amount;
    if (b !== "ATM") {
      sender.receivers.add(b);
      const receiver = get(b);
      receiver.senders.add(a);
      receiver.rows.push(row);
      receiver.incoming += amount;
      receiver.credits.push([time, amount]);
    }
    for (const id of b === "ATM" ? [a] : [a, b]) {
      const days = get(id).days;
      days.set(day, (days.get(day) || 0) + 1);
    }
    while (amount && sender.head < sender.credits.length) {
      const lot = sender.credits[sender.head],
        used = Math.min(lot[1], amount);
      if (time - lot[0] <= rules[1]) sender.fast += used;
      lot[1] -= used;
      amount -= used;
      if (!lot[1]) sender.head++;
    }
  }
  for (const [device, owners] of Object.entries(s.devices))
    if (owners.length >= 2)
      for (const owner of owners) get(owner).devices.push(device);
  const loops = new Set(s.loops);
  s.rings.forEach((r, i) =>
    r.members.forEach((id) => {
      const a = get(id);
      if (a.ring < 0) a.ring = i;
      if (r.kind === "Rapid circular flow") loops.add(id);
    }),
  );
  const all = [...map.values()];
  function award(a: (typeof all)[number], index: number) {
    a.signals.push(index);
    a.score = Math.min(100, a.score + rules[index]);
  }
  for (const a of all) {
    const peers = Math.max(a.senders.size, a.receivers.size);
    a.simple = peers >= 8;
    if (a.fast * 100 > a.incoming * rules[0]) award(a, 4);
    if (peers >= rules[2]) award(a, 5);
    if (loops.has(a.id)) award(a, 6);
    if (a.devices.length) award(a, 7);
    let peak = 0,
      count = 0;
    for (const n of a.days.values()) {
      if (count >= 3 && n >= 3 * peak) {
        award(a, 8);
        break;
      }
      peak = Math.max(n, peak);
      count++;
    }
    if (count >= 5 && !a.signals.includes(8))
      a.ordinary = "No threefold spike after three active days";
    else if (a.incoming && a.fast === 0)
      a.ordinary = "No rapid onward movement";
  }
  const flagged = new Set(
    all.filter((a) => a.score >= rules[3]).map((a) => a.id),
  );
  for (const a of all) {
    const linked = [...new Set([...a.senders, ...a.receivers])].filter((id) =>
      flagged.has(id),
    );
    if (linked.length >= 2 || (a.ring >= 0 && linked.length)) award(a, 9);
  }
  return all.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
export type Alert = ReturnType<typeof review>[number];
export function evaluate(
  all: Alert[],
  labels: Source["labels"],
  threshold: number,
  simple = false,
) {
  let tp = 0,
    tn = 0,
    fp = 0,
    fn = 0;
  for (const a of all) {
    if (!Object.hasOwn(labels, a.id)) continue;
    const predicted = simple ? a.simple : a.score >= threshold;
    if (labels[a.id]) predicted ? tp++ : fn++;
    else predicted ? fp++ : tn++;
  }
  return {
    tp,
    tn,
    fp,
    fn,
    precision: tp / (tp + fp),
    recall: tp / (tp + fn),
    falseRate: fp / (tn + fp),
  };
}
export function snapshot(
  data: Analysis,
  minutes: number,
  policy: "other" | "disputed" | "proportional",
) {
  const events = data[policy].events,
    base = instant(events[0].t),
    balances = new Map<string, number>();
  for (const [i, e] of events.entries()) {
    if (instant(e.t) - base > minutes) break;
    const n = Math.round(e.v * 100);
    if (i) balances.set(e.a, (balances.get(e.a) || 0) - n);
    balances.set(e.b, (balances.get(e.b) || 0) + n);
  }
  const cash = balances.get("ATM") || 0;
  balances.delete("ATM");
  const ranking = [...balances]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  return {
    balances,
    ranking,
    cash,
    first: balances.get(events[0].b) || 0,
    top: ranking.slice(0, 3).reduce((v, r) => v + r[1], 0),
  };
}
