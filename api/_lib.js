const crypto = require('crypto');

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const SECRET = process.env.WL_SECRET;
const CAP = parseInt(process.env.WL_CAP || '1000', 10);

async function redis(cmd) {
  const r = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + REDIS_TOKEN },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const h = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  return b + '.' + h;
}

function verify(token) {
  const [b, h] = String(token || '').split('.');
  if (!b || !h) return null;
  const e = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  const A = Buffer.from(h), B = Buffer.from(e);
  if (A.length !== B.length || !crypto.timingSafeEqual(A, B)) return null;
  try { return JSON.parse(Buffer.from(b, 'base64url').toString()); } catch (e2) { return null; }
}

// Same code runs in the browser so both sides build the identical board from a seed.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeBoard(seed, C, R) {
  const tot = C * R;
  for (let s = seed; ; s++) {
    const arr = [...Array(tot).keys()], r = rng(s);
    let bl = tot - 1, last = -1;
    for (let k = 0; k < tot * 30; k++) {
      const row = Math.floor(bl / C), col = bl % C, nb = [];
      if (col > 0) nb.push(bl - 1);
      if (col < C - 1) nb.push(bl + 1);
      if (row > 0) nb.push(bl - C);
      if (row < R - 1) nb.push(bl + C);
      const o = nb.filter(x => x !== last), x = o[Math.floor(r() * o.length)];
      arr[bl] = arr[x]; arr[x] = tot - 1; last = bl; bl = x;
    }
    if (!arr.every((v, i) => v === i)) return arr;
  }
}

// Replays the player's tile taps. Returns true only if every tap was legal and the board ends solved.
function replay(arr, moves, C, R) {
  const tot = C * R;
  arr = arr.slice();
  for (const i of moves) {
    if (!Number.isInteger(i) || i < 0 || i >= tot) return false;
    const bl = arr.indexOf(tot - 1);
    const ok = (Math.abs(i - bl) === 1 && Math.floor(i / C) === Math.floor(bl / C)) || Math.abs(i - bl) === C;
    if (!ok) return false;
    arr[bl] = arr[i]; arr[i] = tot - 1;
  }
  return arr.every((v, i) => v === i);
}

function ip(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}

async function rate(req, name, max, windowSec) {
  const key = 'rl:' + name + ':' + ip(req);
  const n = await redis(['INCR', key]);
  if (n === 1) await redis(['EXPIRE', key, windowSec]);
  return n <= max;
}

const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(String(a || ''));
const send = (res, code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); };

module.exports = { redis, sign, verify, makeBoard, replay, rate, ip, isAddr, send, CAP, SECRET };
