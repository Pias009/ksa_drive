"use client";

import { ArrivalCard } from "@/components/ride/ArrivalCard";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Spinner } from "@/components/forms";
import { Countdown, RouteList } from "@/components/ride/parts";
import { MapView } from "@/components/map/MapView";
import { usePoll } from "@/components/usePoll";
import { Alert, btn, Card, EmptyState, inputCls } from "@/components/ui";
import { goOffline, goOnline } from "@/lib/actions/driver";
import { respondAssignment } from "@/lib/actions/ride";
import { cn, fmtDateTime, sar } from "@/lib/utils";

type Item = {
  id: string;
  status: string;
  tripType: string;
  scheduledAt: string | null;
  acceptBy: string | null;
  stops: { name: string; type: string; breakMinutes: number; lat: number; lng: number }[];
  km: number;
  minutes: number;
  breakMinutes: number;
  fare: number;
  seats: number;
  acRequired: boolean;
  womenOnly: boolean;
  category: string | null;
  services: string[];
  note: string | null;
  arrival?: { mode: string; ref: string | null; at: string | null; info: string | null } | null;
  passenger: { name: string; rating: number; ratingCount: number };
};
type Feed = { availability: "OFFLINE" | "ONLINE" | "ON_TRIP"; currentArea: string | null; assignments: Item[]; upcoming: Item[]; active: Item[] };

export function DriverDashboard({ name, cityId, initialArea, routes, car }: { name: string; cityId: string | null; initialArea: PlaceValue | null; routes: string[]; car: string }) {
  const router = useRouter();
  const { data, refresh } = usePoll<Feed>("/api/driver/feed", 4000);
  const [area, setArea] = useState<PlaceValue | null>(initialArea);
  const [changing, setChanging] = useState(false);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const availability = data?.availability;
  const pendingCount = data?.assignments.length ?? 0;

  // Keep ringing (every 20s) while an assignment is waiting for an answer.
  useEffect(() => {
    if (!pendingCount) return;
    const t = setInterval(() => document.visibilityState === "visible" && play("ride"), 20_000);
    return () => clearInterval(t);
  }, [pendingCount]);

  async function offline() {
    const ok = await confirmSheet({ title: "Go offline?", body: "The team won't be able to assign you new rides until you go active again.", confirmLabel: "Go offline", tone: "danger", icon: "car" });
    if (!ok) return;
    start(async () => {
      const r = await goOffline();
      setMsg(r);
      if (r?.ok) toast({ title: "You're offline", tone: "info", sound: "tap" });
      refresh();
      router.refresh();
    });
  }

  function online(p: PlaceValue | null) {
    if (!p) return setMsg({ error: "Choose the area you're in now." });
    start(async () => {
      const r = await goOnline(p.id);
      setMsg(r);
      if (r?.ok) {
        setChanging(false);
        toast({ title: changing ? "Area updated" : "You're active", body: `Near ${p.nameEn}. Keep this page open for new rides.`, tone: "success" });
      } else if (r?.error) toast.error(r.error);
      refresh();
      router.refresh();
    });
  }

  function locateOnce() {
    if (!("geolocation" in navigator)) return setMsg({ error: "Location isn't available. Choose your area from the list." });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await fetch(`/api/places?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}${cityId ? `&city=${cityId}` : ""}`);
        const d = await res.json();
        setLocating(false);
        if (d.place) setArea(d.place);
        else {
          setMsg({ error: "No nearby place found. Choose from the list." });
          play("error");
        }
      },
      () => {
        setLocating(false);
        setMsg({ error: "Couldn't get location. Choose your area from the list." });
      },
      { timeout: 10000 },
    );
  }

  return (
    <div className="space-y-5">
      {data?.active.map((r) => (
        <Link key={r.id} href={`/driver/ride/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-sky-600 px-4 py-3 text-white shadow-lg">
          <span className="text-xl">🚗</span>
          <span className="flex-1 text-sm"><b>Ride in progress</b> · {r.stops[0]?.name} → {r.stops[r.stops.length - 1]?.name}</span>
          <span className="font-semibold">Open →</span>
        </Link>
      ))}

      <Card className="overflow-hidden">
        {availability === undefined ? (
          <div className="flex justify-center p-8 text-brand-600"><Spinner className="size-6" /></div>
        ) : availability === "ONLINE" && !changing ? (
          <div className="flex flex-wrap items-center gap-4 bg-emerald-50 px-4 py-4 sm:px-5 sm:py-5">
            <span className="animate-pulse-ring flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xl text-white">●</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-emerald-900">Active · On drive now</p>
              <p className="text-sm text-emerald-800/80">
                Near <b>{data?.currentArea ?? area?.nameEn}</b> · The team can see you and assign rides to you
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
              <button onClick={() => setChanging(true)} className={btn("secondary", "sm")}>Change area</button>
              <button disabled={pending} onClick={offline} className={btn("ghost", "sm")}>
                Go offline
              </button>
            </div>
          </div>
        ) : availability === "ON_TRIP" ? (
          <div className="bg-sky-50 px-5 py-5">
            <p className="font-semibold text-sky-900">On a trip</p>
            <p className="text-sm text-sky-800/80">You&apos;ll be active again when you complete this ride.</p>
          </div>
        ) : (
          <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
            <div>
              <p className="font-semibold">{changing ? "Where are you now?" : `You're offline, ${name}`}</p>
              <p className="text-sm text-muted">Go active so the team can assign you rides. Best-rated active shofers get priority.</p>
            </div>
            <PlaceInput value={area} onChange={setArea} cityId={cityId} allowCreate={false} placeholder="Your current area, e.g. Olaya" dot="pickup" />
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <button disabled={pending || !area} onClick={() => online(area)} className={btn("primary", "lg")}>
                {pending ? <Spinner /> : "●"} {changing ? "Update area" : "Go active"}
              </button>
              <button type="button" onClick={locateOnce} disabled={locating} className={btn("secondary", "lg")}>
                {locating ? "Locating…" : "📍 Use my location once"}
              </button>
              {changing && <button onClick={() => setChanging(false)} className={btn("ghost", "lg")}>Cancel</button>}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-xs text-muted">
          <span>🚘 {car}</span>
          {routes.length > 0 ? <span>🛣 {routes.join(" | ")}</span> : <Link href="/driver/routes" className="text-brand-700 underline">Add your routes</Link>}
        </div>
      </Card>

      {msg?.error && <Alert>{msg.error}</Alert>}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">New ride assignments</h2>
          <span className="flex items-center gap-1.5 text-xs text-muted"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Live</span>
        </div>
        {!data ? null : data.assignments.length === 0 ? (
          <EmptyState title="No new assignments" icon={<span className="text-3xl">🛣</span>}>
            The team assigns bookings to active shofers. Keep this page open. You&apos;ll hear a ring and get a popup when a ride is assigned (turn sound on with the speaker button).
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {data.assignments.map((it) => (
              <AssignmentCard key={it.id} it={it} onDone={() => { refresh(); router.refresh(); }} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Upcoming rides {data?.upcoming.length ? <span className="text-muted">({data.upcoming.length})</span> : null}</h2>
        {!data?.upcoming.length ? (
          <p className="rounded-2xl border border-dashed border-line bg-white/60 px-4 py-6 text-center text-sm text-muted">Rides you accept appear here with their pickup time.</p>
        ) : (
          <ul className="space-y-2">
            {data.upcoming.map((r) => (
              <li key={r.id}>
                <Link href={`/driver/ride/${r.id}`} className="press flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl bg-white px-4 py-3 ring-1 ring-line hover:ring-brand-300">
                  <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-semibold text-brand-800">🕒 {fmtDateTime(r.scheduledAt)}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{r.stops[0]?.name} → {r.stops[r.stops.length - 1]?.name}</span>
                  <span className="font-semibold">{sar(r.fare)}</span>
                  <span className="text-sm text-brand-700">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AssignmentCard({ it, onDone }: { it: Item; onDone: () => void }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const respond = (accept: boolean) =>
    start(async () => {
      const r = await respondAssignment(it.id, accept, reason);
      setMsg(r);
      if (r?.error) toast.error(r.error);
      else if (accept) toast({ title: "Ride accepted", body: "Head to the pickup on time.", tone: "success" });
      else toast({ title: "Ride declined", tone: "info", sound: "tap" });
      if (r?.ok && accept) router.push(`/driver/ride/${it.id}`);
      else onDone();
    });

  async function decline() {
    const ok = await confirmSheet({ title: "Decline this ride?", body: reason ? `Reason: ${reason}` : "The team will assign it to another shofer.", confirmLabel: "Decline", tone: "danger" });
    if (ok) respond(false);
  }

  return (
    <li className="animate-fade-up">
      <Card className="p-4 ring-2 ring-violet-300">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-violet-600 px-2.5 py-0.5 font-semibold text-white">Assigned to you</span>
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold text-brand-800">🕒 Pickup {fmtDateTime(it.scheduledAt)}</span>
          {it.tripType === "RIYADH_DISTRICT" && <span className="rounded-full bg-sand-light px-2.5 py-0.5 font-semibold text-brand-800">Riyadh district trip</span>}
          {it.womenOnly && <span className="rounded-full bg-pink-100 px-2.5 py-0.5 font-semibold text-pink-800">Women-only</span>}
          {it.acceptBy && <span className="ml-auto font-medium text-rose-600"><Countdown to={it.acceptBy} prefix="Respond in" /></span>}
        </div>
        <div className="relative -mx-4 mb-4">
          <MapView
            points={it.stops.map((s, i) => ({ lat: s.lat, lng: s.lng, kind: i === 0 ? "pickup" : i === it.stops.length - 1 ? "drop" : "stop", label: s.name }))}
            route
            stats
            theme="light"
            className="h-56"
          />
          <span className="pointer-events-none absolute left-3 top-3 z-[500] rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-brand-800 shadow">{sar(it.fare)}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <div>
            <RouteList stops={it.stops.map((s, i) => ({ ...s, order: i }))} compact />
            <p className="mt-3 text-xs text-muted">
              {it.km} km · ~{it.minutes} min{it.breakMinutes ? ` · ${it.breakMinutes} min breaks` : ""} · {it.seats} seat{it.seats > 1 ? "s" : ""}
              {it.acRequired ? " · AC" : ""}
              {it.category ? ` · ${it.category}` : ""}
              {it.services.length ? ` · ${it.services.join(", ")}` : ""}
            </p>
            <ArrivalCard arrival={it.arrival} className="mt-2" />
            {it.note && <p className="mt-1.5 rounded-lg bg-cream px-2.5 py-1.5 text-xs text-muted">“{it.note}”</p>}
            <p className="mt-1.5 text-xs text-muted">{it.passenger.name} · {it.passenger.ratingCount ? `★ ${it.passenger.rating.toFixed(1)}` : "new passenger"}</p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-muted">Fare (cash)</p>
            <p className="text-3xl font-semibold text-brand-700">{sar(it.fare)}</p>
          </div>
        </div>
        {msg?.error && <div className="mt-3"><Alert>{msg.error}</Alert></div>}
        <div className="mt-4 border-t border-line pt-3">
          {declining ? (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (e.g. too far, car issue)" className={cn(inputCls, "col-span-2 sm:flex-1")} />
              <button disabled={pending} onClick={decline} className={btn("danger")}>Decline</button>
              <button onClick={() => setDeclining(false)} className={btn("ghost")}>Back</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button disabled={pending} onClick={() => respond(true)} className={btn("primary", "lg")}>
                {pending ? <Spinner /> : "✓"} Accept ride
              </button>
              <button onClick={() => setDeclining(true)} className={btn("secondary", "lg")}>Decline</button>
            </div>
          )}
        </div>
      </Card>
    </li>
  );
}
