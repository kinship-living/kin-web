// The three anonymous calls the form makes, over PostgREST with the publishable key. KIN_API_URL and
// KIN_PUBLISHABLE_KEY are set at build time from environments.json for the environment being built.
import type { Args, FormCall, Response } from './contract.ts';
import refusals from './refusals.json' with { type: 'json' };

declare const KIN_API_URL: string;
declare const KIN_PUBLISHABLE_KEY: string;

export type Refusal = { ok: false; code: string; details: string | null };
export type Result<F extends FormCall> = { ok: true; data: Response<F> } | Refusal;

// NETWORK: no answer at all, so the call may or may not have reached the server. UNEXPECTED: an answer that
// is not a KIN_ refusal.
export async function call<F extends FormCall>(fn: F, args: Args<F>): Promise<Result<F>> {
  let response: globalThis.Response;
  try {
    response = await fetch(`${KIN_API_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: KIN_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch {
    return { ok: false, code: 'NETWORK', details: null };
  }
  const body = await response.json().catch(() => undefined);
  if (response.ok && body !== undefined) return { ok: true, data: body as Response<F> };
  if (typeof body?.message === 'string' && body.message.startsWith('KIN_')) {
    return { ok: false, code: body.message, details: typeof body.details === 'string' ? body.details : null };
  }
  return { ok: false, code: 'UNEXPECTED', details: null };
}

const fallback: Record<string, string> = {
  NETWORK: "We couldn't reach HUXLEY. Check your connection and try again.",
  UNEXPECTED: 'Something went wrong on our side. Please try again.',
};

// One sentence for a refusal. refusals.json is kin-baas's copy for every code, and a code that never says why stays vague.
export function sentence(code: string): string {
  return ((refusals as Record<string, string>)[code] ?? fallback[code] ?? fallback.UNEXPECTED!).replace(/\bKIN\b/g, 'HUXLEY');
}
