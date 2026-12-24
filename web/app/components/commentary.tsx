"use client";
import { playerText } from "../players";
import { useState } from "react";
import { useRead } from "../api";
import { Sparkles, ChevronDown } from "lucide-react";
import { Empty, Chip } from "./common";
export function Commentary({
  m,
  balls,
  error,
}: {
  m: any;
  balls: any[];
  error: boolean;
}) {
  const feed = useRead("/matches/" + m.id + "/ai/feed", 15000),
    cycle = m.cycleId;
  const [more, show] = useState(false);
  return (
    <>
      {feed.data?.summary?.cycle === cycle && (
        <div className="summary">
          <Sparkles />
          {playerText(feed.data.summary.text)}
        </div>
      )}
      {!balls.length && (
        <Empty
          text={error ? "Ball feed unavailable" : "Waiting for deliveries"}
        />
      )}
      {balls.slice(0, more ? 25 : 7).map((b) => (
        <div className="delivery" key={b.seq}>
          <strong>{b.score?.overs}</strong>
          <Chip b={b} />
          <div>
            <b>
              {playerText(b.bowler)} to {playerText(b.batter)}
            </b>
            <div>
              {playerText(feed.data?.balls?.find((x: any) => x.seq === b.seq)
                ?.commentary ||
                b.commentary ||
                (b.isWicket ? b.dismissal : b.runs + " runs"))}
            </div>
          </div>
        </div>
      ))}
      {balls.length > 7 && (
        <button className="expand" onClick={() => show(!more)}>
          {more ? "Show fewer" : "Earlier deliveries"}
          <ChevronDown />
        </button>
      )}
    </>
  );
}
