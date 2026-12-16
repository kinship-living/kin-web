// The withdrawal page: the token shown once on the confirmation page, from the address
// fragment. Withdrawing twice is harmless, so a retry after a lost answer is safe.
import { call, sentence } from './api.ts';
import { tokenFrom } from './text.ts';

const token = tokenFrom(location.hash);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function show(step: 'ready' | 'done' | 'link'): void {
  for (const s of ['ready', 'done', 'link']) $(`step-${s}`).hidden = s !== step;
  const heading = document.querySelector<HTMLElement>(`#step-${step} h1`);
  document.title = `${heading?.textContent?.trim() ?? 'Vouch'} · HUXLEY`;
  heading?.focus();
}

if (!token) show('link');

$('withdraw').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('withdraw');
  button.disabled = true;
  $('status').textContent = 'Withdrawing your vouch';
  const result = await call('withdraw_vouch', { p_withdraw_token: token! });
  button.disabled = false;
  if (result.ok) return show('done');
  if (result.code === 'KIN_VOUCH_LINK_UNAVAILABLE') return show('link');
  const error = $('withdraw-error');
  error.textContent = sentence(result.code);
  error.hidden = false;
});
