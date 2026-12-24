"use client";
import { useMatch } from "../../../../room";
import { Cards } from "../../../../components/scorecard";
import { demo, useRead } from "../../../../api";
import { example } from "../../../../data";
export default function Page() {
  const room = useMatch();
  const q = useRead("/matches/" + room.m.id + "/scorecard", 10000);
  return (
    <Cards cards={demo ? example(room.m).scorecard : q.data?.scorecard || []} />
  );
}
