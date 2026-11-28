const { getAddress } = require('ethers');
const { redis, verify, makeBoard, replay, rate, ip, send, CAP, SECRET } = require('./_lib');

const MAX_WINS_PER_IP_PER_DAY = 3;

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    if (!SECRET) return send(res, 500, { error: 'Server is not configured.' });
    if (!(await rate(req, 'win', 30, 3600))) return send(res, 429, { error: 'Too many attempts. Try again later.' });

    const { token, moves, address } = req.body || {};
    const p = verify(token);
    if (!p || Date.now() > p.x) return send(res, 400, { error: 'This run expired. Shuffle to start a new one.' });
    if (!Array.isArray(moves) || moves.length > 3000) return send(res, 400, { error: 'Invalid moves.' });

    // getAddress also rejects mixed-case addresses with a wrong checksum (catches typos)
    let addr;
    try { addr = getAddress(String(address || '').trim()).toLowerCase(); } catch (e) { return send(res, 400, { error: 'That wallet address is not valid. Check it and try again.' }); }

    const elapsed = Date.now() - p.t;
    if (moves.length < 15 || elapsed < 10000 || elapsed < moves.length * 150) {
      return send(res, 400, { error: 'That run was too fast to be valid.' });
    }
    if (!replay(makeBoard(p.seed, p.n, p.n), moves, p.n, p.n)) {
      return send(res, 400, { error: 'The puzzle was not solved.' });
    }

    const winKey = 'wins:' + ip(req);
    if (parseInt((await redis(['GET', winKey])) || '0', 10) >= MAX_WINS_PER_IP_PER_DAY) {
      return send(res, 429, { error: 'Claim limit reached for this connection today.' });
    }
    // each run can only be used once
    if (!(await redis(['SET', 'run:' + p.id, '1', 'NX', 'EX', '86400']))) {
      return send(res, 400, { error: 'This run was already used.' });
    }
    const added = await redis(['SADD', 'wl:addresses', addr]);
    const count = await redis(['SCARD', 'wl:addresses']);
    if (added && count > CAP) {
      await redis(['SREM', 'wl:addresses', addr]);
      return send(res, 400, { error: 'The whitelist is full.' });
    }
    if (added) {
      await redis(['ZADD', 'wl:times', Date.now(), addr]);
      if ((await redis(['INCR', winKey])) === 1) await redis(['EXPIRE', winKey, 86400]);
    }
    send(res, 200, { ok: true, already: !added, count });
  } catch (e) { send(res, 500, { error: 'Server error.' }); }
};
