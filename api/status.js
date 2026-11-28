const { redis, isAddr, send } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const a = String((req.query && req.query.address) || '').toLowerCase();
    if (!isAddr(a)) return send(res, 400, { error: 'Invalid wallet address.' });
    send(res, 200, { whitelisted: !!(await redis(['SISMEMBER', 'wl:addresses', a])) });
  } catch (e) { send(res, 500, { error: 'Server error.' }); }
};
