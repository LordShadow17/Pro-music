const crypto = require('crypto'), fs = require('fs'), path = require('path');
// Key material for encrypting bot tokens and OpenAI keys (AES-256-GCM).
// Uses TOKEN_KEY from .env if set; otherwise creates a random key file on first run.
// Back up this key (or TOKEN_KEY) together with data.db. Without it, saved tokens cannot be decrypted.
let cached;
function material() {
  if (process.env.TOKEN_KEY) return process.env.TOKEN_KEY;
  if (cached) return cached;
  const file = path.resolve(process.env.KEY_FILE || '.freebleed-key');
  try { cached = fs.readFileSync(file, 'utf8').trim(); } catch { cached = ''; }
  if (!cached) { cached = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(file, cached, { mode: 0o600 }); }
  return cached;
}
const key = () => crypto.createHash('sha256').update(material()).digest();
const sessionSecret = () => process.env.SESSION_SECRET || crypto.createHmac('sha256', material()).update('session').digest('hex');
const enc = t => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv); const d = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), d].map(b => b.toString('base64')).join('.'); };
const dec = s => { const [iv, tag, d] = s.split('.').map(x => Buffer.from(x, 'base64')); const c = crypto.createDecipheriv('aes-256-gcm', key(), iv); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString('utf8'); };
module.exports = { enc, dec, sessionSecret };
