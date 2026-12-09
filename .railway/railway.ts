import { defineRailway, github, postgres, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const toshbekovschool = github("oturayev297-droid/toshbekovschool", {
    branch: "main",
    checkSuites: false,
  });

  const Postgres = postgres("Postgres", {
    region: "sfo",
    volume: { allowOnlineResize: true, region: "sfo", sizeMB: 5000 },
  });
  Postgres.deploy = { multiRegionConfig: { sfo: { numReplicas: 1 } } };
  Postgres.networking = { privateNetworkEndpoint: "postgres" };
  const postgresVolume = volume("postgres-volume", {
    alerts: { usage: { "100": {}, "80": {}, "95": {} } },
    allowOnlineResize: true,
    region: "sfo",
    sizeMB: 5000,
  });
  // backup: dashboard'da sozlangan (Dockerfile + cron) — jonli sozlama aynan saqlanadi
  const backup = service("backup", {
    source: toshbekovschool,
    build: {
      buildEnvironment: "V3",
      builder: "DOCKERFILE",
      dockerfilePath: "apps/backup/Dockerfile",
      watchPatterns: ["apps/backup/**", "packages/shared/**", "pnpm-lock.yaml"],
    },
    replicas: { sfo: 1 },
    deploy: { cronSchedule: "0 22 * * *", restartPolicyType: "NEVER" },
  });
  // bot: o'z build/start buyruqlari (dashboard), healthcheck va preDeploy yo'q
  const bot = service("bot", {
    source: toshbekovschool,
    build: {
      buildCommand:
        "pnpm install --frozen-lockfile --prod=false && pnpm --filter @toshbekov/bot build",
      buildEnvironment: "V3",
      builder: "RAILPACK",
      watchPatterns: ["apps/bot/**", "packages/shared/**", "pnpm-lock.yaml"],
    },
    start: "pnpm --filter @toshbekov/bot build && pnpm --filter @toshbekov/bot start",
    deploy: { preDeployCommand: [] },
    replicas: { sfo: 1 },
  });
  const api = service("api", {
    source: toshbekovschool,
    build: {
      buildCommand:
        "pnpm install --frozen-lockfile --prod=false && pnpm --filter @toshbekov/api build",
      buildEnvironment: "V3",
      builder: "RAILPACK",
      watchPatterns: ["apps/api/**", "packages/shared/**", "pnpm-lock.yaml", "railway.json"],
    },
    start: "pnpm --filter @toshbekov/api start",
    healthcheck: "/health",
    healthcheckTimeout: 120,
    preDeploy: "pnpm --filter @toshbekov/api db:migrate",
    replicas: { sfo: 1 },
    deploy: { restartPolicyMaxRetries: 5 },
  });

  return project("toshbekovschool", {
    variables: { managed: false },
    resources: [backup, bot, Postgres, api, postgresVolume],
  });
});
