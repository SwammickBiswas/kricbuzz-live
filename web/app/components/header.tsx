"use client";
import Link from "next/link";
import { useState, useEffect, useContext } from "react";
import { UserButton } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { auth, Sign } from "../providers";
import { useRead } from "../api";
import {
  Radio,
  Target,
  Trophy,
  Moon,
  Sun,
  Settings2,
  UserRound,
} from "lucide-react";
const links = [
  ["Matches", Radio, "/matches"],
  ["Predictions", Target, "/predictions"],
  ["Leaderboard", Trophy, "/leaderboard"],
] as const;
export function Header() {
  const path = usePathname(),
    page = path.split("/")[1],
    token = useContext(auth);
  const admin = useRead(token ? "/simulations" : "", 0, token);
  const [dark, set] = useState(false);
  useEffect(() => {
    const sync = () => set(localStorage.theme === "dark");
    sync();
    window.addEventListener("kric-theme", sync);
    return () => window.removeEventListener("kric-theme", sync);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  return (
    <header>
      <div className="wrap top">
        <Link href="/matches" className="brand">
          <img src="/icon.svg" alt="" />
          Kricbuzz
        </Link>
        <nav>
          {links.map(([text, Icon, url]) => (
            <Link
              key={url}
              className={
                (page ? path.startsWith(url) : url === "/matches")
                  ? "active"
                  : ""
              }
              href={url}
            >
              <Icon />
              {text}
            </Link>
          ))}
        </nav>
        <div className="row tools">
          {admin.data && (
            <Link href="/admin" title="Simulator">
              <Settings2 />
            </Link>
          )}
          <button
            aria-label="Toggle theme"
            onClick={() => {
              localStorage.theme = dark ? "light" : "dark";
              window.dispatchEvent(new Event("kric-theme"));
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {token ? (
            <>
              <Link href="/profile" aria-label="Profile">
                <UserRound />
              </Link>
              <UserButton />
            </>
          ) : (
            <Sign />
          )}
        </div>
      </div>
    </header>
  );
}
