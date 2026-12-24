"use client";
import { useParams, useSelectedLayoutSegment } from "next/navigation";
import { Arena } from "../../../components/centre/arena";
import "../../../components/centre/centre.css";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRoom, useRead, demo } from "../../../api";
import { samples, example } from "../../../data";
import { Hero } from "../../../components/hero";
import { Room } from "../../../room";
import { Empty } from "../../../components/common";
const tabs = [
  ["", "Commentary"],
  ["scorecard", "Scorecard"],
  ["predict", "Predict"],
  ["chat", "Live chat"],
  ["analyst", "Ask AI"],
  ["standings", "Leaderboard"],
];
export default function MatchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { id } = useParams<{ id: string }>(),
    tab = useSelectedLayoutSegment() || "";
  const list = useRead("/matches", 8000),
    m = (demo ? samples : list.data?.matches)?.find((x: any) => x.id === id);
  const online = useRoom(m);
  const root = "/matches/" + encodeURIComponent(id);
  const start = Math.max(0, Math.floor(((m?.lastSeq || 0) - 20) / 10) * 10);
  const recent = useRead(m ? root + "/balls?since=" + start : "", 5000);
  const back = (
    <Link className="back" href="/matches">
      <ArrowLeft /> All matches
    </Link>
  );
  if (!m)
    return (
      <>
        {back}
        <Empty
          text={
            list.isLoading
              ? "Loading match…"
              : list.isError
                ? "Gateway unavailable"
                : "Match unavailable"
          }
        />
      </>
    );
  const balls: any[] = demo
    ? example(m).balls
    : [...(recent.data?.balls || [])]
        .reverse()
        .filter((b) => b.cycle === m.cycleId && b.seq <= m.lastSeq);
  const current = balls
    .filter((b) => b.innings === m.innings && b.over === balls[0]?.over)
    .reverse();
  return (
    <div className="room kc">
      {back}
      <Arena key={id + ":" + m.cycleId} m={m} balls={balls} tab={tab}>
        <Hero m={m} online={online} current={current} />
        <div className="panel board">
          <div className="tabs">
            {tabs.map(([key, title]) => (
              <Link
                key={key}
                scroll={false}
                className={key === tab ? "chosen" : ""}
                href={root + (key ? "/" + key : "")}
              >
                {title}
              </Link>
            ))}
          </div>
          <Room.Provider value={{ m, balls, error: recent.isError }}>
            {children}
          </Room.Provider>
        </div>
      </Arena>
    </div>
  );
}
