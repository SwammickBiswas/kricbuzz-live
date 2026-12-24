import { Crown, Trophy, Medal } from "lucide-react";
import Link from "next/link";
import { Leader, nickname } from "./model";

export function Podium({ rows, mine }: { rows: Leader[]; mine?: Leader }) {
  const top = rows.slice(0, 3);
  return (
    <div className="lb-stage" data-size={top.length}>
      <div className="lb-eyebrow">
        <Trophy /> {top.length === 1 ? "Top player" : "Top performers"}
      </div>
      {!top.length ? (
        <div className="lb-zero">
          <Trophy />
          <h2>The podium is open</h2>
          <p>Rankings appear after the first prediction settles.</p>
          <Link href="/matches">Explore matches →</Link>
        </div>
      ) : (
        <div className="lb-podium">
          {top.map((r) => (
            <div key={r.rank} className="lb-place" data-place={r.rank}>
              <div className="lb-medal">
                {r.rank === 1 ? <Crown /> : <Medal />}
                <span>#{r.rank}</span>
              </div>
              <strong>{nickname(r.player)}</strong>
              <small>
                {r === mine ? "You · " : ""}
                {["Gold", "Silver", "Bronze"][r.rank - 1]}
              </small>
              <div className="lb-step">
                <b>{r.points}</b> pts
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
