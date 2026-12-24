"use client";
import { createContext, useContext } from "react";
export const Room = createContext<{
  m: any;
  balls: any[];
  error: boolean;
} | null>(null);
export function useMatch() {
  const r = useContext(Room);
  if (!r) throw Error("Missing match");
  return r;
}
