# goti: ride sharing for Saudi Arabia

Passengers book a trip (pickup + up to 5 destinations with break times) and set a fare inside the admin-controlled range.

- **Booking time:** **inside Riyadh** (malls, centres, landmarks — no district names) and **hourly** at least **2 hours** before pickup; **city to city** at least **1 day** before. All limits are editable in Admin → Booking rules.
- **Admin assigns drivers:** every booking lands in Admin → Bookings. The admin sees which drivers are active and picks one (list sorted: active first, then **best rating first**). The driver accepts or declines; if they don't answer in time the booking returns to the queue.
- After the driver accepts, phone numbers are shared. At pickup the passenger gets a 4-digit code that the driver enters to start the ride.
- **Rating is required:** after a completed ride the passenger must rate it before booking again. Stars and reviews show on the driver's profile and drive assignment priority.

No live GPS: distances come from stored place coordinates.

## Run it

```bash
npm install            # also generates the Prisma client
npx prisma db push     # creates collections + indexes in MongoDB (DATABASE_URL)
npm run db:indexes     # "unique when set" indexes (phone, Google ID, plate)
npm run dev            # http://localhost:3000
```

`npm run db:seed` fills an EMPTY development database with demo cities, places and demo users. Never run it (or
`npm run db:reset`, which wipes everything) against the production database. Demo passwords are not published:
create real admin accounts in Admin → Admin accounts and change any demo password before going live.

## Configuration (.env)

| Key | Purpose |
|---|---|
| `DATABASE_URL` | SQLite file (switch `provider` in `prisma/schema.prisma` to `postgresql` for production) |
| `AUTH_SECRET` | Session signing key. **Change in production.** |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Enables "Continue with Google". Redirect URI: `<APP_URL>/api/auth/google/callback` |
| `APP_URL` | Public URL of the site |

Drop a video at `public/intro.mp4` to replace the animated intro.

### Maps

Uber-style vector maps (MapLibre GL) with free [OpenFreeMap](https://openfreemap.org) tiles: `dark` style for passengers/drivers, `positron` for the admin panel. No API key needed. Road routes for the map come from the public OSRM server (`/api/route`); fares never depend on it.

| Key | Purpose |
|---|---|
| `NEXT_PUBLIC_MAP_STYLE_DARK` / `NEXT_PUBLIC_MAP_STYLE_LIGHT` | Override the map style URLs (e.g. a MapTiler or self-hosted style) |
| `OSRM_URL` | Your own OSRM routing server for production traffic |

Live location uses the browser's GPS and needs HTTPS in production.

## Where things live

- `lib/fare.ts`: fare formula (base + km + extra stops + break minutes, × car type × traffic, + VAT → min/max range)
- `lib/dispatch.ts`: ranks drivers for the admin (active first, best rating, route match, distance) and expires stale bookings/assignments
- `lib/actions/ride.ts`: ride lifecycle: book → (admin assigns) → driver accepts/declines → pickup spot → pickup code → start → complete → required rating
- `lib/riyadh.ts` + `prisma/seed-data.ts` (`RIYADH_DISTRICTS`): the Riyadh district list used for district-to-district trips
- `lib/actions/admin.ts`: everything the admin panel can change (all actions written to the audit log)
- `app/admin/*`: admin panel; `app/driver/*`: driver app; `app/(passenger)/*`: passenger app
- `uploads/`: driver photos and documents (private, served only to admins/owner via `/api/files/...`)

Live updates use polling (3–5 s) plus browser notifications. No websockets or push service needed.
