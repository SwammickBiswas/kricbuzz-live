const WS = require('ws');
let seq = Number(process.argv[2] ?? 0),
  attempt = 0,
  stopped = false,
  ws,
  timer;
if (!Number.isInteger(seq) || seq < 0)
  throw Error('Usage: node watch-demo.cjs 61');
function connect() {
  ws = new WS('ws://localhost:4000/ws?matchId=demo&since=' + seq);
  ws.on('open', () => console.log('Connected, replay after', seq));
  ws.on('message', (raw) => {
    const b = JSON.parse(raw);
    if (b.type !== 'ball' || b.seq <= seq) return;
    if (b.seq !== seq + 1) {
      ws.terminate();
      return;
    }
    seq = b.seq;
    attempt = 0;
    console.log(
      '#' + seq,
      'cycle',
      b.cycleId,
      'innings',
      b.innings,
      b.score.runs + '/' + b.score.wickets,
      '(' + b.score.overs + ')',
      b.isWicket ? 'WICKET' : '+' + b.runs,
    );
  });
  ws.on('error', (err) => console.warn(err.message));
  ws.on('close', (code, reason) => {
    if (stopped) return;
    if (code === 1008) {
      console.error(String(reason));
      process.exitCode = 1;
      return;
    }
    const ms =
      Math.min(15000, 500 * 2 ** Math.min(attempt++, 5)) + Math.random() * 300;
    timer = setTimeout(connect, ms);
  });
}
process.on('SIGINT', () => {
  stopped = true;
  clearTimeout(timer);
  ws?.terminate();
  console.log('Resume with node watch-demo.cjs', seq);
});
connect();
