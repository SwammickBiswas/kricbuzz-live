"use client";
import highlightStyles from "./innings-highlights.module.css";
import { MomentLine, useMoments } from "./Moments";
import { deliveryLine } from "./deliveryLine";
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
  const {recap,recapSeq}=useMoments();
  const summary=feed.data?.summary;
  const currentSummary=recapSeq>=0 && summary?.cycle===cycle && summary?.seq===recapSeq ? summary.text || recap : recap;
  const [more, show] = useState(false);
  return (
    <>
      {currentSummary && (
        <div className="summary">
          <Sparkles />
          {playerText(currentSummary)}
        </div>
      )}
      {Array.isArray(feed.data?.inningsSummaries) &&
        feed.data.inningsSummaries.filter((report: any) =>
          report.cycle === cycle && Array.isArray(report.highlights) &&
          report.highlights.length === 3).map((report: any) => (
          <section key={report.seq} aria-label={"Innings " + report.innings + " highlights"} className={highlightStyles.card}>
            <h3 className={highlightStyles.heading}><Sparkles aria-hidden="true" /> Innings {report.innings} highlights</h3>
            <ol className={highlightStyles.list}>
              {report.highlights.map((highlight: string, index: number) => (
                <li key={index}>{playerText(highlight)}</li>
              ))}
            </ol>
          </section>
        ))}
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
              {playerText(deliveryLine(b, feed.data?.balls?.find((x: any) => x.seq === b.seq)?.commentary || b.commentary))}
            </div>
            <MomentLine seq={b.seq} />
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
