"use client";
import { teams } from "../data";
export const name = (id: string) => teams[id]?.[0] || id;
export function Flag({ id }: { id: string }) {
  return teams[id] ? (
    <img className="flag" alt="" src={"/" + teams[id][1] + ".svg"} />
  ) : (
    <b className="flag">{id.slice(0, 2)}</b>
  );
}
export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
export const ball = (b: any) =>
  b.isWicket ? "W" : b.wides ? "Wd" : b.noBalls ? "Nb" : b.runs;
export function Chip({ b }: any) {
  return <span className={"chip c" + ball(b)}>{ball(b)}</span>;
}
