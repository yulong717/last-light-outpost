import fs from 'node:fs';
import crypto from 'node:crypto';
const [,, url, js, dir] = process.argv;
const targets = await (await fetch('http://127.0.0.1:9333/json')).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 4000));
const n = await send('Runtime.evaluate', { expression: fs.readFileSync(js, 'utf8'), awaitPromise: true, returnByValue: true });
console.log('n', JSON.stringify(n.result.result.value ?? n.result.exceptionDetails).slice(0, 400));
const r = await send('Runtime.evaluate', { expression: 'window.__dump', returnByValue: true });
fs.mkdirSync(dir, { recursive: true });
const sum = {};
for (const [k, v] of Object.entries(r.result.result.value || {})) {
  if (v === 'MISSING') { sum[k] = 'MISSING'; continue; }
  const buf = Buffer.from(v.img.split(',')[1], 'base64');
  fs.writeFileSync(`${dir}/${k.replace(/[^\w~-]/g, '_')}.png`, buf);
  sum[k] = crypto.createHash('md5').update(buf).digest('hex') + ' ' + crypto.createHash('md5').update(v.frames).digest('hex');
}
fs.writeFileSync(`${dir}/_sum.json`, JSON.stringify(sum, null, 1));
ws.close(); process.exit(0);
