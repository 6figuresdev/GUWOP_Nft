const crypto = require('crypto');
const { redis, sign, rate, send, CAP, SECRET } = require('./_lib');

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    if (!SECRET) return send(res, 500, { error: 'Server is not configured.' });
    const { k, n } = req.body || {};
    if (k !== 'ape' || n !== 4) return send(res, 400, { error: 'Ranked runs use Ape King, Hard 4x4.' });
    if (!(await rate(req, 'start', 40, 3600))) return send(res, 429, { error: 'Too many attempts. Try again later.' });
    if ((await redis(['SCARD', 'wl:addresses'])) >= CAP) return send(res, 400, { error: 'The whitelist is full.' });
    const seed = crypto.randomInt(1, 2147483000);
    const id = crypto.randomBytes(8).toString('hex');
    const token = sign({ seed, k, n, id, t: Date.now(), x: Date.now() + 45 * 60 * 1000 });
    send(res, 200, { token, seed, id });
  } catch (e) { send(res, 500, { error: 'Server error.' }); }
};
