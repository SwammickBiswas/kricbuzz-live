import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
export const base =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";
export const demo = process.env.NEXT_PUBLIC_PREVIEW === "true";
export async function api(
  path: string,
  token?: () => Promise<string | null>,
  data?: unknown,
  method = data ? "POST" : "GET",
) {
  const t = token ? await token() : null;
  if (token && !t) throw Error("Sign in to continue.");
  const r = await fetch(base + path, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      ...(t ? { Authorization: "Bearer " + t } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw Error(body?.message || "Request failed (" + r.status + ")");
  return body;
}
export function useRead(
  path: string,
  interval = 0,
  token?: () => Promise<string | null>,
) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api(path, token),
    enabled: !!path && !demo,
    refetchInterval: interval || false,
    retry: 1,
  });
}
export function useRoom(m: any) {
  const qc = useQueryClient(),
    id = m?.id,
    root = "/matches/" + id;
  const [online, set] = useState(false);
  useEffect(() => {
    if (!id || demo) return;
    let dead = false,
      ws: WebSocket,
      timer: ReturnType<typeof setTimeout>,
      seq = 0;
    const refresh = (...paths: string[]) =>
      paths.forEach((p) => void qc.invalidateQueries({ queryKey: [p] }));
    function retry() {
      if (dead) return;
      set(false);
      timer = setTimeout(connect, 2500);
    }
    async function connect() {
      try {
        const snapshot = await api(root);
        if (dead) return;
        seq = snapshot.lastSeq;
        const url = new URL(
          process.env.NEXT_PUBLIC_WS_URL || "/ws",
          base.replace(/^http/, "ws"),
        );
        url.search = new URLSearchParams({
          matchId: id,
          since: String(seq),
        }).toString();
        ws = new WebSocket(url);
        ws.onclose = retry;
        ws.onopen = () => {
          set(true);
          refresh(
            "/matches",
            root + "/chat",
            root + "/questions",
            root + "/ai/feed",
            root + "/viewers",
          );
        };
        ws.onmessage = (e) => {
          if (dead) return;
          const x = JSON.parse(e.data);
          if (x.matchId && x.matchId !== id) return;
          if (typeof x.type !== "string") return;
          if (x.type === "ball") {
            if (x.seq <= seq) return;
            if (x.seq !== seq + 1) {
              ws.close();
              return;
            }
            seq = x.seq;
            void qc.invalidateQueries({
              predicate: (q) =>
                String(q.queryKey[0]).startsWith(root + "/balls?"),
            });
            refresh("/matches", root + "/scorecard");
            if (x.overComplete || x.opening || x.inningsComplete)
              refresh(root + "/questions");
          }
          if (x.type.startsWith("prediction."))
            refresh(
              root + "/questions",
              "/predictions/me",
              "/predictions/me/stats",
            );
          if (x.type === "leaderboard.updated")
            refresh(
              root + "/leaderboard",
              "/leaderboard/global",
              "/predictions/me",
              "/predictions/me/stats",
            );
          if (x.type.startsWith("ai.")) refresh(root + "/ai/feed");
          if (x.type === "chat.viewers")
            qc.setQueryData([root + "/viewers"], { viewers: x.viewers });
          else if (x.type.startsWith("chat.")) refresh(root + "/chat");
        };
      } catch {
        retry();
      }
    }
    void connect();
    return () => {
      dead = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [id, qc, root]);
  return online;
}
