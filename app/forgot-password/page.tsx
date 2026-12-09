"use client";

import { FormEvent, useState } from "react";
import AuthShell from "@/app/components/ui/AuthShell";
import BackButton from "@/app/components/ui/BackButton";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setLoading(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/users/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not request a reset.");
      setMessage(data.message);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not request a reset."); } finally { setLoading(false); }
  }
  return <AuthShell><h1 className="text-[30px] font-semibold tracking-[-0.035em] text-foreground">Reset your password</h1><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Enter your email and we’ll send a secure reset link if an account exists.</p>{error && <p className="mt-5 rounded-xl bg-destructive/10 px-3 py-3 text-xs text-destructive">{error}</p>}{message && <p className="mt-5 rounded-xl bg-emerald-500/10 px-3 py-3 text-xs text-emerald-700">{message}</p>}<form onSubmit={submit} className="mt-7 space-y-4"><label className="block"><span className="mb-1.5 block text-xs font-medium">Email address</span><input className="h-11 w-full rounded-[10px] border border-input bg-card px-3.5 text-sm outline-none focus:border-primary" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><button className="h-11 w-full rounded-[10px] bg-primary text-sm font-medium text-primary-foreground disabled:opacity-60" disabled={loading}>{loading ? "Sending..." : "Send reset link"}</button></form><div className="mt-6 flex justify-center"><BackButton href="/login" label="Back to sign in" /></div></AuthShell>;
}
