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
const home = path.join(os.homedir(), ".kricbuzz"),
  pw = path.join(home, "pg-monitor.txt");
const hostFile = pw + ".host";
const sql = `BEGIN;
CREATE ROLE kb_monitor LOGIN PASSWORD 'PASSWORD_HERE' NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE kb_monitor SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE neondb TO kb_monitor;
CREATE SCHEMA kb_metrics;
REVOKE ALL ON SCHEMA kb_metrics FROM PUBLIC;
GRANT USAGE ON SCHEMA kb_metrics TO kb_monitor;
CREATE FUNCTION kb_metrics.snapshot() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $body$
WITH a AS (
 SELECT count(*) AS sessions,
 count(*) FILTER (WHERE state='active') AS active,
 count(*) FILTER (WHERE state='idle') AS idle,
 count(*) FILTER (WHERE state LIKE 'idle in transaction%') AS idle_tx,
 count(*) FILTER (WHERE wait_event_type='Lock') AS waiting,
 count(*) FILTER (WHERE xact_start < now() - interval '30 seconds') AS long_tx,
 count(*) FILTER (WHERE state IS NULL) AS hidden,
 coalesce(max(extract(epoch FROM now()-xact_start)),0) AS oldest_seconds
 FROM pg_stat_activity WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()
)
SELECT to_jsonb(a) || jsonb_build_object('size_bytes',pg_database_size(current_database()),
'commits_total',d.xact_commit,'rollbacks_total',d.xact_rollback,'deadlocks_total',d.deadlocks,
'hits_total',d.blks_hit,'reads_total',d.blks_read)
FROM a CROSS JOIN pg_stat_database d WHERE d.datname=current_database()
$body$;
REVOKE ALL ON FUNCTION kb_metrics.snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kb_metrics.snapshot() TO kb_monitor;
SELECT kb_metrics.snapshot();
COMMIT;
`;
const py = `import json, time, psycopg
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
password=Path('/run/secrets/monitor').read_text().strip()
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path!='/metrics':
   return self.send_error(404)
  start=time.monotonic()
  try:
   with psycopg.connect(host=Path('/run/secrets/pg_host').read_text().strip(),dbname='neondb',user='kb_monitor',password=password,sslmode='verify-full',sslrootcert='/etc/ssl/certs/ca-certificates.crt',connect_timeout=9,autocommit=True,prepare_threshold=None) as conn:
    with conn.transaction():
     conn.execute("SET LOCAL statement_timeout='6s'")
     data=conn.execute('SELECT kb_metrics.snapshot()').fetchone()[0]
   rows=['kb_pg_'+k+' '+str(float(v)) for k,v in data.items()]
   rows.append('kb_pg_up 1')
  except Exception as e:
   print(type(e).__name__,str(e).replace(password,'***')[:240],flush=True)
   rows=['kb_pg_up 0']
  rows.append('kb_pg_probe_seconds '+str(time.monotonic()-start))
  body=('\\n'.join(rows)+'\\n').encode()
  self.send_response(200)
  self.send_header('Content-Type','text/plain; version=0.0.4')
  self.end_headers()
  self.wfile.write(body)
 def log_message(self,*args): pass
HTTPServer(('0.0.0.0',9187),Handler).serve_forever()
`;
const yaml = `services:
  kb-pg:
    build: ./pg-monitor
    restart: unless-stopped
    secrets: [monitor, pg_host]
secrets:
  pg_host:
    file: "\${KB_PG_FILE}.host"
  monitor:
    file: "\${KB_PG_FILE}"
`;
function prepare() {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(pw))
    fs.writeFileSync(
      pw,
      require("node:crypto").randomBytes(32).toString("hex"),
      { flag: "wx", mode: 0o600 },
    );
  const pass = fs.readFileSync(pw, "utf8").trim();
  if (!/^[a-f0-9]{64}$/.test(pass))
    throw Error("Unexpected monitor password file");
  const folder = path.join(dir, "pg-monitor");
  fs.mkdirSync(folder, { recursive: true });
  for (const [f, data] of [
    [path.join(home, "pg-setup.sql"), sql.replace("PASSWORD_HERE", pass)],
    [path.join(folder, "monitor.py"), py],
    [path.join(folder, ".dockerignore"), "*\n!monitor.py\n!Dockerfile\n"],
    [
      path.join(folder, "Dockerfile"),
      `FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir "psycopg[binary]==3.2.9" && test -s /etc/ssl/certs/ca-certificates.crt
COPY monitor.py .
CMD ["python","monitor.py"]
`,
    ],
  ]) {
    if (!fs.existsSync(f))
      fs.writeFileSync(f, data, { flag: "wx", mode: 0o600 });
    if (fs.readFileSync(f, "utf8") !== data)
      throw Error("Preserved different file " + f);
  }
  console.log("Setup SQL (private):", path.join(home, "pg-setup.sql"));
}
function update(src, remove = false) {
  const header = src.match(/^scrape_configs:\r?\n/)?.[0];
  if (!header || !src.includes("job_name: matches"))
    throw Error("Unexpected prometheus.yml. No changes made.");
  const block = [
    "  - job_name: kb-pg",
    "    scrape_interval: 60s",
    "    scrape_timeout: 25s",
    "    static_configs:",
    '      - targets: ["kb-pg:9187"]',
    "",
  ].join(header.includes("\r") ? "\r\n" : "\n");
  const clean = src.replace(block, "");
  if (clean.includes("kb-pg"))
    throw Error("Conflicting PostgreSQL job. Preserved prometheus.yml.");
  return remove
    ? clean
    : src.includes(block)
      ? src
      : header + block + src.slice(header.length);
}
const job = '{job="kb-pg"}',
  metric = (name) => "kb_pg_" + name + job;
const rate = (name) => "rate(" + metric(name + "_total") + "[5m])";
const ds = { type: "prometheus", uid: "kbprom" };
function dashboard() {
  const panels = [];
  function add(title, unit, queries, w = 12, stat = false) {
    const i = panels.length;
    const defaults = {
      unit,
      color: { mode: stat ? "fixed" : "palette-classic", fixedColor: "blue" },
      min: 0,
      noValue: "No samples",
    };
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
      defaults.noValue = "No block activity";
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
  const hits = rate("hits"),
    reads = rate("reads");
  for (const [title, unit, expr] of [
    ["Exporter", "short", "up" + job],
    ["Neon SQL", "short", metric("up")],
    ["Database size", "bytes", metric("size_bytes")],
    ["Sessions", "short", metric("sessions")],
    ["Lock waits", "short", metric("waiting")],
    ["Transactions >30s", "short", metric("long_tx")],
  ])
    add(title, unit, { [title]: expr }, 4, true);
  add("Client sessions", "short", {
    Active: metric("active"),
    Idle: metric("idle"),
    "Idle in transaction": metric("idle_tx"),
    "State unavailable": metric("hidden"),
  });
  add("SQL probe including connection", "s", {
    Elapsed: metric("probe_seconds"),
  });
  add("Transactions/s · 5 min", "short", {
    Commits: rate("commits"),
    Rollbacks: rate("rollbacks"),
  });
  add("Shared buffer hit ratio · 5 min", "percent", {
    Hits: "100 * " + hits + " / ((" + hits + " + " + reads + ") > 0)",
  });
  add("Oldest open transaction", "s", { Age: metric("oldest_seconds") });
  add("Waiting for locks", "short", { Sessions: metric("waiting") });
  add("Deadlocks since stats reset", "short", {
    Deadlocks: metric("deadlocks_total"),
  });
  add("Database size", "bytes", { Size: metric("size_bytes") });
  return {
    uid: "kb-pg",
    title: "Kricbuzz · Neon PostgreSQL",
    schemaVersion: 39,
    refresh: "1m",
    time: { from: "now-1h", to: "now" },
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
    "pg.yml",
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
      env: {
        ...process.env,
        KB_PG_FILE: pw.split(path.sep).join("/"),
        KB_PASSWORD_FILE: secret.replaceAll("\\", "/"),
      },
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
  const file = path.join(dir, "pg.yml");
  if (!fs.existsSync(hostFile)) {
    const endpoint = (process.env.KB_PG_HOST || "").trim();
    if (!/^[a-z0-9.-]+$/i.test(endpoint))
      throw Error("Set KB_PG_HOST to the Neon hostname before first setup");
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    fs.writeFileSync(hostFile, endpoint, { flag: "wx", mode: 0o600 });
  }
  if (action === "prepare") prepare();
  if (!fs.existsSync(pw))
    throw Error("Run prepare and execute the generated SQL first");
  if (action !== "check") {
    const old = fs.readFileSync(path.join(dir, "prometheus.yml"), "utf8"),
      next = update(old, action === "stop");
    if (!fs.existsSync(file)) fs.writeFileSync(file, yaml, { flag: "wx" });
    if (fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== yaml)
      throw Error("Existing pg.yml differs. Preserved.");
    compose("config", "--quiet");
    if (action === "prepare") return;
    if (action === "stop") {
      apply(old, next);
      return compose("stop", "kb-pg");
    }
    const parent = await api("dashboards/uid/kricbuzz-matches");
    if (!parent) throw Error("Matches dashboard missing.");
    compose("up", "-d", "--build", "--no-deps", "kb-pg");
    apply(old, next);
    if (!(await api("dashboards/uid/kb-pg")))
      await api("dashboards/db", {
        dashboard: dashboard(),
        folderUid: parent.meta.folderUid,
        overwrite: false,
      });
  }
  const board = await api("dashboards/uid/kb-pg");
  if (!board) throw Error("PostgreSQL dashboard missing.");
  console.log("http://localhost:3001" + board.meta.url);
  const names = [
    "up",
    ...[
      "up",
      "sessions",
      "active",
      "idle",
      "idle_tx",
      "hidden",
      "waiting",
      "long_tx",
      "oldest_seconds",
      "size_bytes",
      "commits_total",
      "rollbacks_total",
      "deadlocks_total",
      "hits_total",
      "reads_total",
      "probe_seconds",
    ].map((n) => "kb_pg_" + n),
  ];
  const expr = '{job="kb-pg",__name__=~"' + names.join("|") + '"}';
  let detail;
  for (let i = 0; i < 40; i++) {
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
        database: m.kb_pg_up,
        sessions: m.kb_pg_sessions,
        hidden: m.kb_pg_hidden,
        probeSeconds: m.kb_pg_probe_seconds,
        missing,
      };
      if (m.up === 1 && m.kb_pg_up === 1 && !missing.length)
        return console.log("PASS PostgreSQL", detail);
    } catch (e) {
      detail = e.message;
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.error("Incomplete PostgreSQL check", detail);
  compose("logs", "--tail", "15", "kb-pg");
  process.exitCode = 1;
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { dashboard, update, yaml };
