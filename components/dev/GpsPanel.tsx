"use client";

import { useState } from "react";
import { Badge, Card } from "@/components/ui";
import { usePoll } from "@/components/usePoll";
import type { GpsReport, GpsRow } from "@/lib/dev-gps";
import { ROUGH_GPS_M, type GpsState } from "@/lib/gps-status";
import { cn } from "@/lib/utils";

const OK = "bg-emerald-100 text-emerald-900";
const WARN = "bg-amber-100 text-amber-900";
const BAD = "bg-rose-100 text-rose-900";

const STATES: Record<GpsState, { label: string; tone: string; help: string }> = {
  WORKING: { label: "Working", tone: OK, help: "Reporting on time." },
  LATE: { label: "Late", tone: WARN, help: "Missed a few reports. Often a weak connection." },
  LOST: { label: "Stopped", tone: BAD, help: "No reports. The app or page is probably closed, or the phone is offline." },
  NEVER: { label: "Never reported", tone: BAD, help: "Active, but no position has ever arrived." },
  BLOCKED: { label: "Blocked", tone: BAD, help: "The chauffeur must allow location for goti on the phone." },
  NO_ANSWER: { label: "Waiting for the phone", tone: WARN, help: "No position yet. The question to allow location may still be open on the phone." },
  NO_SIGNAL: { label: "No GPS signal", tone: WARN, help: "The phone can't get a position right now." },
  GPS_OFF: { label: "GPS is off", tone: BAD, help: "The chauffeur must turn on location on the phone." },
  UNSUPPORTED: { label: "Not supported", tone: BAD, help: "This browser can't read a location." },
};

const EVERY = [1, 2, 3, 5, 10, 30];

function ago(s: number | null) {
  if (s === null) return "–";
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", value > 0 && tone)}>{value}</p>
    </Card>
  );
}

function Row({ r }: { r: GpsRow }) {
  const s = STATES[r.state];
  return (
    <tr className="border-t border-line align-top">
      <td className="px-4 py-3">
        <p className="font-medium">{r.name}</p>
        <p className="text-xs text-muted">{[r.plate, r.phone].filter(Boolean).join(" · ") || "–"}</p>
      </td>
      <td className="px-4 py-3">
        <Badge className={s.tone}>{s.label}</Badge>
        <p className="mt-1 max-w-64 text-xs text-muted">{s.help}{r.problemAge !== null && ` Reported ${ago(r.problemAge)}.`}</p>
      </td>
      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{ago(r.age)}</td>
      <td className="whitespace-nowrap px-4 py-3 tabular-nums">
        {r.accuracy === null ? "–" : `±${r.accuracy} m`}
        {r.accuracy !== null && r.accuracy > ROUGH_GPS_M && <span className="block text-xs text-amber-800">Rough area only</span>}
      </td>
      <td className="whitespace-nowrap px-4 py-3">{r.source === "app" ? "Mobile app" : r.source === "web" ? "Website" : "–"}</td>
      <td className="whitespace-nowrap px-4 py-3">{r.onTrip ? "On a trip" : "Free"}</td>
      <td className="whitespace-nowrap px-4 py-3">
        {r.lat !== null && r.lng !== null ? (
          <a href={`https://www.google.com/maps?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline underline-offset-2">
            Open map<span className="sr-only"> for {r.name}</span>
          </a>
        ) : "–"}
      </td>
    </tr>
  );
}

/** Live GPS health of the active chauffeurs. Only this list is refreshed, not the whole page. */
export function GpsPanel({ initial }: { initial: GpsReport }) {
  const [every, setEvery] = useState(3);
  const { data, error } = usePoll<GpsReport>("/api/dev/gps", every * 1000);
  const g = data ?? initial;
  const working = g.rows.filter((r) => r.state === "WORKING").length;
  const waiting = g.rows.filter((r) => ["LATE", "NO_SIGNAL", "NO_ANSWER"].includes(r.state)).length;
  return (
    <section aria-labelledby="gps-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="gps-title" className="text-lg font-semibold">Live GPS</h2>
          <p className="text-sm text-muted">Active chauffeurs, problems first. Each phone should report every {g.everySec} s.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          Refresh every
          <select value={every} onChange={(e) => setEvery(Number(e.target.value))} className="h-10 rounded-xl border border-line bg-white px-2">
            {EVERY.map((s) => <option key={s} value={s}>{s} s</option>)}
          </select>
        </label>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Working" value={working} tone="text-emerald-700" />
        <Stat label="Late or waiting" value={waiting} tone="text-amber-700" />
        <Stat label="Not working" value={g.rows.length - working - waiting} tone="text-rose-700" />
        <Stat label="Offline chauffeurs" value={g.offline} />
      </div>
      <Card className="overflow-x-auto">
        {g.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">No chauffeur is active now. Phones report only while a chauffeur is active or on a trip.</p>
        ) : (
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>{["Chauffeur", "GPS", "Last position", "Accuracy", "Sent from", "Trip", "Place"].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>{g.rows.map((r) => <Row key={r.id} r={r} />)}</tbody>
          </table>
        )}
      </Card>
      <p className={cn("mt-2 text-xs", error ? "text-rose-700" : "text-muted")}>
        {error ? `Can't refresh: ${error}` : `Database answered in ${g.dbMs} ms.`}
      </p>
    </section>
  );
}
