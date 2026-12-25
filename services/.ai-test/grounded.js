"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusal = void 0;
exports.groundedAnswer = groundedAnswer;
exports.deliveryChoices = deliveryChoices;
exports.inningsHighlights = inningsHighlights;
exports.selectIndex = selectIndex;
const gemini_1 = require("./gemini");
exports.refusal = "I can't answer that from the stored match data. Ask about the score, runs, wickets, top scorer, bowling figures or chase.";
const players = (data) => Array.isArray(data) ? data.filter((p) => !!p && typeof p.id === 'string' && Number.isFinite(p.runs) &&
    Number.isFinite(p.balls)) : [];
const over = (balls) => Math.floor(balls / 6) + '.' + balls % 6;
function batting(i) {
    const active = players(i.batters).filter(p => p.balls > 0 || p.runs > 0);
    if (!active.length)
        return undefined;
    const runs = Math.max(...active.map(p => p.runs));
    const best = active.filter(p => p.runs === runs);
    return 'Top scorer' + (best.length > 1 ? 's' : '') + ': ' +
        best.map(p => p.id + ' (' + p.runs + ' off ' + p.balls + ' balls)').join(', ') + '.';
}
function bowling(i) {
    const active = players(i.bowlers).filter(p => p.balls > 0 || p.runs > 0 || (p.wickets ?? 0) > 0);
    if (!active.length)
        return undefined;
    const most = Math.max(...active.map(p => p.wickets ?? 0));
    const best = active.filter(p => (p.wickets ?? 0) === most);
    return 'Leading wicket-taker' + (best.length > 1 ? 's' : '') + ': ' +
        best.map(p => p.id + ' (' + (p.wickets ?? 0) + '/' + p.runs + ', ' + over(p.balls) + ' overs)').join(', ') + '.';
}
function groundedAnswer(facts, question) {
    if (!facts || typeof facts !== 'object')
        return;
    const wrapper = facts;
    const s = wrapper.state ?? facts;
    if (!s.innings)
        return;
    let q = question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
        .replace(/^(please |tell me |show me |what is |what are |who is |whos |who was |the )+/, '')
        .replace(/ (right now|now|please|pls)$/, '');
    let i = s.innings;
    // Explicit innings selector; never mix statistics from separate innings or matches.
    const first = / (?:in (?:the )?)?(?:first innings|innings 1)$/.test(q);
    const second = / (?:in (?:the )?)?(?:second innings|innings 2)$/.test(q);
    const match = / (?:in (?:the |this )?)?(?:whole match|match)$/.test(q);
    q = q.replace(/ (?:in (?:the |this )?)?(?:first innings|innings 1|second innings|innings 2|whole match|match)$/, '');
    if (first && i.number !== 1) {
        if (!s.first)
            return 'First innings statistics are unavailable.';
        i = s.first;
    }
    if (second && i.number !== 2)
        return 'The second innings has not started.';
    if (/^(top scorer|highest scorer|highest run scorer|leading run scorer|who scored (?:the )?most runs|most runs|best batter|top batter)$/.test(q)) {
        if (match && s.first && s.innings.number === 2) {
            const a = players(s.first.batters), b = players(s.innings.batters);
            return batting({ ...i, batters: [...a, ...b] }) ?? 'No batting figures yet.';
        }
        return batting(i) ?? 'No batting figures yet.';
    }
    if (/^(top bowler|best bowler|leading wicket taker|top wicket taker|who took (?:the )?most wickets|most wickets|highest wicket taker)$/.test(q)) {
        if (match && s.first && s.innings.number === 2) {
            return bowling({ ...i, bowlers: [...players(s.first.bowlers), ...players(s.innings.bowlers)] }) ?? 'No bowling figures yet.';
        }
        return bowling(i) ?? 'No bowling figures yet.';
    }
    if (/^(?:how many )?wickets(?: lost| down)?$/.test(q))
        return i.battingTeam + ' have lost ' + i.wickets + ' wickets.';
    if (/^(?:how many )?wickets (?:left|in hand)$/.test(q))
        return i.battingTeam + ' have ' + Math.max(0, 10 - i.wickets) + ' wickets in hand.';
    if (/^(?:current |live )?score$/.test(q))
        return (0, gemini_1.score)({ ...s, innings: i });
}
function deliveryChoices(b) {
    const bits = [];
    if (b.isWicket)
        bits.push('Wicket' + (b.dismissal ? ' (' + b.dismissal.replace(/_/g, ' ').toLowerCase() + ')' : '') + '!');
    if (b.wides)
        bits.push(b.wides + (b.wides === 1 ? ' wide.' : ' wides.'));
    if (b.noBalls)
        bits.push('No-ball.');
    if (b.byes)
        bits.push(b.byes + ' bye' + (b.byes === 1 ? '.' : 's.'));
    if (b.legByes)
        bits.push(b.legByes + ' leg bye' + (b.legByes === 1 ? '.' : 's.'));
    if (b.batRuns === 4)
        bits.push('Four!');
    if (b.batRuns === 6)
        bits.push('Six!');
    const result = b.runs === 0 ? 'No runs.' : b.runs + (b.runs === 1 ? ' run.' : ' runs.');
    const detail = bits.join(' ');
    return [(0, gemini_1.line)(b), [detail, result].filter(Boolean).join(' '),
        [result, detail].filter(Boolean).join(' ')];
}
function inningsHighlights(b, s) {
    if (!b.inningsComplete || b.innings !== s.innings.number)
        return [];
    const i = s.innings;
    const final = i.battingTeam + ' finished on ' + i.runs + '/' + i.wickets + ' in ' + over(i.legalBalls) + ' overs.';
    const pace = i.legalBalls ? 'Run rate: ' + (6 * i.runs / i.legalBalls).toFixed(2) + ' runs per over.' : 'No legal deliveries recorded.';
    const context = s.result ? 'Result: ' + s.result + '.' : 'Chase target: ' + (i.runs + 1) + '.';
    const bat = batting(i) ?? pace;
    const bowl = bowling(i) ?? context;
    const a = [final, bat, bowl];
    const c = [final, context, pace];
    return [a, c, [final, bat, context]];
}
function selectIndex(text, length) {
    const v = text.trim();
    if (!/^[1-9]$/.test(v))
        return;
    const index = Number(v) - 1;
    return index < length ? index : undefined;
}
