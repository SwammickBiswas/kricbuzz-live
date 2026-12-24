"use client";
import { name, Flag, Chip } from "./common";
import { useState } from "react";
import { Eye, Share2 } from "lucide-react";
import { demo, useRead } from "../api";
export function Hero({
  m,
  online,
  current,
}: {
  m: any;
  online: boolean;
  current: any[];
}) {
  const s = m.score,
    t = m.battingTeam,
    root = "/matches/" + m.id,
    view = useRead(root + "/viewers", 20000);
  const [copied, copy] = useState("");
  return (
    <div className="hero">
      <div className="row">
        <span className="badge">
          <i />
          {m.status}
        </span>
        {m.oversLimit === 20 ? "T20" : m.oversLimit + " overs"} •{" "}
        {m.innings === 1 ? "1st" : "2nd"} innings
        <span className="push row">
          {!online && !demo ? (
            "Syncing…"
          ) : (
            <>
              <Eye />
              {demo ? "12.4K" : (view.data?.viewers ?? "—")}
            </>
          )}
        </span>
        <button
          aria-label="Copy match link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.origin + root);
              copy("Copied");
            } catch {
              copy("Copy URL from browser");
            }
            setTimeout(() => copy(""), 2000);
          }}
        >
          {copied || <Share2 />}
        </button>
      </div>
      <h2>
        <Flag id={t} />
        {name(t)} <span>vs {name(m.teams.find((a: string) => a !== t))}</span>
      </h2>
      <div className="score" aria-live="polite" key={m.lastSeq}>
        {s.runs}/{s.wickets} <span>({s.overs})</span>
      </div>
      <div className="rates">
        CRR <b>{s.runRate ?? "—"}</b>
        {s.target != null && (
          <>
            {" "}
            RRR{" "}
            <b>
              {s.requiredRate ??
                (s.remaining ? ((6 * s.needed) / s.remaining).toFixed(2) : "—")}
            </b>{" "}
            Target <b>{s.target}</b>
          </>
        )}
        {s.freeHit && <em>Free hit</em>}
      </div>
      <p>
        {s.result ||
          (m.status === "BREAK"
            ? "Innings break"
            : s.target
              ? name(t) +
                " need " +
                s.needed +
                " runs from " +
                s.remaining +
                " balls"
              : s.remaining + " balls left in the innings")}
      </p>
      <div className="over row">
        {current.length ? "Over " + current[0].over : "This over"}
        {current.map((b) => (
          <Chip b={b} key={b.seq} />
        ))}
        {Array.from(
          {
            length: Math.max(
              0,
              6 - current.filter((b) => b.isLegal !== false).length,
            ),
          },
          (_, i) => (
            <span key={i} className="chip blank" />
          ),
        )}
        {current.length > 0 && (
          <span className="sum">
            +{current.reduce((n, b) => n + b.runs, 0)} runs
          </span>
        )}
      </div>
    </div>
  );
}
