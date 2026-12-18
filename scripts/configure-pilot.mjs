import { writeFileSync } from "node:fs";

const [account, database, sha] = process.argv.slice(2);
if (!/^[a-f0-9]{32}$/.test(account ?? "") ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(database ?? "") ||
    !/^[a-f0-9]{40}$/.test(sha ?? "") ||
    database === "00000000-0000-0000-0000-000000000000") {
  throw new Error("Usage: node scripts/configure-pilot.mjs ACCOUNT_ID PILOT_D1_ID GIT_SHA");
}

const config = {
  name: "sistema-control-finansas-piloto",
  account_id: account,
  main: "src/worker.ts",
  compatibility_date: "2025-04-01",
  compatibility_flags: ["nodejs_compat"],
  durable_objects: { bindings: [{ name: "PASSWORD_EXECUTOR", class_name: "PasswordExecutor" }] },
  migrations: [{ tag: "password-executor-v1", new_sqlite_classes: ["PasswordExecutor"] }],
  workers_dev: true,
  preview_urls: false,
  assets: { directory: "./public", run_worker_first: ["/api/*"] },
  vars: { EMAIL_ENABLED: "false", APP_VERSION: sha },
  d1_databases: [{
    binding: "DB",
    database_name: "sistema-control-finansas-piloto",
    database_id: database,
    migrations_dir: "migrations",
  }],
};

writeFileSync("wrangler.pilot.local.json", JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
console.log("Configuración local del piloto preparada. No se crearon recursos remotos.");
