/** The files that `sawhorse ship` puts on a server. */

export interface Live {
  name: string;
  /** `https://shop.example`. With a `port`, the project is reached there and our proxy isn't used. */
  address: string;
  port?: string | undefined;
  /** What the project reads there. */
  settings: Readonly<Record<string, string>>;
  /** A folder for files of its own, if it names one. */
  files?: string | undefined;
}

const POSTGRES = "postgres:18-alpine";
const NIGHTLY =
  "while :; do pg_dump -Fc -h db -U postgres project > /save/new && mv /save/new /save/$(date +%a).dump; sleep 86400; done";

const restart = "unless-stopped";

/** A PostgreSQL, and what saves its data each night. */
function dataOf(name: string) {
  const db = {
    image: POSTGRES,
    restart,
    environment: { POSTGRES_PASSWORD: "${PASSWORD}", POSTGRES_DB: "project" },
    volumes: ["data:/var/lib/postgresql"],
    healthcheck: { test: "pg_isready -U postgres -d project", interval: "2s", retries: 60 },
  };
  const save = {
    image: POSTGRES,
    restart,
    entrypoint: ["sh", "-c", NIGHTLY.replaceAll("$", "$$$$")],
    environment: { PGPASSWORD: "${PASSWORD}" },
    volumes: ["./save:/save"],
    depends_on: { [name]: { condition: "service_healthy" } },
  };
  return { db, save };
}

/** The project, its PostgreSQL unless it has one elsewhere, and a copy of the data each night, seven of them. */
export function composeOf({ name, address, port, settings, files }: Live): string {
  const own = !settings["DATABASE_URL"];
  // In this file `$` begins a word that Docker fills in. In a setting it is just a letter.
  const plain = Object.entries(settings).map(([key, value]) => [
    key,
    value.replaceAll("$", "$$$$"),
  ]);
  const project = {
    image: `${name}:\${VERSION}`,
    build: "./dist",
    container_name: name,
    restart,
    environment: {
      APP_URL: address,
      ...Object.fromEntries(plain),
      ...(own && { DATABASE_URL: "postgres://postgres:${PASSWORD}@db/project" }),
      PORT: "3000",
    },
    networks: ["default", "door"],
    ...(port && { ports: [`127.0.0.1:${port}:3000`] }),
    ...(files && { volumes: [`./files:${files}`] }),
    ...(own && { depends_on: { db: { condition: "service_healthy" } } }),
  };
  return JSON.stringify(
    {
      name,
      services: { [name]: project, ...(own && dataOf(name)) },
      networks: { door: { external: true, name: "door" } },
      ...(own && { volumes: { data: {} } }),
    },
    null,
    2,
  );
}

/** The proxy in front of all projects on a server. It fetches the certificates, and while a project restarts it lets people wait instead of failing. */
export const DOOR = JSON.stringify({
  name: "door",
  services: {
    door: {
      image: "caddy:2-alpine",
      container_name: "door",
      restart,
      ports: ["80:80", "443:443", "443:443/udp"],
      volumes: ["./sites:/etc/caddy/sites", "./Caddyfile:/etc/caddy/Caddyfile", "data:/data"],
      networks: ["door"],
    },
  },
  networks: { door: { external: true, name: "door" } },
  volumes: { data: {} },
});
export const siteOf = ({ name, address }: Live): string =>
  `${address.replace(/^https:\/\//, "")} {\n\treverse_proxy ${name}:3000 {\n\t\tlb_try_duration 30s\n\t}\n}\n`;

/** `up.sh`, which runs on the server in the folder of the project. `$1` is the new version, or `back` for the one before. With `yes` it also changes tables in ways that can't be taken back, after a copy of the data. */
export const SCRIPT = `set -eu
cd "$(dirname "$0")"
name=$(basename "$PWD")
say() { echo "  $1"; }
docker compose version > /dev/null 2>&1 || { say "Docker is missing there. As its administrator: curl -fsSL https://get.docker.com | sh"; exit 1; }
[ -s password ] || (umask 077; od -An -tx1 -N24 /dev/urandom | tr -d ' \\n' > password)
mkdir -p save; chmod 700 save
PASSWORD=$(cat password); before=$(cat version 2> /dev/null || true); VERSION=$1
if [ "$1" = back ]; then
  VERSION=$(docker images "$name" --format '{{.Tag}}' | sort -r | awk -v now="$before" '$0 < now' | head -1)
  [ -n "$VERSION" ] || { say "There is no version before this one."; exit 1; }
fi
export PASSWORD VERSION
docker network inspect door > /dev/null 2>&1 || docker network create door > /dev/null
if [ -f site ]; then
  mkdir -p ../door/sites; mv site "../door/sites/$name"; mv door.json ../door/compose.yaml
  echo 'import sites/*' > ../door/Caddyfile
  (cd ../door && docker compose up -d --quiet-pull 2> log) || { tail -2 ../door/log; say "Something else has port 80 or 443 there. Put PORT=4000 into .env.live, and lead that one to http://127.0.0.1:4000."; exit 1; }
fi
if [ -d files ]; then docker run --rm -v "$PWD/files:/files" ${POSTGRES} chown 1000:1000 /files; fi
[ "$1" = back ] || docker compose build -q "$name" 2> log || { tail -12 log; say "It can't be built there, see above. What ran before goes on."; exit 1; }
if [ "\${2:-}" = yes ]; then
  docker compose exec -T save sh -c 'pg_dump -Fc -h db -U postgres project > /save/before.dump' 2> log || true
  docker compose run --rm -T "$name" node server.js migrate --yes 2>> log || { tail -4 log; say "Nothing was changed."; exit 1; }
fi
if ! docker compose up -d --wait --wait-timeout 90 --quiet-pull 2> log; then
  docker logs --tail 40 "$name" 2>&1 | awk 'NF && length < 400 && !said[$0]++' | tail -12; docker inspect "$name" > /dev/null 2>&1 || tail -4 log
  ! docker logs "$name" 2>&1 | grep -q "changes for good" || say "With ship --yes it happens, after a copy of the data."
  if [ -n "$before" ]; then VERSION=$before docker compose up -d --wait 2> log; say "It doesn't start, see above. What ran before goes on."
  else say "It doesn't start, see above."; fi
  [ "$1" = back ] || docker rmi -f "$name:$1" > /dev/null
  exit 1
fi
echo "$VERSION" > version; [ "$1" != back ] || say "Back to the version of $VERSION."
[ ! -f "../door/sites/$name" ] || docker exec door caddy reload --config /etc/caddy/Caddyfile 2> log || { cat log; exit 1; }
docker images "$name" --format '{{.Tag}}' | sort -r | tail -n +4 | while read -r old; do docker rmi "$name:$old" > /dev/null; done
`;
