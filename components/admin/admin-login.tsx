"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(undefined);
    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await response.json()) as { error?: { code: string; message: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Sign-in failed.");
      router.replace("/admin");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login-shell">
      <Link className="admin-login-brand" href="/">SIGNAL</Link>
      <form className="admin-login-card" onSubmit={submit}>
        <span className="eyebrow">Owner console</span>
        <h1>Keep the signal alive.</h1>
        <p>Review rights, shape the rotation, and publish only what is ready.</p>
        <label htmlFor="admin-password">Password</label>
        <input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={12}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <button type="submit" disabled={loading}>
          {loading ? "Checking…" : "Enter console"} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </form>
    </main>
  );
}
