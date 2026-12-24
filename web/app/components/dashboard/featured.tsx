import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight, Radio } from "lucide-react";
import { Flag, name } from "../common";
import { format, phase, situation, type Match } from "./model";
export function Featured({
  m,
  total,
  move,
}: {
  m: Match;
  total: number;
  move: (n: number) => void;
}) {
  const s = m.score,
    other = m.teams.find((t) => t !== m.battingTeam) || "",
    up = phase(m) === "Upcoming";
  return (
    <div className="kd-feature">
      <div className="row kd-top">
        <span>
          <Radio /> Featured
        </span>
        {format(m)} <b>·</b>{" "}
        {up
          ? "Upcoming"
          : m.status === "BREAK"
            ? "Innings break"
            : phase(m) === "Finished"
              ? "Final"
              : m.innings === 1
                ? "1st innings"
                : "2nd innings"}
        {total > 1 && (
          <div className="row push">
            <button aria-label="Previous fixture" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button aria-label="Next fixture" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div className="kd-pair">
        <Flag id={m.battingTeam} />
        {name(m.battingTeam)} <span>vs</span> <Flag id={other} />
        {name(other)}
      </div>
      {!up && (
        <div className="kd-numbers" key={m.id + "-" + m.lastSeq}>
          {s.runs}/{s.wickets} <span>({s.overs})</span>
        </div>
      )}
      <div className="kd-line">{situation(m)}</div>
      <div className="kd-action">
        <Link href={"/matches/" + m.id}>
          Match centre <ArrowRight />
        </Link>
        {!up && (
          <>
            {s.target != null && (
              <span>
                Target <b>{s.target}</b>
              </span>
            )}
            <span>
              CRR <b>{Number(s.runRate || 0).toFixed(2)}</b>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
