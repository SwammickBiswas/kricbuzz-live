const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const dir = [process.cwd(), __dirname]
  .flatMap((d) =>
    ["services/monitoring", "monitoring"].map((p) => path.resolve(d, p)),
  )
  .find(
    (d) =>
      fs.existsSync(path.join(d, "compose.yml")) &&
      fs.existsSync(path.join(d, "prometheus.yml")),
  );
if (!dir)
  throw Error("Run from the project root after installing Kricbuzz Prometheus");
const ds = { type: "prometheus", uid: "kbprom" };
const job = '{job="matches"}';
const latency = "probe_duration_seconds" + job;
const success = "probe_success" + job;
const panels = [];
function panel(title, unit, queries, x, y, w, h, options = {}) {
  const stat = h === 4;
  panels.push({
    id: panels.length + 1,
    title,
    type: stat ? "stat" : "timeseries",
    datasource: ds,
    gridPos: { x, y, w, h },
    targets: Object.entries(queries).map(([legendFormat, expr], i) => ({
      expr,
      legendFormat,
      refId: String.fromCharCode(65 + i),
      datasource: ds,
      instant: stat,
      range: !stat,
    })),
    fieldConfig: {
      defaults: {
        unit,
        min: 0,
        color: stat
          ? { mode: "fixed", fixedColor: "green" }
          : { mode: "palette-classic" },
        ...(stat
          ? {}
          : { custom: { fillOpacity: 12, lineWidth: 2, spanNulls: false } }),
        ...options,
      },
      overrides: [],
    },
    options: stat
      ? {
          graphMode: "none",
          colorMode: "value",
          reduceOptions: { calcs: ["lastNotNull"], values: false, fields: "" },
        }
      : {
          legend: {
            displayMode: "list",
            placement: "bottom",
            showLegend: true,
          },
          tooltip: { mode: "multi" },
        },
  });
}
const status = {
  mappings: [
    {
      type: "value",
      options: {
        0: { text: "DOWN", color: "red" },
        1: { text: "UP", color: "green" },
      },
    },
  ],
};
panel("Exporter scrape", "none", { Scrape: "up" + job }, 0, 0, 6, 4, status);
panel("Matches API probe", "none", { API: success }, 6, 0, 6, 4, status);
panel(
  "HTTP status",
  "none",
  { HTTP: "probe_http_status_code" + job },
  12,
  0,
  6,
  4,
  { color: { mode: "fixed", fixedColor: "blue" } },
);
panel(
  "Successful probes · last hour",
  "percent",
  { Success: "100 * avg_over_time(" + success + "[1h])" },
  18,
  0,
  6,
  4,
  { decimals: 2, max: 100, color: { mode: "fixed", fixedColor: "blue" } },
);
panel(
  "GET /api/matches · elapsed time",
  "ms",
  {
    Probe: "1000 * " + latency,
    "P95 · 5 min": "1000 * quantile_over_time(0.95, " + latency + "[5m])",
  },
  0,
  4,
  15,
  9,
);
panel(
  "HTTP timing by phase",
  "ms",
  { "{{phase}}": "1000 * probe_http_duration_seconds" + job },
  15,
  4,
  9,
  9,
);
panel(
  "Availability · 1 = success, 0 = failure",
  "short",
  { "API probe": success, "Exporter scrape": "up" + job },
  0,
  13,
  24,
  6,
  { max: 1 },
);
const dashboard = {
  uid: "kricbuzz-matches",
  title: "Kricbuzz · Matches API",
  tags: ["kricbuzz"],
  schemaVersion: 39,
  version: 1,
  timezone: "browser",
  refresh: "15s",
  time: { from: "now-1h", to: "now" },
  panels,
};
const files = {
  "grafana.yml": `services:
  grafana:
    image: grafana/grafana:latest
    restart: unless-stopped
    ports: ["127.0.0.1:3001:3000"]
    environment:
      GF_SECURITY_ADMIN_PASSWORD__FILE: /run/secrets/kb_password
      GF_USERS_ALLOW_SIGN_UP: "false"
      GF_AUTH_ANONYMOUS_ENABLED: "false"
    secrets: [kb_password]
    volumes:
      - grafana_data:/var/lib/grafana
      - ./grafana/source.yaml:/etc/grafana/provisioning/datasources/kb.yaml:ro
      - ./grafana/provider.yaml:/etc/grafana/provisioning/dashboards/kb.yaml:ro
      - ./grafana/matches.json:/etc/kricbuzz/matches.json:ro
secrets:
  kb_password:
    file: "\${KB_PASSWORD_FILE}"
volumes:
  grafana_data:
`,
  "grafana/source.yaml": `apiVersion: 1
datasources:
  - name: Kricbuzz Prometheus
    type: prometheus
    uid: kbprom
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    jsonData:
      timeInterval: 15s
`,
  "grafana/provider.yaml": `apiVersion: 1
providers:
  - name: Kricbuzz
    type: file
    folder: Kricbuzz
    options:
      path: /etc/kricbuzz
`,
  "grafana/matches.json": JSON.stringify(dashboard, null, 2) + "\n",
};
const secret = path.join(os.homedir(), ".kricbuzz", "grafana-password.txt");
function compose(...args) {
  execFileSync(
    "docker",
    [
      "compose",
      "-p",
      "kricbuzz-monitor",
      "-f",
      "compose.yml",
      "-f",
      "grafana.yml",
      ...args,
    ],
    {
      cwd: dir,
      stdio: "inherit",
      env: { ...process.env, KB_PASSWORD_FILE: secret.replaceAll("\\", "/") },
    },
  );
}
async function main() {
  const action = process.argv[2] || "start";
  if (action === "stop") return compose("stop", "grafana");
  if (!["prepare", "start", "check"].includes(action))
    throw Error("Use start, prepare, check or stop");
  if (action !== "check") {
    for (const [name, body] of Object.entries(files)) {
      const f = path.join(dir, name);
      if (
        fs.existsSync(f) &&
        fs.readFileSync(f, "utf8").replaceAll("\r\n", "\n") !== body
      )
        throw Error("Preserved existing file with different content " + f);
    }
    fs.mkdirSync(path.join(dir, "grafana"), { recursive: true });
    for (const [name, body] of Object.entries(files)) {
      const f = path.join(dir, name);
      if (!fs.existsSync(f)) fs.writeFileSync(f, body, { flag: "wx" });
    }
    fs.mkdirSync(path.dirname(secret), { recursive: true, mode: 0o700 });
    if (!fs.existsSync(secret))
      fs.writeFileSync(
        secret,
        require("node:crypto").randomBytes(24).toString("hex"),
        { flag: "wx", mode: 0o600 },
      );
    compose("config", "--quiet");
    if (action === "prepare") return;
    compose("up", "-d", "--no-deps", "grafana");
  }
  const auth =
    "Basic " +
    Buffer.from("admin:" + fs.readFileSync(secret, "utf8").trim()).toString(
      "base64",
    );
  const get = async (route) => {
    const r = await fetch("http://127.0.0.1:3001/api/" + route, {
      headers: { Authorization: auth },
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw Error(route + " HTTP " + r.status);
    return r.json();
  };
  let last;
  for (let i = 0; i < 30; i++) {
    try {
      const d = await get("dashboards/uid/" + dashboard.uid);
      if (d.dashboard.panels.length !== 7)
        throw Error("Dashboard still loading");
      const q = await get(
        "datasources/proxy/uid/kbprom/api/v1/query?query=" +
          encodeURIComponent(success),
      );
      if (!q.data?.result?.length) throw Error("No matches probe samples yet");
      console.log(
        "PASS dashboard and Prometheus query. Latest probe_success = " +
          q.data.result[0].value[1],
      );
      console.log(
        "http://localhost:3001" +
          d.meta.url +
          " | admin | Password file " +
          secret,
      );
      return;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  console.error(last.message);
  compose("logs", "--tail", "25", "grafana");
  process.exitCode = 1;
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
