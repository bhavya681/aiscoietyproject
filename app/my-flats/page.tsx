"use client";

import { useEffect, useState } from "react";
import AppShell from "@/app/components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";
import { apiFetch } from "@/app/lib/api";

type Flat = { _id: string; number: string; bhkType: string; status: string; buildingId?: { name: string }; wingId?: { name: string } };
type Association = { _id: string; status: string; relationship: string; flatId: Flat | string };
type Building = { _id: string; name: string; wings: Array<{ _id: string; name: string; flats: Flat[] }> };

export default function MyFlatsPage() {
  const [flats, setFlats] = useState<Association[]>([]);
  const [hierarchy, setHierarchy] = useState<Building[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [selected, setSelected] = useState("");
  const [relationship, setRelationship] = useState("owner");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [mine, structure] = await Promise.all([
        apiFetch<{ associations: Association[] }>("/my-flats"),
        apiFetch<{ hierarchy: Building[] }>("/society-structure"),
      ]);
      setFlats(mine.associations);
      setHierarchy(structure.hierarchy);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load flats.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function switchFlat(flatId: string) {
    setSwitching(true); setError("");
    try {
      await apiFetch("/my-flats/active", { method: "POST", body: { flatId } });
      setSelected(flatId); setMessage("Active flat changed.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not switch flat.");
    } finally { setSwitching(false); }
  }

  async function request() {
    setSwitching(true); setError("");
    try {
      await apiFetch("/flat-associations", { method: "POST", body: { flatId: selected, relationship } });
      setMessage("Association request submitted for admin approval."); setSelected(""); await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not submit request.");
    } finally { setSwitching(false); }
  }

  const approved = flats.filter((item) => item.status === "approved");
  if (loading) return <AppShell><PageHeader eyebrow="Resident workspace" title="My Flats" description="Loading your flat associations…" /><PageSkeleton rows={5} /></AppShell>;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1480px] space-y-5">
        <PageHeader eyebrow="Resident workspace" title="My Flats" description="Switch your flat context and request access to additional flats in this society." />
        {error && <p className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
        {message && <p className="rounded-xl border border-emerald/20 bg-emerald/10 px-4 py-3 text-sm text-emerald-700">{message}</p>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {approved.map((association) => {
            const flat = association.flatId as Flat;
            const active = selected === flat._id;
            return <article key={association._id} className={`rounded-2xl border p-5 shadow-card transition-all ${active ? "border-primary bg-primary/5 ring-2 ring-primary/10" : "border-border/80 bg-card hover:-translate-y-0.5 hover:border-primary/40"}`}>
              <button type="button" className="w-full text-left disabled:opacity-60" disabled={switching} onClick={() => void switchFlat(flat._id)}>
                <p className="text-xs text-muted-foreground">{flat.buildingId?.name ?? "Building"} · {flat.wingId?.name ?? "Wing"}</p>
                <h2 className="mt-1 text-lg font-semibold">Flat {flat.number}</h2>
                <p className="mt-1 capitalize text-xs text-muted-foreground">{flat.bhkType} · {association.relationship.replace("_", " ")}</p>
                <StatusBadge className="mt-3" variant="success" size="sm">{active ? "Active flat" : "Approved"}</StatusBadge>
              </button>
            </article>;
          })}
          {approved.length === 0 && <p className="rounded-2xl border border-dashed border-border px-5 py-10 text-sm text-muted-foreground sm:col-span-2 xl:col-span-3">No approved flats yet. Submit an association request below.</p>}
        </section>

        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-semibold">Add flat / request association</h2>
          <p className="mt-1 text-xs text-muted-foreground">Requests are reviewed by your society admin before financial records become visible.</p>
          <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto]">
            <select className="h-11 min-w-0 rounded-[10px] border border-input bg-card px-3 text-sm" value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value="">Choose a flat</option>
              {hierarchy.flatMap((building) => building.wings.flatMap((wing) => wing.flats.map((flat) => <option key={flat._id} value={flat._id}>{building.name} · {wing.name} · {flat.number} · {flat.bhkType}</option>)))}
            </select>
            <select className="h-11 rounded-[10px] border border-input bg-card px-3 text-sm" value={relationship} onChange={(event) => setRelationship(event.target.value)}><option value="owner">Owner</option><option value="tenant">Tenant</option><option value="family_member">Family member</option><option value="authorized_occupant">Other occupant</option></select>
            <button type="button" disabled={!selected || switching} onClick={() => void request()} className="h-11 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">{switching ? "Working…" : "Submit request"}</button>
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
          <h2 className="text-sm font-semibold">Association history</h2>
          <div className="mt-3 space-y-2">{flats.map((association) => { const flat = association.flatId as Flat; return <div key={association._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 px-3 py-3 text-xs"><span>Flat {flat.number} · {association.relationship.replace("_", " ")}</span><StatusBadge variant={association.status === "approved" ? "success" : association.status === "rejected" ? "danger" : "warning"} size="sm">{association.status}</StatusBadge></div>; })}</div>
        </section>
      </div>
    </AppShell>
  );
}
