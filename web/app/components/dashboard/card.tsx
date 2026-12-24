import Link from "next/link";
import { ArrowUpRight, Eye, Timer, Table2 } from "lucide-react";
import { Flag, name } from "../common";
import { format, phase, situation, useDetails, type Match } from "./model";
export function Card({ m }: { m: Match }) {
  const { left, over, flash, viewers, first } = useDetails(m);
  const state = phase(m),
    s = m.score,
    url = "/matches/" + m.id;
  return (
    <article className="kd-card panel">
      <Link href={url} className="kd-main">
        <div className="row kd-info">
          <span data-state={state}>
            <i />
            {m.status === "BREAK" ? "Break" : state}
          </span>
          {format(m)}
          {viewers != null && (
            <span className="row push">
              <Eye />
              {viewers}
            </span>
          )}
          <ArrowUpRight className={viewers == null ? "push" : ""} />
        </div>
        {m.teams.map((team) => {
          const batting = team === m.battingTeam;
          const score = batting ? s : first;
          return (
            <div className="row kd-team" key={team}>
              <Flag id={team} />
              {name(team)}
              {batting && state === "Live" && (
                <span className="kd-bat" title="Batting" />
              )}
              <span className="push" />
              {state === "Upcoming" ? (
                <small>—</small>
              ) : score ? (
                <>
                  <small>({score.overs})</small>
                  <strong key={score.runs + "-" + score.wickets}>
                    {score.runs}/{score.wickets}
                  </strong>
                </>
              ) : s.target ? (
                <strong>
                  {s.target - 1}
                  {m.firstWickets != null ? "/" + m.firstWickets : ""}
                </strong>
              ) : (
                <small>Yet to bat</small>
              )}
            </div>
          );
        })}
        <div className="kd-situation">
          {flash && <b key={m.lastSeq}>{flash}</b>}
          {situation(m)}
        </div>
      </Link>
      <div className="kd-foot">
        <Link href={url + "/scorecard"}>
          <Table2 />
          Scorecard
        </Link>
        {left > 0 ? (
          <Link className="kd-time" href={url + "/predict"}>
            <Timer />
            Over {over} · {left}s
          </Link>
        ) : (
          <Link href={url + (state === "Live" ? "/predict" : "")}>
            {state === "Live" ? "Predict" : "Match centre"}
            <ArrowUpRight />
          </Link>
        )}
      </div>
    </article>
  );
}
