const crypto = require('crypto');
const { StandardMerkleTree } = require('@openzeppelin/merkle-tree');
const { redis, send } = require('./_lib');

// Admin only: /api/export?key=YOUR_ADMIN_KEY  (add &format=csv to download a CSV)
module.exports = async (req, res) => {
  try {
    const admin = process.env.ADMIN_KEY || '';
    const key = String((req.query && req.query.key) || '');
    const A = Buffer.from(key), B = Buffer.from(admin);
    if (!admin || A.length !== B.length || !crypto.timingSafeEqual(A, B)) return send(res, 401, { error: 'Unauthorized' });
    const list = (await redis(['SMEMBERS', 'wl:addresses'])).sort();
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="guwop-whitelist.csv"');
      return res.end('address\n' + list.join('\n') + '\n');
    }
    const root = list.length ? StandardMerkleTree.of(list.map(a => [a]), ['address']).root : null;
    send(res, 200, { count: list.length, merkleRoot: root, addresses: list });
  } catch (e) { send(res, 500, { error: 'Server error.' }); }
};
