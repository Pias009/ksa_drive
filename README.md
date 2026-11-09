# On the go: ride sharing for Saudi Arabia

Passengers book a trip (pickup + up to 5 destinations with break times) and set a fare inside the admin-controlled range.

- **Booking time:** normal trips at least **1 hour** before pickup; **inside Riyadh, district to district** (pickup and drop-off chosen from the list of Riyadh districts) from **10 / 20 / 30 minutes** ahead. Both limits are editable in Admin → Booking rules.
- **Admin assigns drivers:** every booking lands in Admin → Bookings. The admin sees which drivers are active and picks one (list sorted: active first, then **best rating first**). The driver accepts or declines; if they don't answer in time the booking returns to the queue.
- After the driver accepts, phone numbers are shared. At pickup the passenger gets a 4-digit code that the driver enters to start the ride.
- **Rating is required:** after a completed ride the passenger must rate it before booking again. Stars and reviews show on the driver's profile and drive assignment priority.

No live GPS: distances come from stored place coordinates.

## Run it

```bash
npm install            # also generates the Prisma client
npx prisma migrate dev # creates prisma/dev.db (SQLite)
npx prisma db seed     # 10 cities, ~120 places, demo users
npm run dev            # http://localhost:3000
```

Demo accounts (password login):

| Role | Email | Password |
|---|---|---|
| Super admin | admin@onthego.sa | admin12345 |
| Passenger | passenger@onthego.sa | password123 |
| Driver (Riyadh, ★4.8, route Olaya → KAFD) | driver@onthego.sa | password123 |
| Driver (female, SUV, ★4.9) | noura@onthego.sa | password123 |
| Driver (Economy, ★4.2) | saad@onthego.sa | password123 |
| Driver (pending verification) | omar@onthego.sa | password123 |

`npm run db:reset` wipes and reseeds the database. `npm run db:studio` opens a DB browser.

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
