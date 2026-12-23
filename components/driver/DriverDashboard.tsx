"use client";

import { OfferCard, type Offer } from "@/components/driver/OfferCard";
import { StartTripCard } from "@/components/driver/StartTripCard";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { confirmSheet, toast } from "@/components/feedback/feedback";
import { play } from "@/components/feedback/sound";
import { PlaceInput, type PlaceValue } from "@/components/PlaceInput";
import { Spinner } from "@/components/forms";
import { usePoll } from "@/components/usePoll";
import { useTimings } from "@/components/useTimings";
import { Alert, btn, Card, EmptyState } from "@/components/ui";
import { goOffline, goOnline } from "@/lib/actions/driver";
import { acceptOffer, driverOnTheWay, respondAssignment } from "@/lib/actions/ride";
import { Icon } from "@/components/icons";

type Item = Offer & { status: string };
type Feed = { availability: "OFFLINE" | "ONLINE" | "ON_TRIP"; currentArea: string | null; adminMode: boolean; offers: Item[]; assignments: Item[]; upcoming: Item[]; active: Item[] };

export function DriverDashboard({ name, cityId, initialArea, routes, car }: { name: string; cityId: string | null; initialArea: PlaceValue | null; routes: string[]; car: string }) {
  const router = useRouter();
  const { feedPollSec } = useTimings();
  const { data, refresh } = usePoll<Feed>("/api/driver/feed", feedPollSec * 1000);
  const [area, setArea] = useState<PlaceValue | null>(initialArea);
  const [changing, setChanging] = useState(false);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const availability = data?.availability;
  const pendingCount = data?.assignments.length ?? 0;
  // offers this chauffeur skipped (kept for this session only)
  const [skipped, setSkipped] = useState<string[]>([]);
  const offers = (data?.offers ?? []).filter((o) => !skipped.includes(o.id));
  const offerKey = offers.map((o) => o.id).join(",");
  const seenOffers = useRef("");
  // ring once when a new offer shows up
  useEffect(() => {
    const seen = seenOffers.current.split(",");
    if (offerKey && offerKey.split(",").some((id) => !seen.includes(id)) && document.visibilityState === "visible") play("ride");
    seenOffers.current = offerKey;
  }, [offerKey]);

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
          <Icon name="car" size={22} className="shrink-0" />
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
              <p className="text-sm text-muted">Go active so the team can assign you rides. Best-rated active chauffeurs get priority.</p>
            </div>
            <PlaceInput value={area} onChange={setArea} cityId={cityId} allowCreate={false} online={false} placeholder="Your current area, e.g. Olaya" dot="pickup" />
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <button disabled={pending || !area} onClick={() => online(area)} className={btn("primary", "lg")}>
                {pending ? <Spinner /> : "●"} {changing ? "Update area" : "Go active"}
              </button>
              <button type="button" onClick={locateOnce} disabled={locating} className={btn("secondary", "lg")}>
                <Icon name="locate" size={18} /> {locating ? "Locating…" : "Use my location once"}
              </button>
              {changing && <button onClick={() => setChanging(false)} className={btn("ghost", "lg")}>Cancel</button>}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-xs text-muted">
          <span className="flex items-center gap-1.5"><Icon name="car" size={14} className="shrink-0" /> {car}</span>
          {routes.length > 0 ? <span className="flex items-start gap-1.5"><Icon name="route" size={14} className="mt-0.5 shrink-0" /> {routes.join(" | ")}</span> : <Link href="/driver/routes" className="text-brand-700 underline">Add your routes</Link>}
        </div>
      </Card>

      {msg?.error && <Alert>{msg.error}</Alert>}

      {data && !data.adminMode && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Ride offers {offers.length ? <span className="text-muted">({offers.length})</span> : null}</h2>
            <span className="flex items-center gap-1.5 text-xs text-muted"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Live</span>
          </div>
          {availability === "OFFLINE" ? (
            <p className="rounded-2xl border border-dashed border-line bg-white/60 px-4 py-6 text-center text-sm text-muted">Go active to see ride offers for your car type.</p>
          ) : offers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-white/60 px-4 py-6 text-center text-sm text-muted">No offers right now. New rides for your car type appear here with their fare.</p>
          ) : (
            <ul className="space-y-3">
              {offers.map((it) => (
                <OfferItem key={it.id} it={it} onSkip={() => setSkipped((s) => [...s, it.id])} onDone={refresh} />
              ))}
            </ul>
          )}
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">New ride assignments</h2>
          <span className="flex items-center gap-1.5 text-xs text-muted"><span className="size-1.5 animate-pulse rounded-full bg-emerald-500" /> Live</span>
        </div>
        {!data ? null : data.assignments.length === 0 ? (
          <EmptyState title="No new assignments" icon={<Icon name="route" size={30} />}>
            The team assigns bookings to active chauffeurs. Keep this page open. You&apos;ll hear a ring and get a popup when a ride is assigned (turn sound on with the speaker button).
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
          <ul className="space-y-3">
            {data.upcoming.map((r) => (
              <li key={r.id}>
                <UpcomingCard it={r} />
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
  const [pending, start] = useTransition();

  const respond = (accept: boolean, reason = "") =>
    new Promise<void>((resolve) =>
      start(async () => {
        const r = await respondAssignment(it.id, accept, reason);
        if (r?.error) toast.error(r.error);
        else if (accept) toast({ title: "Ride accepted", body: "Head to the pickup on time.", tone: "success" });
        else toast({ title: "Ride declined", tone: "info", sound: "tap" });
        if (r?.ok && accept) router.push(`/driver/ride/${it.id}`);
        else onDone();
        resolve();
      }),
    );

  async function decline(reason: string) {
    const ok = await confirmSheet({ title: "Decline this ride?", body: reason ? `Reason: ${reason}` : "The team will assign it to another chauffeur.", confirmLabel: "Decline", tone: "danger" });
    if (ok) respond(false, reason);
  }

  return <OfferCard it={it} pending={pending} onAccept={() => respond(true)} onDecline={decline} />;
}

/** An open offer (admin mode off): slide to accept; the other offers stay on screen. */
function OfferItem({ it, onSkip, onDone }: { it: Item; onSkip: () => void; onDone: () => void }) {
  const [pending, start] = useTransition();
  const accept = () =>
    new Promise<void>((resolve) =>
      start(async () => {
        const r = await acceptOffer(it.id);
        if (r?.error) toast.error(r.error);
        else toast({ title: "Ride accepted", body: "It's in your upcoming rides. Your other offers are still here.", tone: "success" });
        onDone();
        resolve();
      }),
    );
  return <OfferCard it={it} pending={pending} onAccept={accept} onDecline={onSkip} quickDecline="Skip" />;
}

/** Accepted ride on the home screen: "On the way" tells the passenger and opens the ride. */
function UpcomingCard({ it }: { it: Item }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <StartTripCard
      ride={{ scheduledAt: it.scheduledAt, tripType: it.tripType, km: it.km, minutes: it.minutes, fare: it.fare, stops: it.stops, phone: it.passenger.phone ?? null }}
      pending={pending}
      onStart={() =>
        start(async () => {
          const r = await driverOnTheWay(it.id);
          if (r?.error) toast.error(r.error);
          else {
            toast({ title: "You're on the way", body: "The passenger has been told.", tone: "success", sound: "pop" });
            router.push(`/driver/ride/${it.id}`);
          }
        })
      }
    />
  );
}
