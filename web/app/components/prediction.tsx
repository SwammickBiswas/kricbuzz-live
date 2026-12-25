"use client";
import { useContext, useState, useEffect } from "react";
import { auth, Sign } from "../providers";
import { api, demo, useRead } from "../api";
import { useQueryClient } from "@tanstack/react-query";

import { Target, Timer, LockKeyhole, Check } from "lucide-react";
export function Pick({ m }: any) {
  const token = useContext(auth),
    client = useQueryClient();
  const q = useRead("/matches/" + m.id + "/questions", 4000),
    history = useRead(token ? "/predictions/me" : "", 0, token);
  const item = demo
    ? {
        cycle: 1,
        innings: m.innings,
        over: Math.floor(Number(m.score.overs)) + 1,
      }
    : q.data?.questions?.[0];
  const [now, set] = useState(0),
    [choice, choose] = useState(""),
    [busy, wait] = useState(false),
    [msg, say] = useState("");
  const id = item?.cycle + "-" + item?.innings + "-" + item?.over;
  useEffect(() => {
    choose("");
    say("");
  }, [id]);
  useEffect(() => {
    set(Date.now());
    const t = setInterval(() => set(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const left = demo
    ? 12
    : Math.max(
        0,
        Math.ceil(
          (item?.closesAt - q.data?.serverNow - (now - q.dataUpdatedAt)) / 1000,
        ),
      );
  const open =
    demo ||
    (!q.isError &&
      !!item &&
      item.cycle === m.cycleId &&
      q.data?.seq >= m.lastSeq &&
      left > 0 &&
      now > 0);
  const done = history.data?.some(
    (p: any) =>
      p.matchId === m.id &&
      p.cycle === item?.cycle &&
      p.innings === item?.innings &&
      p.over === item?.over,
  );
  async function submit() {
    wait(true);
    try {
      if (!demo) {
        const { cycle, innings, over } = item;
        await api("/predictions", token, {
          matchId: m.id,
          cycle,
          innings,
          over,
          bucket: choice,
        });
        client.invalidateQueries({ queryKey: ["/predictions/me"] });
      }
      say(demo ? "Sample prediction · preview only" : "Prediction accepted");
    } catch (e: any) {
      say(e.message);
      q.refetch();
    } finally {
      wait(false);
    }
  }
  return (
    <div className="panel pad pick">
      <div className="row">
        <h3>
          <Target />
          Predict the over
        </h3>
        <span className="points push">Up to 10 pts</span>
      </div>
      <p>
        {open
          ? "How many runs in over " + item.over + "?"
          : m.status === "FINISHED"
            ? "Match complete · Predictions closed"
            : "Waiting for the next prediction window"}
      </p>
      <p className="pick-scoring">Exact: +10 · Adjacent: +3 · Miss: 0</p>
      <div className="options">
        {["LOW", "MEDIUM", "HIGH"].map((a, i) => (
          <button
            key={a}
            className={choice === a ? "on" : ""}
            disabled={!open || done || busy || (!!msg && demo)}
            onClick={() => choose(a)}
          >
            {["0–5", "6–10", "11+"][i]}
            <small>runs</small>
          </button>
        ))}
      </div>
      <div className="row clock">
        {open ? (
          <>
            <Timer />
            {left}s left
            <progress max={15} value={left} />
          </>
        ) : (
          <>
            <LockKeyhole />
            Window closed
          </>
        )}
      </div>
      {!token && !demo ? (
        <Sign />
      ) : (
        <button
          className="primary submit"
          disabled={!choice || !open || busy || done || (demo && !!msg)}
          onClick={submit}
        >
          {done || (demo && msg) ? (
            <>
              <Check />
              Locked in
            </>
          ) : busy ? (
            "Submitting…"
          ) : (
            "Lock prediction"
          )}
        </button>
      )}
      {msg && <small>{msg}</small>}
    </div>
  );
}
