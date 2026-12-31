import { useEffect, useState } from "react";
import { archiveFetch } from "./Auth";

interface Member {
  name: string;
  role: string;
}
interface Entry {
  id: string;
  name: string;
  author: string;
  status: string;
  evidence: string;
  notes: { text: string; author: string }[];
}
interface Board {
  id: string;
  name: string;
  members: Record<string, Member>;
  revision: number;
  raw?: string;
  rules?: number[];
  cases: Entry[];
  marks: Record<string, string>;
  log: {
    time: string;
    actor: string;
    action: string;
    target: string;
    detail: string;
  }[];
}
interface Item {
  name: string;
  id: string;
}
const demo: Board = {
  id: "demo",
  name: "Demo team",
  members: { demo: { name: "Guest", role: "Supervisor" } },
  revision: 0,
  cases: [],
  marks: {},
  log: [],
};
async function api<T>(path: string, body?: object): Promise<T> {
  const res = await archiveFetch(
    "/api/review/teams" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok)
    throw Error(
      res.status === 503
        ? "Shared storage is unavailable. Demo review still works in this tab."
        : res.status === 409
          ? "Another member changed this board. Refresh the team."
          : res.status === 403
            ? "Your role cannot do that."
            : "Check team access and input, then retry.",
    );
  return res.json();
}
export function useBoards(user?: string) {
  const key = "mt-demo-v1-" + (user || "guest");
  const [available, ready] = useState(false);
  const [list, items] = useState<Item[]>([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [board, set] = useState<Board>(
    () => JSON.parse(sessionStorage.getItem(key) || "null") || demo,
  );
  const actor = board.id === "demo" ? "demo" : user!,
    role = board.members[actor]?.role;
  useEffect(() => {
    set(JSON.parse(sessionStorage.getItem(key) || "null") || demo);
    let live = true;
    ready(false);
    items([]);
    fail("");
    if (user)
      api<Item[]>("")
        .then((rows) => {
          if (live) {
            items(rows);
            ready(true);
          }
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
    };
  }, [key, user]);
  function local(b: Board) {
    sessionStorage.setItem(key, JSON.stringify(b));
    set(b);
  }
  async function choose(id: string) {
    wait(true);
    fail("");
    try {
      set(
        id === "demo"
          ? JSON.parse(sessionStorage.getItem(key) || "null") || demo
          : await api<Board>("/" + id),
      );
    } catch (e) {
      set(demo);
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function send(action: string, target = "", value = "", name = "") {
    wait(true);
    fail("");
    try {
      if (action === "create" || board.id !== "demo") {
        const b = await api<Board>(action === "create" ? "" : "/" + board.id, {
          action,
          target,
          value,
          name,
          revision: action === "create" ? 0 : board.revision,
        });
        set(b);
        if (action === "create") items([...list, { name: b.name, id: b.id }]);
      } else {
        const b = structuredClone(board);
        if (action === "role") {
          b.members.demo.role = value;
          local(b);
          return;
        }
        if (
          role === "Viewer" ||
          (["rules", "status"].includes(action) && role !== "Supervisor")
        )
          throw Error("Change demo role to perform this action.");
        if (action === "rules") b.rules = JSON.parse(value);
        if (action === "mark") b.marks[target] = value;
        if (action === "case")
          b.cases.unshift({
            id: crypto.randomUUID(),
            author: actor,
            evidence: value,
            name,
            status: "Open",
            notes: [],
          });
        const c = b.cases.find((c) => c.id === target);
        if (c && action === "note")
          c.notes.push({ author: actor, text: value });
        if (c && action === "status") c.status = value;
        b.log.unshift({
          time: new Date().toISOString(),
          actor,
          action,
          target: target || name,
          detail: ["status", "mark", "rules"].includes(action) ? value : "",
        });
        b.log = b.log.slice(0, 200);
        b.revision++;
        local(b);
      }
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  return { actor, role, board, list, error, busy, send, choose, available };
}
export type Boards = ReturnType<typeof useBoards>;
