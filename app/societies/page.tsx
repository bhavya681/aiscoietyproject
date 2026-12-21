"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Copy,
  Plus,
  Shield,
  Users,
  X,
} from "lucide-react";

import AppShell from "../components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import BackButton from "@/app/components/ui/BackButton";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";
import type { SocietySummary } from "@/app/lib/types";
import { clearProfileCache } from "@/app/lib/profileCache";

type CurrentSociety = {
  _id: string;
  name: string;
  slug: string;
  inviteCode: string;
  address: string;
  monthlyMaintenance: number;
  role: SocietySummary["role"];
  flat: string;
};

type CurrentSocietyResponse = {
  society: CurrentSociety;
  canManage: boolean;
};

type SocietiesResponse = {
  societies: SocietySummary[];
  activeSocietyId: string | null;
};

type JoinFlat = { _id: string; number: string; bhkType: string; status: string };
type JoinWing = { _id: string; name: string; flats: JoinFlat[] };
type JoinBuilding = { _id: string; name: string; wings: JoinWing[] };

type JoinPreviewResponse = {
  society: { _id: string; name: string; slug: string };
  hierarchy?: JoinBuilding[];
};

type AssociationRequest = {
  _id: string;
  status: "pending" | "approved" | "rejected";
  relationship: string;
  createdAt?: string;
  flatId:
    | {
        number: string;
        bhkType?: string;
        buildingId?: { name: string } | string;
        wingId?: { name: string } | string;
      }
    | string;
};

type AssociationResponse = { associations: AssociationRequest[] };

const INPUT_CLASS =
  "h-10 w-full rounded-[10px] border border-input bg-card px-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/10";

export default function SocietiesPage() {
  const router = useRouter();
  const [societies, setSocieties] = useState<SocietySummary[]>([]);
  const [activeSocietyId, setActiveSocietyId] = useState<string | null>(null);
  const [current, setCurrent] = useState<CurrentSociety | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [associationRequests, setAssociationRequests] = useState<AssociationRequest[]>([]);
  const [joinPreview, setJoinPreview] = useState<JoinPreviewResponse | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [buildingName, setBuildingName] = useState("");
  const [wingName, setWingName] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
  // Cascading selection from the pre-existing society structure returned by
  // the join preview: building → wing → flat.
  const [selectedBuildingId, setSelectedBuildingId] = useState("");
  const [selectedWingId, setSelectedWingId] = useState("");
  const [selectedFlatId, setSelectedFlatId] = useState("");
  const [manualEntry, setManualEntry] = useState(false);
  const [relationship, setRelationship] = useState<
    "owner" | "tenant" | "family_member" | "authorized_occupant"
  >("owner");

  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [inviteCode, setInviteCode] = useState("");

  async function load() {
    try {
      const [list, active, requests] = await Promise.all([
        apiFetch<SocietiesResponse>("/societies"),
        apiFetch<CurrentSocietyResponse>("/societies/current").catch(() => null),
        apiFetch<AssociationResponse>("/flat-associations").catch(
          () => ({ associations: [] }),
        ),
      ]);

      setSocieties(list.societies);
      setActiveSocietyId(list.activeSocietyId);
      setCurrent(active?.society ?? null);
      setCanManage(active?.canManage ?? false);
      setAssociationRequests(requests.associations);
      setError("");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load societies."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const [list, active, requests] = await Promise.all([
          apiFetch<SocietiesResponse>("/societies"),
          apiFetch<CurrentSocietyResponse>("/societies/current").catch(
            () => null
          ),
          apiFetch<AssociationResponse>("/flat-associations").catch(
            () => ({ associations: [] }),
          ),
        ]);

        if (cancelled) {
          return;
        }

        setSocieties(list.societies);
        setActiveSocietyId(list.activeSocietyId);
        setCurrent(active?.society ?? null);
        setCanManage(active?.canManage ?? false);
        setAssociationRequests(requests.associations);
        setError("");
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not load societies."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    run();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSwitch(societyId: string) {
    if (societyId === activeSocietyId) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      await apiFetch("/societies/switch", {
        method: "POST",
        body: { societyId },
      });

      clearProfileCache();
      window.dispatchEvent(new CustomEvent("societyai:profile-changed"));
      await load();
      router.replace("/dashboard");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not switch society."
      );
      setBusy(false);
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();

    setBusy(true);
    setError("");
    setNotice("");

    try {
      await apiFetch("/societies", {
        method: "POST",
        body: { name: newName, address: newAddress },
      });

      setNewName("");
      setNewAddress("");
      await load();
      setNotice("Society created. You are now the owner.");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create the society."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(event: React.FormEvent) {
    event.preventDefault();

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const preview = await apiFetch<JoinPreviewResponse>(
        `/societies/join?inviteCode=${encodeURIComponent(inviteCode.trim())}`,
      );
      setJoinPreview(preview);
      setBuildingName("");
      setWingName("");
      setFlatNumber("");
      setSelectedBuildingId("");
      setSelectedWingId("");
      setSelectedFlatId("");
      // If the admin has not added any structure yet, fall back to manual entry.
      setManualEntry(!preview.hierarchy || preview.hierarchy.length === 0);
      setJoinModalOpen(true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not find that society."
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmJoinRequest(event: React.FormEvent) {
    event.preventDefault();
    if (!manualEntry && !selectedFlatId) {
      setError("Select your building, wing, and flat first.");
      return;
    }
    if (manualEntry && (!buildingName.trim() || !wingName.trim() || !flatNumber.trim())) {
      setError("Enter your building, wing, and flat/room number first.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      await apiFetch("/societies/join", {
        method: "POST",
        body: manualEntry
          ? {
              inviteCode,
              buildingName: buildingName.trim(),
              wingName: wingName.trim(),
              flatNumber: flatNumber.trim(),
              relationship,
            }
          : { inviteCode, flatId: selectedFlatId, relationship },
      });

      setInviteCode("");
      setBuildingName("");
      setWingName("");
      setFlatNumber("");
      setSelectedBuildingId("");
      setSelectedWingId("");
      setSelectedFlatId("");
      setJoinModalOpen(false);
      setJoinPreview(null);
      await load();
      setNotice("Request sent. A society admin must approve your flat assignment before you join.");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not submit the flat assignment request."
      );
    } finally {
      setBusy(false);
    }
  }

  const joinBuildings = joinPreview?.hierarchy ?? [];
  const joinSelectedBuilding = joinBuildings.find((building) => building._id === selectedBuildingId);
  const joinWings = joinSelectedBuilding?.wings ?? [];
  const joinSelectedWing = joinWings.find((wing) => wing._id === selectedWingId);
  const joinFlats = joinSelectedWing?.flats ?? [];
  const joinSelectedFlat = joinFlats.find((flat) => flat._id === selectedFlatId);
  const canSubmitJoin = manualEntry
    ? Boolean(buildingName.trim() && wingName.trim() && flatNumber.trim())
    : Boolean(selectedFlatId);

  const pendingRequests = associationRequests.filter((request) => request.status === "pending");

  async function copyInviteCode() {
    if (!current) {
      return;
    }

    try {
      await navigator.clipboard.writeText(current.inviteCode);
      setNotice("Invite code copied.");
    } catch {
      setError("Could not copy the invite code.");
    }
  }

  return (
    <AppShell>
      <div className="w-full space-y-6 lg:space-y-8">
        <PageHeader
          eyebrow="Your communities"
          title="Societies"
          description="Create a society, join one with an invite code, and switch between the communities you belong to."
          action={
            <BackButton href="/dashboard" label="Back to dashboard" />
          }
        />

        {error && (
          <Banner tone="error" message={error} />
        )}
        {notice && <Banner tone="success" message={notice} />}

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="h-36 animate-pulse rounded-2xl border border-border/70 bg-card"
              />
            ))
          ) : societies.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/60 p-6 md:col-span-2 xl:col-span-3">
              <Building2 className="h-7 w-7 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium text-foreground">
                You have not joined a society yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create one below, or ask an admin for the invite code.
              </p>
            </div>
          ) : (
            societies.map((society) => {
              const active = society._id === activeSocietyId;

              return (
                <article
                  key={society._id}
                  className={`flex flex-col rounded-2xl border bg-card p-5 shadow-card transition-colors ${
                    active ? "border-primary/40" : "border-border/80"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-primary/10 text-primary">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {society.name}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {society.role === "owner"
                            ? "Owner"
                            : society.role === "admin"
                              ? "Admin"
                              : "Resident"}
                          {society.flat ? ` · ${society.flat}` : ""}
                        </p>
                      </div>
                    </div>
                    {active && (
                      <StatusBadge variant="success" size="sm">
                        Active
                      </StatusBadge>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitch(society._id)}
                      disabled={active || busy}
                      className="inline-flex h-9 flex-1 items-center justify-center rounded-[9px] bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {active ? "Current society" : "Switch to this"}
                    </button>
                    {canManage && active && (
                      <Link
                        href="/admin"
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Manage
                      </Link>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>

        {pendingRequests.length > 0 && (
          <section className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-5 shadow-card sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300">
                <Users className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-medium text-foreground">Approval pending</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Your society access will activate after a society admin approves the selected flat assignment.
                </p>
              </div>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {pendingRequests.map((request) => {
                const flat = typeof request.flatId === "object" ? request.flatId : null;
                const building = flat?.buildingId && typeof flat.buildingId === "object" ? flat.buildingId.name : "";
                const wing = flat?.wingId && typeof flat.wingId === "object" ? flat.wingId.name : "";
                return (
                  <div key={request._id} className="rounded-xl border border-amber-500/20 bg-card/70 p-3">
                    <p className="text-xs font-medium text-foreground">
                      {building ? `${building} · ` : ""}{wing ? `${wing} · ` : ""}{flat?.number ?? "Flat assignment"}{flat?.bhkType ? ` · ${flat.bhkType}` : ""}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {request.relationship.replace("_", " ")} · Waiting for society admin approval
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-medium text-foreground">
                Create a society
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              You become the owner and can add residents, raise maintenance and
              manage the society.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-foreground">
                  Society name
                </span>
                <input
                  type="text"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Palm Grove Residency"
                  required
                  className={INPUT_CLASS}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-foreground">
                  Address (optional)
                </span>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(event) => setNewAddress(event.target.value)}
                  placeholder="Bandra West, Mumbai"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {busy ? "Creating..." : "Create society"}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleJoin}
            className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6"
          >
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-medium text-foreground">
                Join with an invite code
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Ask the society admin for their invite code. You can join as many
              societies as you need.
            </p>

            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-medium text-foreground">
                Invite code
              </span>
              <input
                type="text"
                value={inviteCode}
                onChange={(event) =>
                  setInviteCode(event.target.value.toUpperCase())
                }
                placeholder="A1B2C3D4"
                required
                className={`${INPUT_CLASS} font-mono uppercase tracking-[0.18em] placeholder:tracking-normal`}
              />
            </label>

            <div className="mt-4 flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                {busy ? "Joining..." : "Join society"}
              </button>
            </div>
          </form>
        </div>

        {current && (
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium text-foreground">
                  Invite code for {current.name}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Share this code so residents can join your society.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <code className="rounded-lg bg-muted px-3 py-2 font-mono text-sm tracking-[0.2em] text-foreground">
                  {current.inviteCode}
                </code>
                <button
                  type="button"
                  onClick={copyInviteCode}
                  aria-label="Copy invite code"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </section>
        )}

        {joinModalOpen && joinPreview && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 p-3 backdrop-blur-sm sm:items-center sm:p-6">
            <form
              onSubmit={confirmJoinRequest}
              role="dialog"
              aria-modal="true"
              aria-labelledby="join-society-dialog-title"
              className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border/80 bg-card p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
                    Join request
                  </p>
                  <h2 id="join-society-dialog-title" className="mt-1 text-lg font-semibold text-foreground">
                    Add your flat in {joinPreview.society.name}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Select your building, wing, and flat from the society list. Your request will remain pending until the society admin verifies and approves it — each user is approved individually.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close join request"
                  onClick={() => setJoinModalOpen(false)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-3">
                <p className="rounded-xl border border-primary/20 bg-primary/[0.04] px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                  {manualEntry
                    ? "Your flat is not in the society list yet. Enter it exactly as it is known in your society — suggested buildings, wings, and flats are shown while you type. The admin will verify and approve it."
                    : "The buildings, wings, and flats below were added by your society admin. Select yours — the admin then approves your request one by one."}
                </p>

                {!manualEntry ? (
                  <>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Building</span>
                      <select
                        className={INPUT_CLASS}
                        value={selectedBuildingId}
                        onChange={(event) => {
                          setSelectedBuildingId(event.target.value);
                          setSelectedWingId("");
                          setSelectedFlatId("");
                        }}
                        required
                      >
                        <option value="">Choose your building</option>
                        {joinBuildings.map((building) => (
                          <option key={building._id} value={building._id}>
                            {building.name} ({building.wings.length} wing{building.wings.length === 1 ? "" : "s"})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Wing</span>
                      <select
                        className={INPUT_CLASS}
                        value={selectedWingId}
                        onChange={(event) => {
                          setSelectedWingId(event.target.value);
                          setSelectedFlatId("");
                        }}
                        disabled={!selectedBuildingId}
                        required
                      >
                        <option value="">Choose your wing</option>
                        {joinWings.map((wing) => (
                          <option key={wing._id} value={wing._id}>
                            {wing.name} ({wing.flats.length} flat{wing.flats.length === 1 ? "" : "s"})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Flat / room</span>
                      <select
                        className={INPUT_CLASS}
                        value={selectedFlatId}
                        onChange={(event) => setSelectedFlatId(event.target.value)}
                        disabled={!selectedWingId}
                        required
                      >
                        <option value="">Choose your flat</option>
                        {joinFlats.map((flat) => (
                          <option key={flat._id} value={flat._id}>
                            {flat.number} · {flat.bhkType}
                            {flat.status === "occupied" ? " · Occupied" : flat.status === "pending_approval" ? " · Pending approval" : ""}
                          </option>
                        ))}
                      </select>
                    </label>

                    {joinSelectedBuilding && joinSelectedWing && joinSelectedFlat && (
                      <p className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                        Selected:{" "}
                        <span className="font-medium text-foreground">
                          {joinSelectedBuilding.name} · {joinSelectedWing.name} · Flat {joinSelectedFlat.number} ({joinSelectedFlat.bhkType})
                        </span>
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => setManualEntry(true)}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      My flat isn&apos;t listed — enter it manually
                    </button>
                  </>
                ) : (
                  <>
                    <datalist id="join-building-suggestions">
                      {joinBuildings.map((building) => (
                        <option key={building._id} value={building.name} />
                      ))}
                    </datalist>
                    <datalist id="join-wing-suggestions">
                      {joinBuildings.flatMap((building) => building.wings).map((wing) => (
                        <option key={wing._id} value={wing.name} />
                      ))}
                    </datalist>
                    <datalist id="join-flat-suggestions">
                      {joinBuildings.flatMap((building) => building.wings.flatMap((wing) => wing.flats)).map((flat) => (
                        <option key={flat._id} value={flat.number}>
                          {flat.bhkType}
                        </option>
                      ))}
                    </datalist>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Building name</span>
                      <input
                        className={INPUT_CLASS}
                        list="join-building-suggestions"
                        value={buildingName}
                        onChange={(event) => setBuildingName(event.target.value)}
                        placeholder="Building A"
                        required
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Wing</span>
                      <input
                        className={INPUT_CLASS}
                        list="join-wing-suggestions"
                        value={wingName}
                        onChange={(event) => setWingName(event.target.value)}
                        placeholder="Wing B"
                        required
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-foreground">Flat / room number</span>
                      <input
                        className={INPUT_CLASS}
                        list="join-flat-suggestions"
                        value={flatNumber}
                        onChange={(event) => setFlatNumber(event.target.value)}
                        placeholder="B-204"
                        required
                      />
                    </label>

                    {joinBuildings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setManualEntry(false)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        ← Select from the society list instead
                      </button>
                    )}
                  </>
                )}

                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-foreground">Your relationship to this flat</span>
                  <select
                    className={INPUT_CLASS}
                    value={relationship}
                    onChange={(event) => setRelationship(event.target.value as typeof relationship)}
                  >
                    <option value="owner">Owner</option>
                    <option value="tenant">Tenant</option>
                    <option value="family_member">Family member</option>
                    <option value="authorized_occupant">Authorized occupant</option>
                  </select>
                </label>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setJoinModalOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-[10px] border border-border px-4 text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !canSubmitJoin}
                  className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? "Submitting request..." : "Send for admin approval"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}

function Banner({
  tone,
  message,
}: {
  tone: "error" | "success";
  message: string;
}) {
  const isError = tone === "error";

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
        isError
          ? "border-destructive/20 bg-destructive/[0.06] text-destructive"
          : "border-emerald/20 bg-emerald/[0.07] text-emerald"
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span>{message}</span>
    </div>
  );
}
