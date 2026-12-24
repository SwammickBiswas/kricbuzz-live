"use client";
import { useMatch } from "../../../../room";
import { Leaders } from "../../../../components/leaders";
export default function Page() {
  const room = useMatch();
  return <Leaders root={"/matches/" + room.m.id} />;
}
