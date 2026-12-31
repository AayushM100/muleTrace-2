import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import { useState, useRef, useEffect, type FormEvent } from "react";
import { Fingerprint, LogOut, X } from "lucide-react";

const url = import.meta.env.VITE_NEON_AUTH_URL;
const auth = url
  ? createAuthClient(url, { adapter: BetterAuthReactAdapter() })
  : null;
export function useInvestigator() {
  const session = auth?.useSession();
  return { user: session?.data?.user, pending: session?.isPending };
}

export async function archiveFetch(path: string, init?: RequestInit) {
  const result = await auth?.token();
  if (!result?.data?.token) throw Error("Sign in again to access your cases.");
  const headers = new Headers(init?.headers);
  headers.set("Authorization", "Bearer " + result.data.token);
  const response = await fetch(path, { ...init, headers, cache: "no-store" });
  if (response.status === 401)
    throw Error(
      "Your session could not be verified. Sign out and sign in again.",
    );
  return response;
}

export function SignIn({ label = "Sign in" }: { label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [version, reset] = useState(0);
  return (
    <>
      <button
        className="signin"
        onClick={() => {
          reset((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        <Fingerprint size={18} />
        {label}
      </button>
      <dialog
        ref={dialog}
        className="auth"
        aria-label="Investigator access"
        onClose={() => {
          dialog.current?.querySelector("form")?.reset();
        }}
      >
        <AccessForm key={version} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

export function AccessForm({
  close,
  pending,
}: {
  close?: () => void;
  pending?: boolean;
}) {
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!auth) return;
    const fields = new FormData(e.currentTarget);
    const email = String(fields.get("email")).trim(),
      password = String(fields.get("password"));
    setBusy(true);
    setError("");
    try {
      const res = register
        ? await auth.signUp.email({
            email,
            password,
            name: String(fields.get("name")).trim(),
          })
        : await auth.signIn.email({ email, password });
      if (res.error) {
        setError(res.error.message || "Check your email and password.");
        return;
      }
      const session = await auth.getSession();
      if (!session.data?.user) {
        setError("Check your email for verification, then sign in.");
        return;
      }
      close?.();
    } catch {
      setError("Unable to reach Neon Auth. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {close && (
        <div className="heading">
          <span className="gold">
            <Fingerprint />
            MuleTrace India
          </span>
          <button type="button" aria-label="Close" onClick={close}>
            <X size={16} />
          </button>
        </div>
      )}
      <h2>
        {register
          ? "Create investigator account"
          : close
            ? "Investigator sign in"
            : "Sign in"}
      </h2>
      <p>Access your investigations and saved reports.</p>
      {register && (
        <label>
          Full name
          <input
            required
            name="name"
            className="search"
            autoComplete="name"
            maxLength={100}
          />
        </label>
      )}
      <label>
        Email
        <input
          required
          type="email"
          name="email"
          autoComplete="email"
          className="search"
        />
      </label>
      <label>
        Password
        <input
          required
          type="password"
          name="password"
          minLength={8}
          maxLength={128}
          autoComplete={register ? "new-password" : "current-password"}
          className="search"
          placeholder="At least 8 characters"
        />
      </label>
      {(!auth || error) && (
        <p role="alert">{!auth ? "Neon Auth is not configured." : error}</p>
      )}
      <button disabled={busy || !auth || pending} className="primary">
        {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
      </button>
      <button
        className="switchAuth"
        type="button"
        disabled={busy}
        onClick={() => {
          setRegister(!register);
          setError("");
        }}
      >
        {register ? "Back to sign in" : "Create account"}
      </button>
    </form>
  );
}

export function Profile({ email }: { email: string }) {
  const [open, toggle] = useState(false),
    [error, fail] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function close(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) toggle(false);
    }
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);
  async function logout() {
    try {
      const result = await auth?.signOut();
      if (result?.error) throw Error();
      window.location.replace(location.pathname + "#home");
      window.location.reload();
    } catch {
      fail(true);
    }
  }
  return (
    <div ref={box} className="profile">
      <button
        aria-expanded={open}
        aria-label="Investigator profile"
        onClick={() => toggle(!open)}
      >
        {email[0].toUpperCase()}
      </button>
      {open && (
        <div className="panel">
          <small>Signed in as</small>
          <p>{email}</p>
          <button onClick={logout}>
            <LogOut size={16} />
            Sign out
          </button>
          {error && <p role="alert">Could not sign out. Retry.</p>}
        </div>
      )}
    </div>
  );
}
