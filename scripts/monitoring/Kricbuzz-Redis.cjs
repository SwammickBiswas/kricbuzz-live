"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const dir = [process.cwd(), __dirname]
  .flatMap((d) =>
    ["services/monitoring", "monitoring", "."].map((k) => path.resolve(d, k)),
  )
  .find((d) => fs.existsSync(path.join(d, "grafana.yml")));
const secret = path.join(os.homedir(), ".kricbuzz", "grafana-password.txt");
const yaml = `services:
  kb-redis:
    image: oliver006/redis_exporter:v1.74.0
    restart: unless-stopped
    environment:
      REDIS_ADDR: "redis://redis:6379"
    networks: [default, app]
`;
function update(src, remove = false) {
  const header = src.match(/^scrape_configs:\r?\n/)?.[0];
  if (!header || !src.includes("job_name: matches"))
    throw Error("Unexpected prometheus.yml. No changes made.");
  const block = [
    "  - job_name: kb-redis",
    "    scrape_interval: 15s",
    "    scrape_timeout: 10s",
    "    static_configs:",
    '      - targets: ["kb-redis:9121"]',
    "",
  ].join(header.includes("\r") ? "\r\n" : "\n");
  const clean = src.replace(block, "");
  if (clean.includes("kb-redis"))
    throw Error("Conflicting Redis job. Preserved prometheus.yml.");
  return remove
    ? clean
    : src.includes(block)
      ? src
      : header + block + src.slice(header.length);
}
const job = '{job="kb-redis"}',
  metric = (name) => "redis_" + name + job;
const rate = (name) => "rate(" + metric(name + "_total") + "[5m])";
const hits = rate("keyspace_hits"),
  misses = rate("keyspace_misses");
const ds = { type: "prometheus", uid: "kbprom" };
function dashboard() {
  const panels = [];
  function add(title, unit, queries, w = 12, stat = false) {
    const i = panels.length;
    const defaults = { unit, min: 0, noValue: "No samples" };
    if (i < 2)
      defaults.mappings = [
        {
          type: "value",
          options: {
            0: { text: "DOWN", color: "red" },
            1: { text: "UP", color: "green" },
          },
        },
      ];
    if (unit === "percent") {
      defaults.max = 100;
      defaults.noValue = "No lookups";
    }
    if (!stat)
      defaults.custom = { fillOpacity: 12, lineWidth: 2, spanNulls: false };
    panels.push({
      id: i + 1,
      title,
      type: stat ? "stat" : "timeseries",
      datasource: ds,
      gridPos: stat
        ? { x: i * w, y: 0, w, h: 4 }
        : {
            x: ((i - 6) % 2) * 12,
            y: 4 + Math.floor((i - 6) / 2) * 8,
            w,
            h: 8,
          },
      targets: Object.entries(queries).map(([legendFormat, expr], n) => ({
        refId: String.fromCharCode(65 + n),
        legendFormat,
        expr,
        datasource: ds,
        instant: stat,
        range: !stat,
      })),
      fieldConfig: { defaults, overrides: [] },
      options: stat
        ? {
            graphMode: "none",
            colorMode: "value",
            reduceOptions: {
              calcs: ["lastNotNull"],
              values: false,
              fields: "",
            },
          }
        : {
            legend: {
              showLegend: true,
              placement: "bottom",
              displayMode: "list",
            },
            tooltip: { mode: "multi" },
          },
    });
  }
  const keys =
    "sum(" + metric("db_keys") + ") or (0 * sum(" + metric("up") + " == 1))";
  for (const [title, unit, expr] of [
    ["Exporter", "short", "up" + job],
    ["Redis", "short", metric("up")],
    ["Used memory", "bytes", metric("memory_used_bytes")],
    ["Clients", "short", metric("connected_clients")],
    ["Stored keys", "short", keys],
    ["Uptime", "s", metric("uptime_in_seconds")],
  ])
    add(title, unit, { [title]: expr }, 4, true);
  add("Memory", "bytes", {
    Used: metric("memory_used_bytes"),
    Resident: metric("memory_used_rss_bytes"),
  });
  add("Clients", "short", {
    Connected: metric("connected_clients"),
    Blocked: metric("blocked_clients"),
  });
  add("Keyspace hit ratio · 5 min", "percent", {
    Hits: "100 * " + hits + " / ((" + hits + " + " + misses + ") > 0)",
  });
  add("Commands per second · 5 min", "ops", {
    Commands: rate("commands_processed"),
  });
  add("Keys removed per second · 5 min", "short", {
    Expired: rate("expired_keys"),
    Evicted: rate("evicted_keys"),
  });
  add("Network · 5 min", "Bps", {
    Received: rate("net_input_bytes"),
    Sent: rate("net_output_bytes"),
  });
  add("Stored keys by database", "short", { "{{db}}": metric("db_keys") });
  add("Key lookups per second · 5 min", "ops", { Hits: hits, Misses: misses });
  return {
    uid: "kb-redis",
    title: "Kricbuzz · Redis",
    schemaVersion: 39,
    refresh: "15s",
    time: { from: "now-30m", to: "now" },
    panels,
  };
}
function compose(...args) {
  const files = [
    "compose.yml",
    "grafana.yml",
    "ws.yml",
    "kafka.yml",
    "redis.yml",
  ].filter((f) => fs.existsSync(path.join(dir, f)));
  execFileSync(
    "docker",
    [
      "compose",
      "-p",
      "kricbuzz-monitor",
      ...files.flatMap((f) => ["-f", f]),
      ...args,
    ],
    {
      cwd: dir,
      env: { ...process.env, KB_PASSWORD_FILE: secret.replaceAll("\\", "/") },
      stdio: "inherit",
    },
  );
}
function apply(old, next) {
  if (old === next) return;
  const file = path.join(dir, "prometheus.yml");
  const validate = () =>
    compose(
      "exec",
      "-T",
      "prometheus",
      "/bin/promtool",
      "check",
      "config",
      "/etc/prometheus/prometheus.yml",
    );
  validate();
  if (fs.readFileSync(file, "utf8") !== old)
    throw Error("Prometheus configuration changed. Retry.");
  const backup = file + "." + Date.now() + ".bak";
  fs.writeFileSync(backup, old, { flag: "wx" });
  console.log("Backup", backup);
  try {
    fs.writeFileSync(file, next);
    validate();
    compose("restart", "prometheus");
  } catch (e) {
    fs.writeFileSync(file, old);
    compose("restart", "prometheus");
    throw e;
  }
}
async function api(route, body) {
  const auth = Buffer.from(
    "admin:" + fs.readFileSync(secret, "utf8").trim(),
  ).toString("base64");
  const r = await fetch("http://127.0.0.1:3001/api/" + route, {
    headers: {
      Authorization: "Basic " + auth,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (r.status === 404 && route.startsWith("dashboards/uid/")) return null;
  if (!r.ok)
    throw Error("Grafana HTTP " + r.status + " for " + route.split("?")[0]);
  return r.json();
}
async function main() {
  if (!dir) throw Error("Run from kricbuzz-live after installing Grafana.");
  const action = process.argv[2] || "start";
  if (!["start", "prepare", "check", "stop"].includes(action))
    throw Error("Use start, prepare, check or stop");
  const file = path.join(dir, "redis.yml");
  if (action !== "check") {
    const old = fs.readFileSync(path.join(dir, "prometheus.yml"), "utf8"),
      next = update(old, action === "stop");
    if (!fs.existsSync(file)) fs.writeFileSync(file, yaml, { flag: "wx" });
    if (fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== yaml)
      throw Error("Existing redis.yml differs. Preserved.");
    compose("config", "--quiet");
    if (action === "prepare") return;
    if (action === "stop") {
      apply(old, next);
      return compose("stop", "kb-redis");
    }
    const parent = await api("dashboards/uid/kricbuzz-matches");
    if (!parent) throw Error("Matches dashboard missing.");
    compose("up", "-d", "--no-deps", "kb-redis");
    apply(old, next);
    if (!(await api("dashboards/uid/kb-redis")))
      await api("dashboards/db", {
        dashboard: dashboard(),
        folderUid: parent.meta.folderUid,
        overwrite: false,
      });
  }
  const board = await api("dashboards/uid/kb-redis");
  if (!board) throw Error("Redis dashboard missing.");
  console.log("http://localhost:3001" + board.meta.url);
  const names = [
    "up",
    "redis_up",
    "redis_connected_clients",
    "redis_memory_used_bytes",
    "redis_commands_processed_total",
    "redis_keyspace_hits_total",
    "redis_keyspace_misses_total",
    "redis_net_input_bytes_total",
    "redis_net_output_bytes_total",
    "redis_expired_keys_total",
    "redis_evicted_keys_total",
    "redis_uptime_in_seconds",
    "redis_blocked_clients",
    "redis_memory_used_rss_bytes",
  ];
  const expr = '{job="kb-redis",__name__=~"' + names.join("|") + '"}';
  let detail;
  for (let i = 0; i < 24; i++) {
    try {
      const result = await api(
        "datasources/proxy/uid/kbprom/api/v1/query?query=" +
          encodeURIComponent(expr),
      );
      const m = Object.fromEntries(
        result.data.result.map((r) => [r.metric.__name__, Number(r.value[1])]),
      );
      const missing = names.filter((k) => !Number.isFinite(m[k]));
      detail = {
        scrape: m.up,
        redis: m.redis_up,
        clients: m.redis_connected_clients,
        memoryBytes: m.redis_memory_used_bytes,
        missing,
      };
      if (m.up === 1 && m.redis_up === 1 && !missing.length)
        return console.log("PASS Redis", detail);
    } catch (e) {
      detail = e.message;
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.error("Incomplete Redis check", detail);
  compose("logs", "--tail", "15", "kb-redis");
  process.exitCode = 1;
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { dashboard, update, yaml };
