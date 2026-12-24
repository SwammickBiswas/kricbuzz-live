"use client";
import { useMatch } from "../../../room";
import { Commentary } from "../../../components/commentary";
export default function Page() {
  const room = useMatch();
  return <Commentary {...room} />;
}
