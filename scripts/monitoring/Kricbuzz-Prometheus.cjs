const fs = require("node:fs"),
  path = require("node:path");
const { execFileSync } = require("node:child_process");
const cwd = [process.cwd(), __dirname]
  .flatMap((d) => [path.join(d, "services"), d])
  .find((d) => fs.existsSync(path.join(d, "docker-compose.yml")));
if (!cwd) throw Error("Run from kricbuzz-live or services");
const dir = path.join(cwd, "monitoring");
function compose(args, capture = false) {
  return execFileSync("docker", ["compose", ...args], {
    cwd,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
}
const cmd = ["-p", "kricbuzz-monitor", "-f", path.join(dir, "compose.yml")];
async function check() {
  for (let i = 0; i < 25; i++) {
    try {
      const data = await (
        await fetch(
          "http://127.0.0.1:9090/api/v1/query?query=" +
            encodeURIComponent(
              '{job="matches",__name__=~"up|probe_success|probe_duration_seconds|probe_http_status_code"}',
            ),
          { signal: AbortSignal.timeout(2000) },
        )
      ).json();
      const metrics = Object.fromEntries(
        data.data.result.map((r) => [r.metric.__name__, Number(r.value[1])]),
      );
      if (
        metrics.probe_success === 1 &&
        metrics.up === 1 &&
        metrics.probe_http_status_code === 200
      ) {
        console.log(
          "PASS GET /api/matches HTTP 200 in " +
            Math.round(metrics.probe_duration_seconds * 1000) +
            " ms",
        );
        return;
      }
      if (i % 5 === 4) console.log(metrics);
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw Error(
    "Probe failed. Check http://localhost:9090/targets and docker compose ps",
  );
}
async function main() {
  const action = process.argv[2] || "start";
  if (action === "stop") return compose([...cmd, "down"]);
  if (action === "check") return check();
  if (!["start", "prepare"].includes(action))
    throw Error("Use start, prepare, check or stop");
  const config = JSON.parse(compose(["config", "--format", "json"], true));
  const candidates = Object.entries(config.services).flatMap(([name, s]) =>
    (s.ports || [])
      .filter((p) => String(p.published) === "4000")
      .map((p) => ({ name, s, port: p.target })),
  );
  if (candidates.length !== 1)
    throw Error(
      "Expected one service publishing port 4000. Check docker compose ps",
    );
  const { name, s, port } = candidates[0];
  const key =
    Object.keys(s.networks || {}).find((k) => k === "kricbuzz-network") ||
    Object.keys(s.networks || {})[0];
  const network = config.networks?.[key]?.name;
  if (
    !network ||
    ![network, name].every((x) => /^[\w.-]+$/.test(x)) ||
    !Number.isInteger(Number(port))
  )
    throw Error("Check gateway port and network");
  const target = "http://" + name + ":" + port + "/api/matches";
  const files = {
    "compose.yml": `services:
  kb-probe:
    image: prom/blackbox-exporter:v0.27.0
    restart: unless-stopped
    command: ["--config.file=/etc/blackbox.yml"]
    volumes:
      - ./blackbox.yml:/etc/blackbox.yml:ro
    networks: [default, app]
  prometheus:
    image: prom/prometheus:v3.5.0
    restart: unless-stopped
    ports: ["127.0.0.1:9090:9090"]
    command: ["--config.file=/etc/prometheus/prometheus.yml", "--storage.tsdb.path=/prometheus", "--storage.tsdb.retention.time=7d"]
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - history:/prometheus
    depends_on: [kb-probe]
volumes:
  history:
networks:
  app:
    external: true
    name: "${network}"
`,
    "blackbox.yml": `modules:
  matches:
    prober: http
    timeout: 8s
    http:
      preferred_ip_protocol: ip4
      valid_status_codes: [200]
      follow_redirects: false
      fail_if_body_not_matches_regexp:
        - '"matches"[[:space:]]*:[[:space:]]*\\['
`,
    "prometheus.yml": `scrape_configs:
  - job_name: matches
    scrape_interval: 15s
    scrape_timeout: 10s
    metrics_path: /probe
    params:
      module: [matches]
    static_configs:
      - targets: ["${target}"]
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: kb-probe:9115
`,
  };
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, body] of Object.entries(files)) {
    const p = path.join(dir, file);
    if (
      fs.existsSync(p) &&
      fs.readFileSync(p, "utf8").replaceAll("\r\n", "\n") !== body
    )
      throw Error("Existing file differs, preserved " + p);
  }
  for (const [file, body] of Object.entries(files)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) fs.writeFileSync(p, body, { flag: "wx" });
  }
  console.log("Monitoring", target, "via", network);
  compose([...cmd, "config", "--quiet"]);
  if (action === "prepare") return;
  compose([...cmd, "up", "-d"]);
  await check();
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
