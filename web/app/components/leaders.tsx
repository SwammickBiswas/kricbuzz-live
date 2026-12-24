"use client";
import { demo, useRead } from "../api";
import { Empty } from "./common";
import { display } from "./rankings/model";
import { Trophy } from "lucide-react";
export function Leaders({ root }: any) {
  const q = useRead(
    root ? root + "/leaderboard" : "/leaderboard/global",
    15000,
  );
  const rows = demo
    ? ["Aarav", "Maya", "Sam"].map((player, i) => ({
        player,
        rank: i + 1,
        points: 120 - 20 * i,
      }))
    : q.data?.leaders || [];
  return (
    <div className="panel pad">
      <h3>
        <Trophy />
        {root ? "Match leaderboard" : "Global leaderboard"}
      </h3>
      {!rows.length && (
        <Empty
          text={
            q.isError ? "Rankings unavailable" : "No settled predictions yet"
          }
        />
      )}
      {rows.map((p: any, i: number) => (
        <div key={i} className="row entry">
          <span>#{p.rank}</span>
          {display(p)}
          <b className="push">{p.points} pts</b>
        </div>
      ))}
    </div>
  );
}
