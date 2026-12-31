import { archiveFetch } from "./Auth";
import type { Analysis } from "./case";
export const DEMO_KEY = "muletrace-demo";
export function analysisFetch(path: string, init?: RequestInit) {
  return sessionStorage.getItem(DEMO_KEY) === "active"
    ? fetch("/api/demo" + path, init)
    : archiveFetch("/api" + path, init);
}
export async function analyze(
  raw: string,
  transaction?: string,
): Promise<Analysis> {
  const query = transaction ? "?" + new URLSearchParams({ transaction }) : "";
  const response = await analysisFetch("/analyze" + query, {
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
