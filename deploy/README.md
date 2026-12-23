# Put goti on a VPS

Needs: an Ubuntu VPS (2 GB RAM or more, ideally in or near the Gulf) and control of the domain's DNS.

## 1. Prepare the VPS

```bash
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

Copy the project to the VPS (from your computer):

```bash
rsync -a --exclude node_modules --exclude .next --exclude .env --exclude backups --exclude uploads --exclude mobile ./ root@SERVER_IP:/opt/goti/
```

On the VPS:

```bash
cd /opt/goti
cp deploy/env.example .env && chmod 600 .env
nano .env            # fill in the three values
docker compose build
```

## 2. Copy the old data from MongoDB

In Atlas → Network Access, allow the VPS IP address. Then:

```bash
read -rs MONGO_URL && export MONGO_URL     # paste the Atlas connection string, press Enter
docker compose run --rm -e MONGO_URL app sh -c "npx prisma migrate deploy && npm run db:from-mongo"
```

MongoDB is only read. Every record is also saved to a JSON file in the `backups` volume.
Copy it to a safe place: `docker compose cp app:/app/backups ./mongo-export` (after step 3).
It holds personal data and password hashes.

## 3. Go live

Point the domain's A record at the VPS IP, then:

```bash
docker compose up -d
docker compose logs -f app caddy
```

Caddy gets the HTTPS certificate by itself once the domain points to the server.

Anything done on the old site after step 2 is not in the VPS database. So when you switch the domain,
copy once more just before: the step 2 command with `npm run db:from-mongo -- --fresh`.
`--fresh` empties the VPS database first, so never run it after people start using the VPS.

Keep Atlas until the VPS has run well for a few weeks.

## Daily backup

```bash
(crontab -l 2>/dev/null; echo "15 3 * * * /opt/goti/deploy/backup.sh") | crontab -
```

## Updating

Copy the new code with the same rsync command, then `docker compose up -d --build`.
