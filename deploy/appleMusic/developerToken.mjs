import { createPrivateKey, sign } from 'node:crypto';

/** Browser tokens follow Apple's MusicKit ES256 format. The configured key stays in the server. */
const ttlSeconds = 60 * 60;
const refreshWindowSeconds = 5 * 60;
const appleId = /^[A-Z0-9]{10}$/;
const asJwtPart = value => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

function exactHttpsOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && value === url.origin && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

/** Disabled unless this deployment opts in with a single, explicitly configured Folia HTTPS origin. */
export function createAppleMusicDeveloperTokenIssuer(env = process.env, now = () => Date.now()) {
  if (env.FOLIA_APPLE_MUSIC_WEB !== 'true') return null;
  const origin = exactHttpsOrigin(env.FOLIA_APPLE_MUSIC_WEB_ORIGIN);
  const teamId = env.FOLIA_APPLE_MUSIC_TEAM_ID;
  const keyId = env.FOLIA_APPLE_MUSIC_KEY_ID;
  const pem = env.FOLIA_APPLE_MUSIC_PRIVATE_KEY;
  if (!origin || typeof teamId !== 'string' || !appleId.test(teamId)
    || typeof keyId !== 'string' || !appleId.test(keyId) || typeof pem !== 'string') return null;

  let key;
  try {
    key = createPrivateKey(pem.replace(/\\n/g, '\n'));
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return null;
  } catch {
    return null;
  }

  let cached;
  return (browserOrigin) => {
    if (browserOrigin !== origin) return null;
    const seconds = Math.floor(now() / 1000);
    if (!Number.isSafeInteger(seconds) || seconds <= 0) return null;
    if (cached && cached.issuedAt <= seconds && cached.expiresAt - seconds > refreshWindowSeconds) return cached.receipt;

    const expiresAt = seconds + ttlSeconds;
    const body = [
      asJwtPart({ alg: 'ES256', kid: keyId }),
      asJwtPart({ iss: teamId, iat: seconds, exp: expiresAt, origin: [origin] }),
    ].join('.');
    const signature = sign('sha256', Buffer.from(body, 'ascii'), { key, dsaEncoding: 'ieee-p1363' });
    const receipt = Object.freeze({ developerToken: body + '.' + signature.toString('base64url'), expiresAt });
    cached = { issuedAt: seconds, expiresAt, receipt };
    return receipt;
  };
}
