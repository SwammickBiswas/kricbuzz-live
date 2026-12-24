"use client";
import { useMatch } from "../../../../room";
import { Pick } from "../../../../components/prediction";
export default function Page() {
  const room = useMatch();
  return <Pick m={room.m} />;
}
