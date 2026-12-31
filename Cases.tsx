import { archiveFetch } from "./Auth";
import { useEffect, useRef, useState } from "react";
import { Archive, ArrowUpRight, Download, Save, X } from "lucide-react";
import { money, type Policy } from "./case";

export interface Saved {
  id: string;
  name: string;
  revision: number;
}
interface Draft {
  raw: string;
  notes: string;
  seed: string;
  policy: Policy;
}
export type Stored = Saved & Draft;
type Summary = Saved & {
  seed: string;
  updated_at: string;
  remaining: number;
  accounts: number;
  transfers: number;
};
type Report = { body: string; created_at: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await archiveFetch("/api/cases" + path, {
    cache: "no-store",
    ...init,
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Case storage is unavailable.");
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Check the case name, data and notes.",
    );
  return data;
}
function message(e: unknown) {
  return e instanceof Error ? e.message : "Unable to reach case storage.";
}

export function SaveCase({
  draft,
  current,
  onSave,
}: {
  draft: Draft;
  current: Saved | null;
  onSave: (s: Saved) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [name, rename] = useState(""),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(update: boolean) {
    setBusy(true);
    fail("");
    try {
      const target = update ? current : null;
      const stored = await request<Saved>(target ? "/" + target.id : "", {
        method: target ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          name: name.trim(),
          revision: target?.revision ?? 0,
        }),
      });
      onSave(stored);
      modal.current?.close();
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          rename(current?.name ?? "Investigation " + draft.seed);
          fail("");
          modal.current?.showModal();
        }}
      >
        <Save size={16} />
        {current ? "Save revision" : "Save case"}
      </button>
      <dialog
        ref={modal}
        aria-label="Save investigation"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(!!current);
          }}
        >
          <h2>{current ? "Save revision" : "Save investigation"}</h2>
          <p>
            Save the synthetic graph, account evidence, notes and a dated report
            in PostgreSQL.
          </p>
          <label>
            Case name
            <input
              required
              maxLength={120}
              className="search"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="links">
            <button className="primary" disabled={busy || !name.trim()}>
              {busy ? "Saving…" : "Confirm save"}
            </button>
            {current && (
              <button
                type="button"
                disabled={busy || !name.trim()}
                onClick={() => submit(false)}
              >
                Save a copy
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => modal.current?.close()}
            >
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function History({
  item,
  download,
}: {
  item: Summary;
  download: (body: string, name: string) => void;
}) {
  const [revision, setRevision] = useState(item.revision),
    [report, show] = useState<Report | null>(null),
    [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    show(null);
    fail("");
    request<Report>("/" + item.id + "/reports/" + revision)
      .then((r) => {
        if (active) show(r);
      })
      .catch((e) => {
        if (active) fail(message(e));
      });
    return () => {
      active = false;
    };
  }, [item.id, revision]);
  return (
    <section className="archive-report">
      <div className="links">
        <select
          aria-label="Report revision"
          value={revision}
          onChange={(e) => setRevision(+e.target.value)}
        >
          {Array.from({ length: item.revision }, (_, i) => (
            <option key={i} value={item.revision - i}>
              Revision {item.revision - i}
            </option>
          ))}
        </select>
        {report && (
          <>
            <small>{new Date(report.created_at).toLocaleString()}</small>
            <button
              onClick={() =>
                download(
                  report.body,
                  "MuleTrace-" + item.id + "-r" + revision + ".txt",
                )
              }
            >
              <Download size={15} />
              Download snapshot
            </button>
          </>
        )}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <pre>{report?.body ?? "Loading report…"}</pre>
      )}
    </section>
  );
}

export function Cases({
  restore,
  download,
}: {
  restore: (s: Stored) => void;
  download: (body: string, name: string) => void;
}) {
  const [items, set] = useState<Summary[] | null>(null),
    [error, fail] = useState(""),
    [active, select] = useState(""),
    [query, search] = useState("");
  function refresh() {
    fail("");
    request<Summary[]>("")
      .then(set)
      .catch((e) => fail(message(e)));
  }
  useEffect(refresh, []);
  const results = items?.filter((s) =>
    (s.name + " " + s.seed + " " + s.id)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="heading">
        <h2>Saved cases</h2>
        <span className="gold">
          <Archive size={18} />
          Investigation archive
        </span>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={refresh}>Retry</button>
        </p>
      )}
      {items && (
        <input
          className="search"
          placeholder="Find case or transfer"
          aria-label="Search cases"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {!items && !error && <p>Loading cases…</p>}
      {results?.length === 0 && (
        <p>
          {items?.length
            ? "No matching cases."
            : "Open an investigation and choose Save case to keep it here."}
        </p>
      )}
      {results?.map((item) => (
        <section key={item.id} className="panel saved">
          <div className="heading">
            <div>
              <small>
                {item.seed} · Revision {item.revision} ·{" "}
                {new Date(item.updated_at).toLocaleString()}
              </small>
              <h2>{item.name}</h2>
              <small>
                {item.accounts} accounts · {item.transfers} transfers ·{" "}
                {money(item.remaining)} estimated remaining
              </small>
            </div>
            <div className="links">
              <button onClick={() => select(active === item.id ? "" : item.id)}>
                {active === item.id ? (
                  <>
                    <X size={16} />
                    Close reports
                  </>
                ) : (
                  "Reports"
                )}
              </button>
              <button
                className="primary"
                onClick={() =>
                  request<Stored>("/" + item.id)
                    .then(restore)
                    .catch((e) => fail(message(e)))
                }
              >
                Open case
                <ArrowUpRight size={16} />
              </button>
            </div>
          </div>
          {active === item.id && <History item={item} download={download} />}
        </section>
      ))}
    </>
  );
}
