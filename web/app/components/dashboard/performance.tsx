import { useContext } from "react";
import { ArrowUpRight, Target, Trophy, ChartNoAxesColumn } from "lucide-react";
import Link from "next/link";
import { auth } from "../../providers";
import { useRead, demo } from "../../api";
export function Performance() {
  const token = useContext(auth);
  const me = useRead(token ? "/auth/me" : "", 0, token);
  const totals = useRead(token ? "/predictions/me/stats" : "", 15000, token);
  const leaders = useRead("/leaderboard/global", 15000);
  const s = demo ? { points: 60, settled: 10, correct: 6 } : totals.data;
  const id = me.data?.user?.id;
  const rows = id
    ? leaders.data?.leaders?.filter(
        (r: { player: string }) => r.player === "Fan-" + id.slice(0, 8),
      )
    : [];
  const rank = demo
    ? 1
    : rows?.length === 1 && rows[0].points === s?.points
      ? rows[0].rank
      : null;
  return (
    <div className="panel kd-perf">
      <h3>
        <Target /> My performance
      </h3>
      <div className="kd-points">
        <div>
          <small>Total points</small>
          <strong>{s?.points ?? "—"}</strong>
        </div>
        <div className="kd-cup">
          <Trophy />
        </div>
      </div>
      <div className="kd-stats">
        <div title="Global top 100. A dash means no verified rank.">
          <small>Global rank</small>
          <b>{rank ? "#" + rank : "—"}</b>
        </div>
        <div>
          <small>Accuracy</small>
          <b>
            {s?.settled ? Math.round((100 * s.correct) / s.settled) + "%" : "—"}
          </b>
        </div>
        <div>
          <small>Correct</small>
          <b>{s ? s.correct + " / " + s.settled : "—"}</b>
        </div>
      </div>
      <Link href="/predictions">
        <ChartNoAxesColumn /> My predictions <ArrowUpRight className="push" />
      </Link>
    </div>
  );
}
