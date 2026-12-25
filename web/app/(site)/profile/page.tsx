"use client";
import { useClerk, useUser } from "@clerk/nextjs";
import { useContext, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  Award,
  Settings,
  Target,
  Trophy,
  Flame,
  Medal,
  History,
  ArrowUpRight,
} from "lucide-react";
import { auth } from "../../providers";
import { demo, useRead } from "../../api";
import { Flag, name } from "../../components/common";
import {
  summary,
  preview,
  PickRow,
  ranges,
  identity,
  result,
  Fixture,
} from "../../components/picks/model";
import { nickname, personal } from "../../components/rankings/model";
import { Activity } from "../../components/fan/activity";
import { Settings as Preferences } from "../../components/fan/settings";
import { samples } from "../../data";
import "./fan.css";

export default function Page() {
  return demo ? (
    <Profile person={{ fullName: "Cricket fan" }} />
  ) : (
    <Connected />
  );
}
function Connected() {
  const { user } = useUser();
  const clerk = useClerk();
  return <Profile person={user} manage={() => clerk.openUserProfile()} />;
}
function Profile({ person, manage }: { person: any; manage?: () => void }) {
  const token = useContext(auth),
    cache = useQueryClient();
  const path = "/predictions/me/profile";
  const profile = useRead(token ? path : "", 0, token);
  const me = useRead(token ? "/auth/me" : "", 0, token);
  const stats = useRead(token ? "/predictions/me/stats" : "", 12000, token);
  const history = useRead(token ? "/predictions/me" : "", 12000, token);
  const leaders = useRead("/leaderboard/global", 12000);
  const fixtures = useRead("/matches", 30000);
  const [sample, setSample] = useState({
    nickname: "Royal Finisher 49",
    team: "IND",
    activity: [],
  });
  const prefs = demo ? sample : profile.data;
  const id = demo ? "069b1646" : me.data?.user?.id;
  const fallback = id ? nickname("Fan-" + id.slice(0, 8)) : "Cricket fan";
  const rows: PickRow[] = demo ? preview : history.data || [];
  const {streak,trend,pts,hits}=summary(rows);
  const s = demo?{points:pts,settled:trend.length,correct:hits}:stats.data;
  const rank = demo
    ? 1
    : personal(leaders.data?.leaders || [], id, s?.points)?.rank;
  const matches: Fixture[] = demo ? samples : fixtures.data?.matches || [];
  const badges = [
    ["First hit", s?.correct >= 1],
    ["Half-century", s?.points >= 50],
    ["Centurion", s?.points >= 100],
    [
      "Hat-trick",
      trend.some(
        (_, i) =>
          i >= 2 && trend.slice(i - 2, i + 1).every(v=>v.p.points===10),
      ),
    ],
  ] as const;
  return (
    <div className="fp">
      <div className="fp-split">
        <h1>My profile</h1>
        {manage && (
          <button onClick={manage}>
            <Settings /> Account settings
          </button>
        )}
      </div>
      <div className="fp-hero">
        <div className="fp-face">
          {person?.imageUrl ? <img src={person.imageUrl} alt="" /> : <Trophy />}
        </div>
        <div>
          <small>KRICBUZZ / PLAYER PROFILE</small>
          <h2>{prefs?.nickname || fallback}</h2>
          <span>
            {person?.fullName || person?.firstName}
            {person?.createdAt &&
              " · Member since " +
                new Date(person.createdAt).toLocaleDateString("en-IN", {
                  month: "short",
                  year: "numeric",
                })}
          </span>
          {prefs?.team && (
            <b>
              <Flag id={prefs.team} />
              Backing {name(prefs.team)}
            </b>
          )}
        </div>
        <Link href="/leaderboard">
          Leaderboard <ArrowUpRight />
        </Link>
      </div>
      <div className="fp-metrics">
        <article className="panel">
          <Trophy />
          Total points<strong>{s?.points ?? "—"}</strong>
          <small>All matches</small>
        </article>
        <article className="panel">
          <Target />
          Accuracy
          <strong>
            {s?.settled ? Math.round((s.correct * 100) / s.settled) + "%" : "—"}
          </strong>
          <small>
            {s
              ? s.correct + " of " + s.settled + " correct"
              : "Awaiting statistics"}
          </small>
        </article>
        <article className="panel">
          <Medal />
          Global rank<strong>{rank ? "#" + rank : "—"}</strong>
          <small>Global top 100</small>
        </article>
        <article className="panel">
          <Flame />
          Win streak
          <strong>
            {demo || history.data
              ? streak +
                (streak > 0 && streak === trend.length && s?.settled > streak
                  ? "+"
                  : "")
              : "—"}
          </strong>
          <small>Latest 50 picks</small>
        </article>
      </div>
      <div className="fp-grid">
        <div>
          {prefs ? (
            <Activity days={prefs.activity || []} />
          ) : (
            <button className="panel fp-box" onClick={() => profile.refetch()}>
              {profile.isError
                ? "Profile unavailable · Retry"
                : "Loading profile…"}
            </button>
          )}
          <div className="panel fp-box">
            <div className="fp-split">
              <h3>
                <History /> Recent predictions
              </h3>
              <Link href="/predictions">View all ↗</Link>
            </div>
            {!rows.length && (
              <p>
                {history.isError
                  ? "History unavailable"
                  : history.isLoading
                    ? "Loading…"
                    : "No predictions yet"}
              </p>
            )}
            {rows.slice(0, 5).map((p) => {
              const m = matches.find((m) => m.id === p.matchId);
              return (
                <Link
                  className="fp-pick"
                  key={identity(p)}
                  href={"/matches/" + encodeURIComponent(p.matchId)}
                >
                  <div>
                    <b>{m ? m.teams.join(" vs ") : p.matchId}</b>
                    <small>
                      Innings {p.innings} · Over {p.over} ·{" "}
                      {ranges[p.bucket] || p.bucket} runs
                    </small>
                  </div>
                  <strong>
                    {p.points == null ? result(p) : p.points + " pts"}
                  </strong>
                </Link>
              );
            })}
          </div>
        </div>
        <div>
          <Preferences
            key={prefs ? "loaded" : "loading"}
            profile={prefs}
            fallback={fallback}
            save={(data) => {
              if (demo) setSample({ ...sample, ...data });
              else cache.setQueryData([path], { ...prefs, ...data });
            }}
          />
          <div className="panel fp-box">
            <h3>
              <Award /> Achievements
            </h3>
            {badges.map(([title, earned]) => (
              <div className="fp-badge" key={title} data-earned={earned}>
                <Medal />
                {title}
                <small>
                  {earned
                    ? "Earned"
                    : !s || history.isError
                      ? "Unavailable"
                      : "Locked"}
                </small>
              </div>
            ))}
            <p>
              Hat-trick tracks three consecutive wins in your latest 50 picks.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
