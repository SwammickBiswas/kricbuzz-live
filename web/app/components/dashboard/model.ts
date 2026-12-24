import { useEffect, useState, useRef } from "react";
import { useRead } from "../../api";
import { name } from "../common";
export type Match = {
  id: string;
  teams: string[];
  battingTeam: string;
  oversLimit: number;
  innings: number;
  cycleId: number;
  lastSeq: number;
  firstWickets?: number;
  status: string;
  score: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number | string;
    remaining: number;
    needed: number | null;
    target: number | null;
    result?: string;
    freeHit?: boolean;
  };
};
export const filters = ["All", "Live", "Upcoming", "Finished"] as const;
export function phase(m: Match) {
  if (m.status === "FINISHED") return "Finished";
  if (m.lastSeq === 0 || ["UPCOMING", "SCHEDULED"].includes(m.status))
    return "Upcoming";
  return "Live";
}
export const format = (m: Match) =>
  m.oversLimit === 20 ? "T20" : m.oversLimit + " overs";
export function situation(m: Match) {
  const s = m.score;
  if (phase(m) === "Finished") return s.result || "Match complete";
  if (phase(m) === "Upcoming") return "Awaiting the first ball";
  if (m.status === "BREAK")
    return "Innings break · " + (s.runs + 1) + " to win";
  if (s.needed != null)
    return (
      name(m.battingTeam) +
      " need " +
      s.needed +
      " from " +
      s.remaining +
      " balls"
    );
  return name(m.battingTeam) + " batting · " + s.remaining + " balls left";
}
export function useDetails(m: Match) {
  const path = "/matches/" + encodeURIComponent(m.id);
  const live = phase(m) === "Live";
  const viewers = useRead(live ? path + "/viewers" : "", 20000);
  const questions = useRead(
    live && m.status === "LIVE" ? path + "/questions" : "",
    4000,
  );
  const card = useRead(m.innings === 2 ? path + "/scorecard" : "", 60000);
  const first =
    card.data?.cycleId === m.cycleId ? card.data.scorecard?.[0] : undefined;
  const previous = useRef(m.lastSeq);
  const [flash, setFlash] = useState("");
  const [since, setSince] = useState<number | null>(null);
  useEffect(() => {
    if (previous.current !== m.lastSeq && m.lastSeq > 0)
      setSince(m.lastSeq - 1);
    previous.current = m.lastSeq;
  }, [m.lastSeq]);
  const event = useRead(since !== null ? path + "/balls?since=" + since : "");
  const b = event.data?.balls?.find(
    (v: { seq: number }) => v.seq === m.lastSeq,
  );
  useEffect(() => {
    const text = b?.isWicket
      ? "Wicket"
      : b?.batRuns === 6
        ? "Six!"
        : b?.batRuns === 4
          ? "Four!"
          : "";
    setFlash(text);
    const timer = setTimeout(() => setFlash(""), 2100);
    return () => clearTimeout(timer);
  }, [b?.seq]);
  const q = questions.data?.questions?.[0];
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!q) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [q?.closesAt]);
  const left =
    q &&
    now &&
    q.cycle === m.cycleId &&
    questions.data.seq >= m.lastSeq &&
    !questions.isError
      ? Math.ceil(
          (q.closesAt -
            questions.data.serverNow -
            (now - questions.dataUpdatedAt)) /
            1000,
        )
      : 0;
  return { viewers: viewers.data?.viewers, first, flash, left, over: q?.over };
}
