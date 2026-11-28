const { redis, send, CAP } = require('./_lib');
module.exports = async (req, res) => {
  try { send(res, 200, { count: await redis(['SCARD', 'wl:addresses']), cap: CAP }); }
  catch (e) { send(res, 500, { error: 'Server error.' }); }
};
