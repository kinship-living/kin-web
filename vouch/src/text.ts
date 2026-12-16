// The form's own checks, the same limits the server enforces (text is counted in graphemes, as
// Intl.Segmenter counts them), so most mistakes are caught before a round trip. The server checks again.

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function graphemes(text: string): number {
  let count = 0;
  for (const _ of segmenter.segment(text.trim())) count++;
  return count;
}

export const LIMITS = { name: [1, 40], city: [1, 50] } as const;

export type Field = 'name' | 'city' | 'state';

// Every field the server would refuse, in form order: a name or alias, a city, and a two-letter state.
export function detailProblems(details: Record<Field, string>): Field[] {
  const problems: Field[] = [];
  for (const field of ['name', 'city'] as const) {
    const n = graphemes(details[field]);
    if (n < LIMITS[field][0] || n > LIMITS[field][1]) problems.push(field);
  }
  if (!/^[A-Za-z]{2}$/.test(details.state.trim())) problems.push('state');
  return problems;
}

// Ticking a reason adds it in the order the friend chose; at the limit, a chosen one can still be unticked but no
// other can be added.
export function toggleChoice(chosen: readonly string[], id: string, max: number): string[] {
  if (chosen.includes(id)) return chosen.filter((c) => c !== id);
  return chosen.length < max ? [...chosen, id] : [...chosen];
}

// A link's token from the address fragment (#<token>), which browsers never send to a server. Tokens are
// base64url; anything else is not a token.
export function tokenFrom(hash: string): string | null {
  const token = hash.replace(/^#/, '');
  return /^[A-Za-z0-9_-]{16,128}$/.test(token) ? token : null;
}

// The key this browser makes for one submission: 32 random bytes, base64url. The server keeps only its hash; it is
// the friend's withdrawal token, and a retry with it finds the vouch it already made.
export function submissionKey(
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (b) => crypto.getRandomValues(b),
): string {
  return base64url(random(new Uint8Array(32)));
}

// Where this tab keeps a link's draft: named by the token's SHA-256, never the token. sessionStorage belongs to the
// origin, so on thehuxley.app the WordPress pages (which run analytics) can read it in the same tab. Null where the
// browser has no Web Crypto, which is any plain-http address but localhost: the draft then lives only in the page.
export async function draftName(token: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return `kin-vouch-draft:${base64url(new Uint8Array(digest))}`;
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
