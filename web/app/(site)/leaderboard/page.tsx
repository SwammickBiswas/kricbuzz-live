"use client";
import Link from "next/link";
import { useState, useContext } from "react";
import {
  Trophy,
  RefreshCw,
  Search,
  Target,
  ArrowUpRight,
  Globe2,
  Award,
} from "lucide-react";
import { auth } from "../../providers";
import { demo, useRoom, useRead } from "../../api";
import { samples } from "../../data";
import { Flag } from "../../components/common";
import {
  Leader,
  badge,
  display,
  personal,
  search,
} from "../../components/rankings/model";
import { Podium } from "../../components/rankings/podium";
import "./leaderboard.css";

type Match = { id: string; teams: string[]; cycleId: number };
const sample: Leader[] = [
  "abde9124",
  "069b1646",
  "be736f12",
  "f432ef01",
  "bbcde012",
].map((key, i) => ({
  player: "Fan-" + key,
  points: [120, 80, 70, 50, 20][i],
  rank: i + 1,
}));

export default function Page() {
  const [id, choose] = useState("");
  const fixtures = useRead("/matches", 15000);
  const matches: Match[] = demo ? samples : fixtures.data?.matches || [];
  const match = matches.find((m) => m.id === id);
  return (
    <div className="lb">
      <div className="lb-row">
        <h1>Leaderboard</h1>
        <Link href="/predictions">
          My predictions <ArrowUpRight />
        </Link>
      </div>
      <div className="lb-tabs" aria-label="Ranking scope">
        <button aria-pressed={!match} onClick={() => choose("")}>
          <Globe2 /> Global
        </button>
        {matches.map((m) => (
          <button
            key={m.id}
            aria-pressed={match === m}
            onClick={() => choose(m.id)}
            title={m.id}
          >
            {m.teams.map((t) => (
              <span key={t}>
                <Flag id={t} />
                {t}
              </span>
            ))}
            {matches.filter((x) => x.teams.join() === m.teams.join()).length >
              1 && <small>{m.id}</small>}
          </button>
        ))}
      </div>
      {fixtures.isError && (
        <button onClick={() => fixtures.refetch()}>
          Match list unavailable · Retry
        </button>
      )}
      <Standings key={match?.id || "global"} match={match} />
    </div>
  );
}

function Standings({ match }: { match?: Match }) {
  const token = useContext(auth);
  const [term, setTerm] = useState("");
  const [limit, show] = useState(10);
  const online = useRoom(match);
  const board = useRead(
    match
      ? "/matches/" + encodeURIComponent(match.id) + "/leaderboard"
      : "/leaderboard/global",
    online ? 15000 : 6000,
  );
  const user = useRead(token ? "/auth/me" : "", 0, token);
  const stats = useRead(token ? "/predictions/me/stats" : "", 12000, token);
  const s = demo ? { points: 80, correct: 8, settled: 14 } : stats.data;
  const rows: Leader[] = demo ? sample : board.data?.leaders || [];
  const mine = personal(
    rows,
    demo ? "069b1646" : user.data?.user?.id,
    match ? undefined : s?.points,
  );
  const filtered = search(rows, term, mine);
  const title = match
    ? match.teams.join(" vs ") +
      " · Cycle " +
      (board.data?.cycle ?? match.cycleId)
    : "Global standings";
  if (!demo && board.isLoading)
    return (
      <div role="status" className="panel lb-loading">
        Loading standings…
      </div>
    );
  if (!demo && board.isError && !board.data)
    return (
      <button className="panel lb-loading" onClick={() => board.refetch()}>
        Rankings unavailable · Retry
      </button>
    );
  return (
    <>
      <div className="lb-top">
        <Podium rows={rows} mine={mine} />
        <div className="panel lb-me">
          <h3>
            <Target /> Your standing
          </h3>
          <small>{title}</small>
          <div className="lb-rank">{mine ? "#" + mine.rank : "—"}</div>
          <b>
            {mine
              ? display(mine)
              : user.isError
                ? "Account unavailable"
                : "No confirmed top 100 rank"}
          </b>
          <div className="lb-stats">
            <div>
              <small>{match ? "Match" : "Total"} points</small>
              <strong>
                {match ? (mine?.points ?? "—") : (s?.points ?? "—")}
              </strong>
            </div>
            <div>
              <small>Lifetime accuracy</small>
              <strong>
                {s?.settled
                  ? Math.round((100 * s.correct) / s.settled) + "%"
                  : "—"}
              </strong>
            </div>
          </div>
          <Link
            href={
              match
                ? "/matches/" + encodeURIComponent(match.id) + "/predict"
                : "/matches"
            }
          >
            Make a prediction <ArrowUpRight />
          </Link>
        </div>
      </div>
      <div className="panel lb-list">
        <div className="lb-row">
          <div>
            <h3>
              <Trophy />
              {title}
            </h3>
            <small role="status">
              {rows.length} shown · Top 100 ·{" "}
              {demo
                ? "Preview"
                : board.isError
                  ? "Refresh failed · Showing saved results"
                  : online
                    ? "Live updates"
                    : "Refreshes every 6s"}
            </small>
          </div>
          <div className="lb-tools">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search player or rank"
                placeholder="Search player or #rank"
                value={term}
                onChange={(e) => {
                  setTerm(e.target.value);
                  show(10);
                }}
              />
            </label>
            {!demo && (
              <button
                aria-label="Refresh standings"
                disabled={board.isFetching}
                onClick={() => {
                  void board.refetch();
                  if (token) void stats.refetch();
                }}
              >
                <RefreshCw />
              </button>
            )}
          </div>
        </div>
        <div className="lb-grid lb-head">
          <span>Rank</span>
          <span>Player</span>
          <span>Achievement</span>
          <span>Points</span>
        </div>
        {filtered.slice(0, limit).map((r) => (
          <div key={r.rank} className="lb-grid lb-entry" data-you={r === mine}>
            <b>#{r.rank}</b>
            <div className="lb-player">
              <span className="lb-icon">{display(r)[0]}</span>
              <div>
                <b>{display(r)}</b>
                {r === mine && <em>You</em>}
                <small>{badge(r)}</small>
              </div>
            </div>
            <span className="lb-badge">
              <Award />
              {badge(r)}
            </span>
            <strong>{r.points}</strong>
          </div>
        ))}
        {!filtered.length && (
          <div className="empty">
            {rows.length ? "No matching players" : "No settled predictions yet"}
          </div>
        )}
        {filtered.length > limit && (
          <button className="lb-more" onClick={() => show(limit + 10)}>
            Show more players
          </button>
        )}
      </div>
    </>
  );
}
