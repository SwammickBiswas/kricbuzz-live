const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const dir = [process.cwd(), __dirname]
  .flatMap((d) =>
    ["services/monitoring", "monitoring", "."].map((k) => path.resolve(d, k)),
  )
  .find((d) => fs.existsSync(path.join(d, "grafana.yml")));
const password = path.join(os.homedir(), ".kricbuzz", "grafana-password.txt");
const job = `  - job_name: kb-kafka
    scrape_interval: 15s
    scrape_timeout: 12s
    static_configs:
      - targets: ["kb-kafka:9308"]
`;
const yaml = `services:
  kb-kafka:
    image: danielqsj/kafka-exporter:v1.12.0
    command: ["--kafka.server=kafka:29092"]
    restart: unless-stopped
    networks: [default, app]
`;
function update(src, stop = false) {
  if (!/^scrape_configs:\r?\n/.test(src) || !src.includes("job_name: matches"))
    throw Error("Unexpected prometheus.yml, preserved");
  if (src.includes("kb-kafka") && !src.includes(job))
    throw Error("Existing Kafka configuration differs, preserved");
  const clean = src.replace(job, "");
  return stop ? clean : clean.replace(/^(scrape_configs:\r?\n)/, "$1" + job);
}
const ds = { type: "prometheus", uid: "kbprom" },
  j = '{job="kb-kafka"}',
  t = '{job="kb-kafka",topic!~"__.*"}';
const lag =
  "(kafka_consumergroup_lag" +
  t +
  " >= 0) and (kafka_consumergroup_current_offset" +
  t +
  " >= 0)";
function dashboard() {
  const panels = [
    ["Exporter scrape", "up" + j, "", 0, 0, 6, 4],
    ["Brokers discovered", "kafka_brokers" + j, "", 6, 0, 6, 4],
    [
      "Application topics",
      "count(kafka_topic_partitions" + t + ")",
      "",
      12,
      0,
      6,
      4,
    ],
    ["Partitions", "sum(kafka_topic_partitions" + t + ")", "", 18, 0, 6, 4],
    [
      "Consumer lag · committed partitions",
      "sum by (consumergroup,topic) (" + lag + ")",
      "{{consumergroup}} · {{topic}}",
      0,
      4,
      14,
      9,
    ],
    [
      "Estimated incoming records/s · 5 min",
      "sum by (topic) (clamp_min(deriv(kafka_topic_partition_current_offset" +
        t +
        "[5m]), 0))",
      "{{topic}}",
      14,
      4,
      10,
      9,
    ],
    [
      "Group members",
      "kafka_consumergroup_members" + j,
      "{{consumergroup}}",
      0,
      13,
      12,
      8,
    ],
    [
      "Partitions by topic",
      "kafka_topic_partitions" + t,
      "{{topic}}",
      12,
      13,
      12,
      8,
    ],
    [
      "Brokers discovered over time",
      "kafka_brokers" + j,
      "Brokers",
      0,
      21,
      12,
      7,
    ],
    [
      "Largest partition lag per group",
      "max by (consumergroup) (" + lag + ")",
      "{{consumergroup}}",
      12,
      21,
      12,
      7,
    ],
  ].map(([title, expr, label, x, y, w, h], i) => ({
    id: i + 1,
    title,
    type: i < 4 ? "stat" : "timeseries",
    gridPos: { x, y, w, h },
    datasource: ds,
    targets: [
      {
        refId: "A",
        expr,
        legendFormat: label || title,
        datasource: ds,
        instant: i < 4,
        range: i >= 4,
      },
    ],
    fieldConfig: {
      defaults: {
        min: 0,
        unit: "short",
        noValue: "No samples",
        ...(i === 0
          ? {
              mappings: [
                {
                  type: "value",
                  options: {
                    0: { text: "DOWN", color: "red" },
                    1: { text: "UP", color: "green" },
                  },
                },
              ],
            }
          : {}),
        ...(i >= 4
          ? { custom: { fillOpacity: 10, lineWidth: 2, spanNulls: false } }
          : {}),
      },
      overrides: [],
    },
    options:
      i < 4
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
              displayMode: "list",
              placement: "bottom",
              showLegend: true,
            },
            tooltip: { mode: "multi" },
          },
  }));
  return {
    uid: "kb-kafka",
    title: "Kricbuzz · Kafka",
    schemaVersion: 39,
    time: { from: "now-30m", to: "now" },
    refresh: "15s",
    panels,
  };
}
function compose(...args) {
  const files = ["compose.yml", "grafana.yml", "ws.yml", "kafka.yml"];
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
      env: { ...process.env, KB_PASSWORD_FILE: password.replaceAll("\\", "/") },
      stdio: "inherit",
    },
  );
}
async function api(route, body) {
  const auth = Buffer.from(
    "admin:" + fs.readFileSync(password, "utf8").trim(),
  ).toString("base64");
  const r = await fetch("http://127.0.0.1:3001/api/" + route, {
    headers: {
      Authorization: "Basic " + auth,
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!body && r.status === 404) return null;
  if (!r.ok) throw Error("Grafana HTTP " + r.status + " for " + route);
  return r.json();
}
function apply(old, next) {
  if (old === next) return;
  const f = path.join(dir, "prometheus.yml");
  const backup = f + "." + Date.now() + ".bak";
  fs.writeFileSync(backup, old, { flag: "wx" });
  console.log("Backup", backup);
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
  try {
    fs.writeFileSync(f, next);
    validate();
    compose("restart", "prometheus");
  } catch (e) {
    fs.writeFileSync(f, old);
    compose("restart", "prometheus");
    throw e;
  }
}
async function main() {
  if (!dir) throw Error("Run from kricbuzz-live with monitoring installed");
  const action = process.argv[2] || "start";
  if (!["start", "prepare", "check", "stop"].includes(action))
    throw Error("Use start, prepare, check or stop");
  const file = (k) => path.join(dir, k);
  const old = fs.readFileSync(file("prometheus.yml"), "utf8");
  if (action !== "check") {
    const next = update(old, action === "stop");
    const f = file("kafka.yml");
    if (!fs.existsSync(f)) fs.writeFileSync(f, yaml, { flag: "wx" });
    if (fs.readFileSync(f, "utf8").replaceAll("\r\n", "\n") !== yaml)
      throw Error("Preserved existing kafka.yml with different content");
    compose("config", "--quiet");
    if (action === "prepare") return;
    if (action === "stop") {
      apply(old, next);
      return compose("stop", "kb-kafka");
    }
    const parent = await api("dashboards/uid/kricbuzz-matches");
    if (!parent) throw Error("Matches dashboard missing");
    compose("up", "-d", "--no-deps", "kb-kafka");
    apply(old, next);
    if (!(await api("dashboards/uid/kb-kafka")))
      await api("dashboards/db", {
        dashboard: dashboard(),
        folderUid: parent.meta.folderUid,
        overwrite: false,
      });
  }
  const board = await api("dashboards/uid/kb-kafka");
  if (!board) throw Error("Kafka dashboard missing");
  console.log("http://localhost:3001" + board.meta.url);
  let state;
  const query = async (expr) =>
    (
      await api(
        "datasources/proxy/uid/kbprom/api/v1/query?query=" +
          encodeURIComponent(expr),
      )
    ).data.result;
  for (let i = 0; i < 24; i++) {
    try {
      const values = await Promise.all(
        [
          "up" + j,
          "kafka_brokers" + j,
          "count(kafka_topic_partitions" + t + ")",
          "count(" + lag + ")",
          "count(kafka_topic_partition_current_offset" + t + ")",
        ].map(async (q) => Number((await query(q))[0]?.value[1] ?? 0)),
      );
      const [up, brokers, topics, lags, offsets] = values;
      state = { up, brokers, topics, lagSeries: lags, offsets };
      if (up === 1 && brokers > 0 && topics > 0 && lags > 0 && offsets > 0) {
        console.log("PASS Kafka", state);
        return;
      }
    } catch (e) {
      state = e.message;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  console.error(
    "Incomplete Kafka check",
    state,
    "Lag requires consumer groups with committed offsets.",
  );
  compose("logs", "--tail", "20", "kb-kafka");
  process.exitCode = 1;
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { dashboard, update, yaml };
