"use client";
import { useMatch } from "../../../../room";
import { Talk } from "../../../../components/conversation";
export default function Page() {
  const room = useMatch();
  return <Talk m={room.m} ai />;
}
