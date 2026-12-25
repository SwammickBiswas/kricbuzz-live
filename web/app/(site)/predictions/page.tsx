"use client";
import { useState, useContext } from "react";
import Link from "next/link";
import {
  Trophy,
  Target,
  Flame,
  Medal,
  Award,
  ChevronRight,
  History,
} from "lucide-react";
import { auth, Sign } from "../../providers";
import { useRead, demo } from "../../api";
import { samples } from "../../data";
import {
  Fixture,
  PickRow,
  identity,
  preview,
  ranges,
  result,
  summary,
} from "../../components/picks/model";
import { Teams, Windows } from "../../components/picks/windows";
import { Progress } from "../../components/picks/trend";
import "./picks.css";

export default function Page() {
  const token = useContext(auth);
  const h = useRead(token ? "/predictions/me" : "", 8000, token);
  const totals = useRead(token ? "/predictions/me/stats" : "", 8000, token);
  const user = useRead(token ? "/auth/me" : "", 0, token);
  const leaders = useRead("/leaderboard/global", 15000);
  const fixtures = useRead("/matches", 8000);
  const [filter, setFilter] = useState("All");
  const [limit, more] = useState(8);
  const matches: Fixture[] = demo ? samples : fixtures.data?.matches || [];
  const rows: PickRow[] = demo ? preview : h.data || [];
  const { trend, streak, hits, pts } = summary(rows);
  const stats = demo
    ? { points: pts, correct: hits, settled: trend.length }
    : totals.data;
  const id = user.data?.user?.id;
  const ranks = id
    ? leaders.data?.leaders?.filter(
        (l: any) => l.player === "Fan-" + id.slice(0, 8),
      )
    : [];
  const rank = demo
    ? 1
    : ranks?.length === 1 && ranks[0].points === stats?.points
      ? ranks[0].rank
      : null;
  const tabs = [
    "All",
    "Correct",
    "Partial",
    "Incorrect",
    "Pending",
    ...(rows.some((p) => result(p) === "Void") ? ["Void"] : []),
  ];
  const visible = rows.filter((p) => filter === "All" || result(p) === filter);
  const badges: [string, string, boolean][] = [
    ["First hit", "1 correct pick", stats?.correct >= 1],
    [
      "Hat-trick",
      "3 consecutive hits in recent history",
      trend.some(
        (_, i) =>
          i >= 2 && trend.slice(i - 2, i + 1).every(x=>x.p.points===10),
      ),
    ],
    ["Half-century", "50 total points", stats?.points >= 50],
    ["Centurion", "100 total points", stats?.points >= 100],
  ];
  if (!token && !demo) return <Sign />;
  if (h.isLoading && !demo)
    return (
      <div className="panel pad" role="status">
        Loading your predictions…
      </div>
    );
  return (
    <div className="pp">
      <div className="pp-line">
        <h1>My predictions</h1>
        <Link href="/leaderboard">
          <Trophy /> Leaderboard
        </Link>
      </div>
      {h.isError && (
        <button onClick={() => h.refetch()}>History unavailable · Retry</button>
      )}
      {totals.isError && (
        <button onClick={() => totals.refetch()}>
          Totals unavailable · Retry
        </button>
      )}
      <div className="pp-stats">
        <article className="panel">
          <Trophy />
          Total points<strong>{stats?.points ?? "—"}</strong>
          <small>All matches</small>
        </article>
        <article className="panel">
          <Target />
          Accuracy
          <strong>
            {stats?.settled
              ? Math.round((stats.correct * 100) / stats.settled) + "%"
              : "—"}
          </strong>
          <small>
            {stats
              ? stats.correct + " of " + stats.settled + " correct"
              : "No totals available"}
          </small>
        </article>
        <article className="panel">
          <Medal />
          Global rank<strong>{rank ? "#" + rank : "—"}</strong>
          <small>{rank ? "Global top 100" : "No verified top 100 rank"}</small>
        </article>
        <article className="panel">
          <Flame />
          Win streak
          <strong>
            {h.isError
              ? "—"
              : streak +
                (streak > 0 &&
                streak === trend.length &&
                stats?.settled > trend.length
                  ? "+"
                  : "")}
          </strong>
          <small>Latest settled picks</small>
        </article>
      </div>
      <div className="pp-grid">
        <Progress data={trend} />
        <Windows matches={matches} rows={rows} error={fixtures.isError} />
      </div>
      <div className="panel pp-box">
        <div className="pp-line">
          <h3>
            <History /> Prediction history
          </h3>
          <div className="pp-switch">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={filter === t}
                onClick={() => {
                  setFilter(t);
                  more(8);
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <p>Latest 50 picks · Newest first</p>
        <div className="pp-item pp-head">
          <span>Match</span>
          <span>Your pick</span>
          <span>Actual runs</span>
          <span>Result</span>
          <span>Points</span>
        </div>
        {visible.slice(0, limit).map((p) => {
          const state = result(p);
          const actual =
            p.points == null ? null : (p.actualRuns ?? p.parent?.runs);
          return (
            <Link
              key={identity(p)}
              className="pp-item"
              href={"/matches/" + encodeURIComponent(p.matchId)}
            >
              <div>
                <Teams
                  id={p.matchId}
                  match={matches.find((m) => m.id === p.matchId)}
                />
                <small>
                  Cycle {p.cycle} · Innings {p.innings} · Over {p.over}
                </small>
              </div>
              <b>{ranges[p.bucket] || p.bucket} runs</b>
              <span>
                <em>Actual </em>
                {actual ?? "—"}
              </span>
              <strong data-outcome={state}>{state}</strong>
              <b>{p.points == null ? "—" : p.points ? "+" + p.points : "0"}</b>
              <ChevronRight />
            </Link>
          );
        })}
        {!visible.length && (
          <div className="empty">
            {h.isError
              ? "History unavailable"
              : rows.length
                ? "No matching predictions"
                : "Make your first pick during a live over window."}
          </div>
        )}
        {limit < visible.length && (
          <button className="pp-more" onClick={() => more(limit + 8)}>
            Show more predictions
          </button>
        )}
      </div>
      <div className="panel pp-box">
        <h3>
          <Award /> Achievements
        </h3>
        <div className="pp-badges">
          {badges.map(([title, desc, earned]) => (
            <div key={title} data-earned={earned}>
              <Medal />
              <b>{title}</b>
              <small>{desc}</small>
              <small>
                {earned
                  ? "Earned"
                  : !stats || h.isError
                    ? "Unavailable"
                    : "Locked"}
              </small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
