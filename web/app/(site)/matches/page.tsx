"use client";
import { useState } from "react";
import { Search, RefreshCw } from "lucide-react";
import { demo, useRead } from "../../api";
import { samples } from "../../data";
import { name, Empty } from "../../components/common";
import { Card } from "../../components/dashboard/card";
import { Featured } from "../../components/dashboard/featured";
import { Performance } from "../../components/dashboard/performance";
import { phase, filters, type Match } from "../../components/dashboard/model";
import "./dashboard.css";
export default function Dashboard() {
  const q = useRead("/matches", 3000);
  const list: Match[] = (demo ? samples : q.data?.matches || []).filter(
    (m: Match) => m.score && m.teams?.length === 2,
  );
  const [filter, set] = useState<(typeof filters)[number]>("All"),
    [search, find] = useState(""),
    [chosen, choose] = useState("");
  const active = list.filter((m) => phase(m) === "Live");
  const hero = list.find((m) => m.id === chosen) || active[0] || list[0];
  const visible = list.filter(
    (m) =>
      (filter === "All" || phase(m) === filter) &&
      [m.id, ...m.teams, ...m.teams.map(name)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  return (
    <div className="kd">
      <div className="row kd-title">
        <h1>Match centre</h1>
        <span>{active.length} live</span>
        <button
          disabled={q.isFetching || demo}
          className="push"
          onClick={() => q.refetch()}
        >
          <RefreshCw />
          {demo ? "Sample scores" : q.isError ? "Retry connection" : "Refresh"}
        </button>
      </div>
      {q.isError && (
        <p role="alert">
          Unable to refresh scores. Check the gateway connection.
        </p>
      )}
      {q.isLoading ? (
        <div className="kd-skeleton" aria-label="Loading fixtures">
          <div />
          <div />
          <div />
          <div />
          <div />
        </div>
      ) : (
        <>
          <div className="kd-topgrid">
            {hero ? (
              <Featured
                m={hero}
                total={list.length}
                move={(n) =>
                  choose(
                    list[(list.indexOf(hero) + n + list.length) % list.length]
                      .id,
                  )
                }
              />
            ) : (
              <Empty text="No fixtures available" />
            )}
            <Performance />
          </div>
          <div className="kd-tools">
            <div className="kd-filters">
              {filters.map((f) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => set(f)}
                >
                  {f}
                  {f === "All" ? " matches" : ""}
                </button>
              ))}
            </div>
            <label>
              <Search />
              <input
                aria-label="Search teams"
                type="search"
                placeholder="Search teams"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
            </label>
          </div>
          <div className="kd-cards">
            {visible.map((m) => (
              <Card key={m.id} m={m} />
            ))}
          </div>
          {!visible.length && <Empty text="No matches in this view" />}
        </>
      )}
    </div>
  );
}
