const http = require('http'), https = require('https'), dns = require('dns'), net = require('net');
// Used for every URL a user gives the bot (avatar images, direct audio links).
// It refuses private, loopback and link-local addresses so nobody can aim the server at its own network.
const bl = new net.BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]].forEach(([a, p]) => bl.addSubnet(a, p, 'ipv4'));
[['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]].forEach(([a, p]) => bl.addSubnet(a, p, 'ipv6'));
const blocked = (addr, fam) => { try { return bl.check(addr, fam === 6 || fam === 'IPv6' ? 'ipv6' : 'ipv4'); } catch { return true; } };
const NOPE = 'That address is not allowed.';
const lookup = (host, opts, cb) => dns.lookup(host, opts, (err, addr, fam) => {
  if (err) return cb(err);
  const list = Array.isArray(addr) ? addr : [{ address: addr, family: fam }];
  if (list.some(a => blocked(a.address, a.family))) return cb(new Error(NOPE));
  return Array.isArray(addr) ? cb(null, addr) : cb(null, addr, fam);
});

function open(u, o = {}, hops = 0) {
  return new Promise((resolve, reject) => {
    let url; try { url = new URL(u); } catch { return reject(new Error('That link is not valid.')); }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return reject(new Error('Only plain http:// or https:// links are allowed.'));
    const h = url.hostname.replace(/^\[|\]$/g, ''), fam = net.isIP(h);
    if (fam && blocked(h, fam)) return reject(new Error(NOPE));
    const req = (url.protocol === 'https:' ? https : http).get(url, { lookup, timeout: 10000, headers: { 'User-Agent': 'freebleed' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 3) return reject(new Error('Too many redirects.'));
        let next; try { next = new URL(res.headers.location, url).href; } catch { return reject(new Error('Bad redirect.')); }
        return open(next, o, hops + 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`The server answered HTTP ${res.statusCode}.`)); }
      if (o.types && !o.types.test(res.headers['content-type'] || '')) { res.resume(); return reject(new Error(o.typeError || 'That link is not the right kind of file.')); }
      req.setTimeout(0); // only time out while waiting for the first response, not during a long stream
      resolve(res);
    });
    req.on('timeout', () => req.destroy(new Error('The server took too long to answer.')));
    req.on('error', reject);
  });
}
async function image(u) {
  const res = await open(u, { types: /^image\/(png|jpe?g|gif|webp)/i, typeError: 'That link is not a PNG, JPG, GIF or WebP image.' });
  const timer = setTimeout(() => res.destroy(new Error('The image download timed out.')), 15000);
  try {
    const chunks = []; let n = 0;
    for await (const c of res) { n += c.length; if (n > 8e6) { res.destroy(); throw new Error('That image is larger than 8 MB.'); } chunks.push(c); }
    return Buffer.concat(chunks);
  } finally { clearTimeout(timer); }
}
const audio = u => open(u, { types: /^(audio\/|video\/|application\/(ogg|octet-stream))/i, typeError: 'That link is not a direct audio file.' });
module.exports = { image, audio, blocked };
