(async function exporter() {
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
})()
