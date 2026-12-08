import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import pg from "pg";
import type { Counts } from "./plan";

/** PostgreSQL dasturlari: PG_BIN (masalan Windows'da "C:/Program Files/PostgreSQL/18/bin") yoki PATH */
export const bin = (name: string) =>
  process.env.PG_BIN ? path.join(process.env.PG_BIN, name) : name;

/**
 * Dasturni ishga tushirish. Chiqishi (stdout/stderr) logga YOZILMAYDI — faqat xato bo'lsa oxirgi
 * qatorlar xato matniga qo'shiladi (keyin sanitizeError orqali tozalanadi).
 */
export function run(cmd: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    // pg_ctl serverni fon jarayoni sifatida qoldiradi: Windows'da u stderr'ni meros oladi va quvur
    // yopilmaydi — shuning uchun pg_ctl uchun chiqish butunlay o'chiq (server logi -l faylida)
    const daemon = cmd === "pg_ctl";
    const child = spawn(bin(cmd), args, {
      env: { ...process.env, ...env },
      stdio: ["ignore", "ignore", daemon ? "ignore" : "pipe"],
    });
    let err = "";
    child.stderr?.on("data", (d: Buffer) => {
      err = (err + d.toString()).slice(-2000);
    });
    child.on("error", reject);
    child.on(daemon ? "exit" : "close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `${cmd} ${code}-kod bilan tugadi: ${err.trim().split("\n").slice(-3).join(" ")}`,
            ),
          ),
    );
  });
}

/** Har jadvaldagi qatorlar soni (public sxema) */
export async function tableCounts(client: pg.Client): Promise<Counts> {
  const { rows } = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  const out: Counts = {};
  for (const { table_name } of rows) {
    const r = await client.query<{ n: string }>(
      `SELECT count(*)::bigint AS n FROM public.${pg.escapeIdentifier(table_name)}`,
    );
    out[table_name] = Number(r.rows[0].n);
  }
  return out;
}

/**
 * Izchil nusxa: REPEATABLE READ tranzaksiyasida snapshot eksport qilinadi, pg_dump shu snapshot bilan
 * ishlaydi va qator sonlari ham shu tranzaksiyada sanaladi — dump va sonlar aynan bir holatga tegishli.
 */
export async function dumpWithCounts(
  databaseUrl: string,
  file: string,
): Promise<{ counts: Counts; serverVersion: string }> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snap = await client.query<{ s: string }>("SELECT pg_export_snapshot() AS s");
    // SHOW natijasining ustuni "server_version" deb ataladi (alias berib bo'lmaydi) — current_setting bilan
    const ver = await client.query<{ v: string }>("SELECT current_setting('server_version') AS v");
    await run(
      "pg_dump",
      [
        "--format=custom",
        "--no-owner",
        "--no-acl",
        `--snapshot=${snap.rows[0].s}`,
        `--file=${file}`,
        // Ulanish satri argument emas, muhit orqali (jarayonlar ro'yxatida ko'rinmasligi uchun)
      ],
      pgEnv(databaseUrl),
    );
    const counts = await tableCounts(client);
    await client.query("COMMIT");
    return { counts, serverVersion: ver.rows[0].v };
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** postgres://user:pass@host:port/db → PGHOST, PGPORT, ... (sslmode ham) */
export function pgEnv(url: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  const env: NodeJS.ProcessEnv = {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")),
  };
  const ssl = u.searchParams.get("sslmode");
  if (ssl) env.PGSSLMODE = ssl;
  return env;
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });

/**
 * Vaqtinchalik bo'sh PostgreSQL klasteri (faqat 127.0.0.1, ish tugagach to'xtatiladi):
 * dumpni shu yerga tiklab, jadval/qator sonlarini solishtiramiz.
 */
export async function withTempCluster<T>(dir: string, fn: (url: string) => Promise<T>): Promise<T> {
  const data = path.join(dir, "pgdata");
  const port = await freePort();
  await run("initdb", [
    "-D",
    data,
    "-U",
    "postgres",
    "-A",
    "trust",
    "-E",
    "UTF8",
    "--no-sync",
    "--no-instructions",
  ]);
  await run("pg_ctl", [
    "-D",
    data,
    "-o",
    `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off`,
    "-l",
    path.join(dir, "pg.log"),
    "-w",
    "start",
  ]);
  try {
    const admin = new pg.Client({
      host: "127.0.0.1",
      port,
      user: "postgres",
      database: "postgres",
    });
    await admin.connect();
    await admin.query("CREATE DATABASE tiklash");
    await admin.end();
    return await fn(`postgresql://postgres@127.0.0.1:${port}/tiklash`);
  } finally {
    await run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]).catch(() => undefined);
  }
}

/** Dumpni bo'sh bazaga tiklash va sonlarni sanash */
export async function restoreAndCount(dumpFile: string, url: string): Promise<Counts> {
  await run("pg_restore", [
    "--no-owner",
    "--no-acl",
    "--exit-on-error",
    `--dbname=${url}`,
    dumpFile,
  ]);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await tableCounts(client);
  } finally {
    await client.end();
  }
}
