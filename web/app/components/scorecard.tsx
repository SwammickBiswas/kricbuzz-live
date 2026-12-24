"use client";
import { playerLabel } from "../players";
import { name, Empty, Flag } from "./common";

export function Cards({ cards }: any) {
  if (!cards.length) return <Empty text="No scorecard yet" />;
  return cards.map((c: any) => (
    <div className="pad" key={c.battingTeam}>
      <h3>
        <Flag id={c.battingTeam} />
        {name(c.battingTeam)} · {c.runs}/{c.wickets} ({c.overs})
      </h3>
      {["batters", "bowlers"].map(
        (k, i) =>
          c[k] && (
            <div key={k} className="kc-table">
              <table>
                <thead>
                  <tr>
                    {(i
                      ? ["Bowler", "O", "W", "R", "Econ"]
                      : ["Batter", "R", "B", "4s", "6s", "SR"]
                    ).map((a) => (
                      <th key={a}>{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c[k].map((p: any) => (
                    <tr key={p.id || p.name}>
                      {(i
                        ? [playerLabel(p), p.overs, p.wickets, p.runs, p.economy]
                        : [playerLabel(p),
                            p.runs,
                            p.balls,
                            p.fours,
                            p.sixes,
                            p.strikeRate,
                          ]
                      ).map((v, j) => (
                        <td key={j}>{v ?? "–"}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ),
      )}
      {c.extras != null && (
        <div className="kc-extras">
          Extras ·{" "}
          {typeof c.extras === "object"
            ? Object.entries(c.extras)
                .map(([k, v]) => k + " " + v)
                .join(" · ")
            : c.extras}
        </div>
      )}
    </div>
  ));
}
