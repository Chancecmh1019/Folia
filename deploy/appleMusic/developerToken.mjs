// Portable Apple Music developer token issuer for Node gateways and Cloudflare Workers.
const ttlSeconds = 60 * 60;
const refreshWindowSeconds = 5 * 60;
const appleId = /^[A-Z0-9]{10}$/;
const encoder = new TextEncoder();
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
const asJwtPart = value => base64url(encoder.encode(JSON.stringify(value)));

/** @typedef {Partial<Record<'FOLIA_APPLE_MUSIC_WEB' | 'FOLIA_APPLE_MUSIC_WEB_ORIGIN' | 'FOLIA_APPLE_MUSIC_TEAM_ID' | 'FOLIA_APPLE_MUSIC_KEY_ID' | 'FOLIA_APPLE_MUSIC_PRIVATE_KEY', string>>} AppleMusicTokenEnv */

function exactHttpsOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && value === url.origin && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

/** Disabled unless this deployment opts in with a single, explicitly configured Folia HTTPS origin.
 * @param {AppleMusicTokenEnv} env
 */
export async function createAppleMusicDeveloperTokenIssuer(env, now = () => Date.now()) {
  if (env.FOLIA_APPLE_MUSIC_WEB !== 'true') return null;
  const origin = exactHttpsOrigin(env.FOLIA_APPLE_MUSIC_WEB_ORIGIN);
  const teamId = env.FOLIA_APPLE_MUSIC_TEAM_ID;
  const keyId = env.FOLIA_APPLE_MUSIC_KEY_ID;
  const pem = env.FOLIA_APPLE_MUSIC_PRIVATE_KEY;
  if (!origin || typeof teamId !== 'string' || !appleId.test(teamId)
    || typeof keyId !== 'string' || !appleId.test(keyId) || typeof pem !== 'string' || pem.length > 8192) return null;

  let key;
  try {
    const base64 = /^-----BEGIN PRIVATE KEY-----\s+([\w+/=\s]+?)\s+-----END PRIVATE KEY-----$/u
      .exec(pem.replace(/\\n/g, '\n').trim())?.[1];
    if (!base64) return null;
    const pkcs8 = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  } catch {
    return null;
  }

  let cached;
  let signing;
  return async (browserOrigin) => {
    if (browserOrigin !== origin) return null;
    const seconds = Math.floor(now() / 1000);
    if (!Number.isSafeInteger(seconds) || seconds <= 0) return null;
    if (cached && cached.issuedAt <= seconds && cached.expiresAt - seconds > refreshWindowSeconds) return cached.receipt;
    if (signing) return signing;

    signing = (async () => {
      const expiresAt = seconds + ttlSeconds;
      const body = [
        asJwtPart({ alg: 'ES256', kid: keyId }),
        asJwtPart({ iss: teamId, iat: seconds, exp: expiresAt, origin: [origin] }),
      ].join('.');
      const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(body)));
      if (signature.length !== 64) return null;
      const receipt = Object.freeze({ developerToken: body + '.' + base64url(signature), expiresAt });
      cached = { issuedAt: seconds, expiresAt, receipt };
      return receipt;
    })().finally(() => { signing = undefined; });
    return signing;
  };
}
