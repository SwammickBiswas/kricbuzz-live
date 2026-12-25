export type Leader = {
  player: string;
  nickname?: string;
  points: number;
  rank: number;
};
const colors =
  "Jade Royal Scarlet Amber Coral Silver Golden Indigo Ruby Teal Azure Forest Copper Violet Cobalt Crimson".split(
    " ",
  );
const players =
  "Falcon Spinner Striker Panther Tiger Opener Archer Eagle Yorker Hawk Lion Blazer Fox Captain Finisher Keeper".split(
    " ",
  );

export function nickname(player: string) {
  if (!/^Fan-[a-f0-9]{8}$/i.test(player)) return player;
  let n = 17;
  for (const c of player) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return (
    colors[n % 16] +
    " " +
    players[(n >>> 4) % 16] +
    " " +
    (10 + ((n >>> 8) % 90))
  );
}

export function personal(rows: Leader[], id?: string, points?: number) {
  if (!id) return;
  const hits = rows.filter((r) => r.player === "Fan-" + id.slice(0, 8));
  if (hits.length === 1 && (points == null || hits[0].points === points))
    return hits[0];
}

export function badge(r: Leader) {
  if (r.rank === 1) return "Leader";
  if (r.rank <= 3) return "Podium";
  if (r.points >= 100) return "Centurion";
  if (r.points >= 50) return "Half-century";
  return r.points > 0 ? "Points earned" : "On the board";
}

export function search(rows: Leader[], term: string, mine?: Leader) {
  const q = term.trim().toLowerCase();
  return rows.filter(
    (r) =>
      display(r).toLowerCase().includes(q) ||
      (r === mine && q === "you") ||
      "#" + r.rank === q,
  );
}

export function display(r: Leader) {
  return r.nickname || nickname(r.player);
}
