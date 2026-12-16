// The vouch form's rules and API client, without a browser or a server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { Args, FormCall, Response } from '../vouch/src/contract.ts';
import api from './api.json' with { type: 'json' };
import refusals from '../vouch/src/refusals.json' with { type: 'json' };

// A JSON import reads 'submitted' as a string.
type Widened<T> = T extends object ? { [K in keyof T]: T[K] extends string ? string : T[K] } : T;

Object.assign(globalThis, { KIN_API_URL: 'https://example.supabase.co', KIN_PUBLISHABLE_KEY: 'sb_publishable_test' });
const { detailProblems, draftName, graphemes, submissionKey, toggleChoice, tokenFrom } = await import('../vouch/src/text.ts');
const { call, sentence } = await import('../vouch/src/api.ts');

test('text is counted in graphemes, trimmed, as the server counts it', () => {
  assert.equal(graphemes('  soup  '), 4);
  assert.equal(graphemes('👩‍👩‍👧‍👦'), 1, 'a family emoji is one');
  assert.equal(graphemes('é'), 1, 'a letter with a combining accent is one');
  assert.equal(graphemes('🇺🇸'), 1, 'a flag is one');
});

test('the name, city and state are checked against the server limits', () => {
  const good = { name: 'Victoria', city: 'Seattle', state: 'wa' };
  assert.deepEqual(detailProblems(good), []);
  assert.deepEqual(detailProblems({ ...good, name: ' ' }), ['name']);
  assert.deepEqual(detailProblems({ ...good, name: '🙂'.repeat(40) }), []);
  assert.deepEqual(detailProblems({ ...good, name: 'x'.repeat(41) }), ['name']);
  assert.deepEqual(detailProblems({ ...good, city: '' }), ['city']);
  assert.deepEqual(detailProblems({ ...good, city: 'x'.repeat(51) }), ['city']);
  for (const state of ['W', 'WAS', 'W1', '']) assert.deepEqual(detailProblems({ ...good, state }), ['state'], state);
});

test('at five a chosen reason can be unticked but no sixth added, and the order is the friend\'s', () => {
  const five = ['FV005', 'FV001', 'FV002', 'FV003', 'FV004'];
  assert.deepEqual(toggleChoice(five, 'FV006', 5), five);
  assert.deepEqual(toggleChoice(five, 'FV001', 5), ['FV005', 'FV002', 'FV003', 'FV004']);
  assert.deepEqual(toggleChoice(['FV031'], 'FV015', 5), ['FV031', 'FV015']);
});

test('tokens and submission keys', () => {
  assert.equal(tokenFrom('#example_token-not-a-real-link-00'), 'example_token-not-a-real-link-00');
  assert.equal(tokenFrom(''), null);
  assert.equal(tokenFrom('#short'), null);
  assert.equal(tokenFrom('#has spaces in it, clearly not one'), null);
  const key = submissionKey();
  assert.match(key, /^[A-Za-z0-9_-]{43}$/, 'the 32 random bytes the server accepts as a key');
  assert.notEqual(key, submissionKey());
  assert.equal(submissionKey((b) => b.fill(255)), '_'.repeat(42) + '8');
});

test("a link's draft is kept under the token's SHA-256, never the token", async () => {
  const token = 'example_token-not-a-real-link-00';
  const name = await draftName(token);
  assert.equal(name, `kin-vouch-draft:${createHash('sha256').update(token).digest('base64url')}`);
  assert.ok(!name!.includes(token));
  assert.notEqual(await draftName(`${token}x`), name);
});

test('every refusal has its sentence, and unknown answers have a general one', () => {
  for (const [code, copy] of Object.entries(refusals)) assert.equal(sentence(code), copy.replace(/\bKIN\b/g, 'HUXLEY'), code);
  assert.match(sentence('NETWORK'), /connection/);
  assert.equal(sentence('SOMETHING_NEW'), sentence('UNEXPECTED'));
});

test('the client posts to the RPC with the publishable key and reads refusals', async () => {
  const seen: Array<{ url: string; init: RequestInit }> = [];
  const answer = (status: number, body: unknown) => async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  globalThis.fetch = answer(200, { status: 'withdrawn' }) as typeof fetch;
  assert.deepEqual(await call('withdraw_vouch', { p_withdraw_token: 't' }), { ok: true, data: { status: 'withdrawn' } });
  assert.equal(seen[0]!.url, 'https://example.supabase.co/rest/v1/rpc/withdraw_vouch');
  assert.equal((seen[0]!.init.headers as Record<string, string>).apikey, 'sb_publishable_test');
  assert.equal(seen[0]!.init.body, '{"p_withdraw_token":"t"}');

  globalThis.fetch = answer(400, { code: 'P0001', message: 'KIN_VOUCH_PHRASES_INVALID', details: 'too many' }) as typeof fetch;
  assert.deepEqual(await call('withdraw_vouch', { p_withdraw_token: 't' }),
    { ok: false, code: 'KIN_VOUCH_PHRASES_INVALID', details: 'too many' });
  globalThis.fetch = answer(503, { message: 'upstream down' }) as typeof fetch;
  assert.equal((await call('withdraw_vouch', { p_withdraw_token: 't' })).ok === false && 'UNEXPECTED', 'UNEXPECTED');
  globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
  assert.deepEqual(await call('withdraw_vouch', { p_withdraw_token: 't' }), { ok: false, code: 'NETWORK', details: null });
});

// kin-baas's CI checks api.json against the server's contract; the typecheck here holds contract.ts to api.json.
test('api.json has an example of every call the form makes', () => {
  const examples: { [F in FormCall]: { args: Args<F>; response: Widened<Response<F>> } } = api;
  assert.deepEqual(Object.keys(examples).sort(), ['get_vouch_landing', 'submit_vouch', 'withdraw_vouch']);
});
