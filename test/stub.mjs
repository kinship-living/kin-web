// A stand-in for the API the browser tests build the form against (environments.json, "stub"): the three calls over
// HTTP as PostgREST answers them, cross-origin, with the answers in api.json. A token starting with open- is a good
// link until a vouch uses it; any other opens on nothing. GET /vouches/<token> shows a test what arrived.
//
//   node test/stub.mjs <port>
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const api = JSON.parse(readFileSync(join(import.meta.dirname, 'api.json'), 'utf8'));
const vouches = []; // { args, withdrawn }
const unavailable = [400, { code: 'P0001', message: 'KIN_VOUCH_LINK_UNAVAILABLE', details: null, hint: null }];
const good = (token) => token.startsWith('open-') && !vouches.some((v) => v.args.p_token === token);

const calls = {
  get_vouch_landing: ({ p_token }) => [200, good(p_token) ? api.get_vouch_landing.response : null],
  submit_vouch(args) {
    const sent = vouches.some((v) => v.args.p_token === args.p_token && v.args.p_submission === args.p_submission);
    if (!sent && !good(args.p_token)) return unavailable;
    if (!sent) vouches.push({ args, withdrawn: false });
    return [200, api.submit_vouch.response];
  },
  withdraw_vouch({ p_withdraw_token }) {
    const vouch = vouches.find((v) => v.args.p_submission === p_withdraw_token);
    if (!vouch) return unavailable;
    vouch.withdrawn = true;
    return [200, api.withdraw_vouch.response];
  },
};

const shape = (args) => Object.entries(args).map(([name, value]) => `${name}:${typeof value}`).sort().join();

function answer(request, body) {
  const path = new URL(request.url, 'http://x').pathname;
  if (path === '/') return [200, 'ready'];
  if (path.startsWith('/vouches/')) return [200, vouches.filter((v) => v.args.p_token === path.slice('/vouches/'.length))];
  const name = path.replace('/rest/v1/rpc/', '');
  if (request.method !== 'POST' || !Object.hasOwn(calls, name)) return [404, { message: `no ${request.method} ${path}` }];
  if (!request.headers.apikey) return [401, { message: 'No API key found in request' }];
  // PostgREST finds a function by its exact parameter names.
  const args = JSON.parse(body);
  if (shape(args) !== shape(api[name].args)) return [404, { message: `${name} does not take ${shape(args)}` }];
  return calls[name](args);
}

createServer(async (request, response) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  let body = '';
  for await (const chunk of request) body += chunk;
  const [status, answered] = answer(request, body);
  response.writeHead(status, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(answered));
}).listen(Number(process.argv[2]), '127.0.0.1');
