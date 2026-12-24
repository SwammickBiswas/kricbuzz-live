import type { Game } from './gemini';
import { shortAnswer } from './short-answer';

function words(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(?:please|pls) /, '').replace(/ (?:please|pls)$/, '');
}

export function isRefresh(text: string) {
  return /^(?:(?:and|what about|how about|what is it|what s it|how many|how much) )?(?:now|right now|currently|again|latest|update|update me|refresh|same|same again|abhi|ab kitne)$/.test(words(text));
}

export function recentScope(matchId: string, userId: string, cycle: number, seq: number) {
  return {
    where: {
      matchId, userId, cycle, asOfSeq: { lte: seq },
      createdAt: { gte: new Date(Date.now() - 15 * 60_000) }
    },
    orderBy: [{ createdAt: 'desc' as const }, { asOfSeq: 'desc' as const }],
    select: { question: true as const },
    take: 20,
  };
}

export function resolveQuestion(text: string, history: {question: string}[]) {
  if (!isRefresh(text)) return text;
  return history.find(row => !isRefresh(row.question))?.question ?? 'score';
}

type Snapshot = Game & { oversLimit?: number; teams?: {name:string}[] };
const countries: Record<string,string> = {
  australia:'AUS', india:'IND', pakistan:'PAK', england:'ENG', 'new zealand':'NZ',
  'south africa':'SA', bangladesh:'BAN', 'sri lanka':'SL', ireland:'IRE',
  afghanistan:'AFG', zimbabwe:'ZIM'
};

export function answerLive(s: Snapshot, topic: string, refresh: boolean) {
  const q = words(topic).replace(/ (?:now|right now)$/, '');
  const i = s.innings;
  const left = Math.max(0, (s.oversLimit ?? 0) * 6 - i.legalBalls);
  const chasing = s.phase === 'LIVE' && i.number === 2 && i.target != null && !!s.oversLimit;
  const need = Math.max(0, (i.target ?? 0) - i.runs);
  const wickets = 10 - i.wickets;
  const unit = (n:number, label:string) => n+' '+label+(n===1?'':'s');
  const situation = i.battingTeam+' need '+unit(need,'run')+' from '+unit(left,'ball')+
    ' with '+unit(wickets,'wicket')+' in hand.';
  const alias = /^(?:how many|how much|what do (?:they|we)) (?:more )?(?:runs? )?(?:do (?:we|they) )?(?:need|needed|required)(?: to win)?$/.test(q)
    ? 'need' : /^(?:balls? to go|balls? remaining|how many balls? are left)$/.test(q)
    ? 'balls left' : /^(?:how fast|runrate|current rr)$/.test(q) ? 'rr' : q;
  if (/^(?:best batsman|best batter|top scorer|highest scorer|who is (?:the )?(?:best batsman|top scorer|highest scorer))$/.test(q)) {
    const rows = (i.batters ?? []) as {id:string; runs:number; balls:number}[];
    const ranked = rows.filter(p => p.balls || p.runs).sort((a,b) => b.runs-a.runs);
    if (!ranked.length) return 'No batting figures yet for this innings.';
    const leaders = ranked.filter(p => p.runs === ranked[0].runs);
    return 'Top score this innings · '+leaders.map(p => p.id+' '+p.runs+' ('+p.balls+' balls)').join(', ')+'.';
  }
  const boundary = /^(?:how many )?(sixes|6s|fours|4s)(?: needed|required| to win| do they need| do we need)?(?: to win)?$/.exec(q);
  if (boundary && /need|required|to win/.test(q)) {
    if (!chasing) return shortAnswer(s,'target');
    const six = ['sixes','6s'].includes(boundary[1]);
    const count = Math.ceil(need/(six?6:4));
    const label = six ? (count===1?'six':'sixes') : (count===1?'four':'fours');
    return situation+' With only '+(six?'sixes':'fours')+', that takes '+count+' '+label+
      (count>left?' — more than the legal balls remaining.':'.');
  }
  const can = /^can ([a-z ]+) (?:still )?win(?: this)?$/.exec(q);
  if (can || /^(?:who is winning|who s winning|who will win|winning|win probability)$/.test(q)) {
    if (can && !['we','they','either team'].includes(can[1])) {
      const code = countries[can[1]] ?? can[1].toUpperCase();
      if (!s.teams?.some(t => t.name === code)) return undefined;
    }
    if (!chasing || !left || !i.legalBalls) return shortAnswer(s,'winner');
    const pace = i.runs*left - need*i.legalBalls;
    const trend = pace>0?'ahead of':pace<0?'behind':'on';
    return situation+' At '+(i.runs*6/i.legalBalls).toFixed(2)+' per over versus '+
      (need*6/left).toFixed(2)+' required, the chase is '+trend+' the required pace. The result is still open.';
  }
  const result = shortAnswer(s, alias);
  if (refresh && chasing && result?.includes('left in this innings')) return situation;
  return result;
}
