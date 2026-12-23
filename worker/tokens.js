const text = new TextEncoder();

const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64Url = (value) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const hmacKey = (secret) => crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** Random URL-safe string with 256 bits of entropy. */
export const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/** PKCE S256 challenge for a verifier. */
export const challengeFor = async (verifier) => toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(verifier))));

/** Signs data as a token that only opens again as the same kind, before it expires. */
export async function seal(secret, kind, data, seconds) {
  const body = toBase64Url(text.encode(JSON.stringify({ ...data, kind, expires: Date.now() + seconds * 1000 })));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), text.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Returns the data inside a valid token of this kind, or null. */
export async function open(secret, kind, token) {
  try {
    const [body, signature] = token.split('.');
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64Url(signature), text.encode(body)))) return null;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    return data.kind === kind && data.expires > Date.now() ? data : null;
  } catch {
    return null;
  }
}
