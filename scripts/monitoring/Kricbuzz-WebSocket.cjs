const fs = require("node:fs"),
  p = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
async function exporter() {
  const base = process.env.EDGE;
  require("node:http")
    .createServer(async (req, res) => {
      if (req.url != "/metrics") return res.writeHead(404).end();
      const output = [];
      const json = async (path) => {
        const r = await fetch(base + "/api/matches" + path, {
          signal: AbortSignal.timeout(4500),
          redirect: "error",
        });
        if (!r.ok) throw Error("HTTP " + r.status);
        return r.json();
      };
      try {
        const { matches } = await json("");
        const rooms = matches
          .filter((m) => /^[a-zA-Z0-9_-]{1,64}$/.test(m.matchId || m.id))
          .slice(0, 12);
        await Promise.all(
          rooms.map(async (m) => {
            const id = m.matchId || m.id;
            try {
              const { viewers } = await json("/" + id + "/viewers");
              if (!Number.isSafeInteger(viewers) || viewers < 0) throw Error();
              output.push('kb_room_viewers{room="' + id + '"} ' + viewers);
            } catch {
              output.push('kb_viewer_read_failed{room="' + id + '"} 1');
            }
          }),
        );
        output.push("kb_rooms " + rooms.length);
        const demo = rooms.find((m) => (m.matchId || m.id) === "demo");
        if (!Number.isSafeInteger(demo?.lastSeq))
          throw Error("Missing demo cursor");
        const start = performance.now();
        await new Promise((resolve, reject) => {
          const ws = new WebSocket(
            base.replace(/^http/, "ws") +
              "/ws?matchId=demo&since=" +
              demo.lastSeq,
          );
          const timer = setTimeout(() => {
            reject(Error("timeout"));
            ws.close();
          }, 3500);
          ws.onopen = () => {
            clearTimeout(timer);
            resolve();
            ws.close();
          };
          ws.onerror = ws.onclose = () => {
            clearTimeout(timer);
            reject(Error("closed"));
          };
        });
        output.push(
          "kb_ws_handshake 1",
          "kb_ws_seconds " + (performance.now() - start) / 1000,
        );
      } catch (e) {
        console.warn(e.message);
        output.push("kb_ws_handshake 0");
      }
      res
        .writeHead(200, { "Content-Type": "text/plain; version=0.0.4" })
        .end(output.join("\n") + "\n");
    })
    .listen(9188, "0.0.0.0");
}
const dir = [process.cwd(), __dirname]
  .flatMap((d) =>
    ["services/monitoring", "monitoring"].map((k) => p.resolve(d, k)),
  )
  .find((d) => fs.existsSync(p.join(d, "grafana.yml")));
function dash() {
  const ds = { type: "prometheus", uid: "kbprom" };
  const panels = [
    ["Demo handshake", "kb_ws_handshake", "short", 0, 0, 8, 4],
    ["Handshake time", "kb_ws_seconds * 1000", "ms", 8, 0, 8, 4],
    [
      "Rooms reporting",
      "count(kb_room_viewers) or (0 * kb_rooms)",
      "short",
      16,
      0,
      8,
      4,
    ],
    ["Viewers by match", "kb_room_viewers", "short", 0, 4, 15, 9],
    ["Handshake latency", "kb_ws_seconds * 1000", "ms", 15, 4, 9, 9],
    ["Availability · 1 = up", "kb_ws_handshake", "short", 0, 13, 24, 5],
  ].map(([title, expr, unit, x, y, w, h], i) => ({
    id: i + 1,
    title,
    type: i < 3 ? "stat" : "timeseries",
    gridPos: { x, y, w, h },
    datasource: ds,
    targets: [
      {
        refId: "A",
        datasource: ds,
        expr,
        legendFormat: i === 3 ? "{{room}}" : title,
        instant: i < 3,
        range: i >= 3,
      },
    ],
    fieldConfig: {
      defaults: {
        unit,
        min: 0,
        ...(i === 0
          ? {
              mappings: [
                {
                  type: "value",
                  options: {
                    0: { text: "FAILED", color: "red" },
                    1: { text: "UP", color: "green" },
                  },
                },
              ],
            }
          : {}),
      },
      overrides: [],
    },
    options:
      i < 3
        ? {
            graphMode: "none",
            colorMode: "value",
            reduceOptions: {
              calcs: ["lastNotNull"],
              values: false,
              fields: "",
            },
          }
        : {},
  }));
  return {
    uid: "kb-ws",
    title: "Kricbuzz · WebSocket",
    schemaVersion: 39,
    refresh: "30s",
    time: { from: "now-30m", to: "now" },
    panels,
  };
}
async function main() {
  if (!dir) throw Error("Run from kricbuzz-live with Grafana installed");
  const file = (k) => p.join(dir, k),
    read = (k) => fs.readFileSync(file(k), "utf8");
  const secret = p.join(os.homedir(), ".kricbuzz", "grafana-password.txt");
  const auth =
    "Basic " +
    Buffer.from("admin:" + fs.readFileSync(secret, "utf8").trim()).toString(
      "base64",
    );
  async function api(route, body) {
    const r = await fetch("http://127.0.0.1:3001/api/" + route, {
      headers: { Authorization: auth, "Content-Type": "application/json" },
      redirect: "error",
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    if (r.status === 404 && !body) return null;
    if (!r.ok) throw Error("Grafana " + route + " HTTP " + r.status);
    return r.json();
  }
  const action = process.argv[2] || "start";
  const compose = (...args) =>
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
        "-f",
        "ws.yml",
        ...args,
      ],
      {
        cwd: dir,
        env: { ...process.env, KB_PASSWORD_FILE: secret.replaceAll("\\", "/") },
        stdio: "inherit",
      },
    );
  const job =
    '\n  - job_name: kb-websocket\n    scrape_interval: 30s\n    scrape_timeout: 15s\n    static_configs:\n      - targets: ["kb-ws:9188"]\n';
  const old = read("prometheus.yml");
  if (action === "stop") {
    if (old.endsWith(job)) {
      fs.writeFileSync(file("prometheus.yml"), old.slice(0, -job.length));
      compose("restart", "prometheus");
    }
    return compose("stop", "kb-ws");
  }
  if (!["prepare", "start", "check"].includes(action))
    throw Error("Use prepare, start, check or stop");
  if (action !== "check") {
    const edge = old.match(/http:\/\/edge:\d+(?=\/api\/matches)/)?.[0];
    if (
      !edge ||
      !old.startsWith("scrape_configs:") ||
      !read("compose.yml").includes("  app:")
    )
      throw Error("Unexpected monitoring config, no changes");
    if (old.includes("kb-websocket") && !old.endsWith(job))
      throw Error("Existing job differs");
    const files = {
      "ws-exporter.cjs": "(" + exporter.toString() + ")()\n",
      "ws.yml": `services:
  kb-ws:
    image: node:22-bookworm-slim
    user: node
    restart: unless-stopped
    command: ["node","/opt/ws-exporter.cjs"]
    environment:
      EDGE: "${edge}"
    volumes:
      - ./ws-exporter.cjs:/opt/ws-exporter.cjs:ro
    networks: [default, app]
`,
    };
    for (const [k, v] of Object.entries(files))
      if (fs.existsSync(file(k)) && read(k) !== v)
        throw Error("Preserved changed file " + k);
    for (const [k, v] of Object.entries(files))
      if (!fs.existsSync(file(k))) fs.writeFileSync(file(k), v, { flag: "wx" });
    compose("config", "--quiet");
    if (action === "prepare") return;
    const parent = await api("dashboards/uid/kricbuzz-matches");
    if (!parent) throw Error("Matches dashboard missing");
    compose("up", "-d", "--no-deps", "kb-ws");
    if (!old.endsWith(job)) {
      const backup = file("prometheus.yml." + Date.now() + ".bak");
      fs.writeFileSync(backup, old, { flag: "wx" });
      try {
        fs.writeFileSync(file("prometheus.yml"), old + job);
        compose(
          "exec",
          "-T",
          "prometheus",
          "/bin/promtool",
          "check",
          "config",
          "/etc/prometheus/prometheus.yml",
        );
        compose("restart", "prometheus");
      } catch (e) {
        fs.writeFileSync(file("prometheus.yml"), old);
        throw e;
      }
    }
    if (!(await api("dashboards/uid/kb-ws")))
      await api("dashboards/db", {
        dashboard: dash(),
        folderUid: parent.meta.folderUid,
        overwrite: false,
      });
  }
  const board = await api("dashboards/uid/kb-ws");
  if (!board) throw Error("Dashboard missing");
  console.log("http://localhost:3001" + board.meta.url);
  let detail;
  for (let i = 0; i < 24; i++) {
    try {
      const r = await api(
        "datasources/proxy/uid/kbprom/api/v1/query?query=" +
          encodeURIComponent('{job="kb-websocket"}'),
      );
      const rows = r.data.result;
      const get = (name) =>
        Number(rows.find((x) => x.metric.__name__ === name)?.value[1]);
      const count = rows.filter(
        (x) => x.metric.__name__ === "kb_room_viewers",
      ).length;
      detail =
        "scrape=" +
        get("up") +
        " handshake=" +
        get("kb_ws_handshake") +
        " rooms=" +
        count +
        "/" +
        get("kb_rooms");
      if (
        get("up") === 1 &&
        get("kb_ws_handshake") === 1 &&
        count > 0 &&
        count === get("kb_rooms")
      )
        return console.log("PASS " + detail);
    } catch (e) {
      detail = e.message;
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.error(detail);
  compose("logs", "--tail", "12", "kb-ws");
  process.exitCode = 1;
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { dash, exporter };
