// The vouch form: one question, up to five reasons, a name or alias with a city and state, the phrases those reasons
// become, consent, and the submission. No address, code or account. Everything the server can refuse is shown in place; nothing is sent until the
// friend presses a button, and a retry after a lost answer sends the same key, so it never makes a second vouch.
import type { Response } from './contract.ts';
import { call, sentence } from './api.ts';
import { detailProblems, draftName, submissionKey, toggleChoice, tokenFrom, type Field } from './text.ts';

type Option = NonNullable<Response<'get_vouch_landing'>>['options'][number];
type Draft = { chosen: string[]; name: string; city: string; state: string; consent: boolean; key: string; sent: boolean };

const steps = ['loading', 'about', 'link', 'offline', 'choose', 'details', 'done'] as const;
type Step = (typeof steps)[number];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);

const token = tokenFrom(location.hash);
let draftKey: string | null = null; // draftName(token), once open() has it
let draft: Draft = { chosen: [], name: '', city: '', state: '', consent: false, key: submissionKey(), sent: false };
let options: Option[] = [];
let max = 5;

function show(step: Step): void {
  for (const s of steps) $(`step-${s}`).hidden = s !== step;
  const heading = document.querySelector<HTMLElement>(`#step-${step} h1`);
  document.title = `${heading?.textContent?.trim() ?? 'Vouch'} · HUXLEY`;
  heading?.focus();
}

function say(text: string): void {
  $('status').textContent = text;
}

// Shows or clears a field's error and marks the field for assistive technology.
function problem(errorId: string, text: string | null, fieldId?: string): void {
  const element = $(errorId);
  element.hidden = text === null;
  if (text !== null) element.textContent = text;
  if (fieldId) {
    if (text === null) input(fieldId).removeAttribute('aria-invalid');
    else input(fieldId).setAttribute('aria-invalid', 'true');
  }
}

// The draft lives in this tab, so going back, reloading or a lost answer keeps the friend's choices and key.
function save(): void {
  if (!draftKey) return;
  try {
    sessionStorage.setItem(draftKey, JSON.stringify(draft));
  } catch {
    // Private browsing without storage: the draft lives only as long as the page.
  }
}

function restore(): void {
  if (!draftKey) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (saved && typeof saved.key === 'string' && Array.isArray(saved.chosen)) draft = { ...draft, ...saved };
  } catch {
    // Nothing saved.
  }
}

function details(): Record<Field, string> {
  return { name: input('name').value, city: input('city').value, state: input('state').value };
}

// The rows are built once; a tick only updates them, so the page stays where the friend is reading.
function buildChoices(): void {
  $('options').replaceChildren(...options.map((option) => {
    const row = document.createElement('div');
    row.className = 'option';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `option-${option.id}`;
    box.value = option.id;
    box.addEventListener('change', () => {
      draft.chosen = toggleChoice(draft.chosen, option.id, max);
      save();
      renderChoices();
      say(`${draft.chosen.length} of ${max} selected`);
    });
    const label = document.createElement('label');
    label.htmlFor = box.id;
    label.textContent = option.label;
    row.append(box, label);
    return row;
  }));
}

function renderChoices(): void {
  for (const box of document.querySelectorAll<HTMLInputElement>('#options input')) {
    box.checked = draft.chosen.includes(box.value);
    box.disabled = !box.checked && draft.chosen.length >= max;
  }
  $('count').textContent = `${draft.chosen.length} of ${max} selected`;
  $('selection-note').textContent = draft.chosen.length >= max
    ? 'Five picked. Uncheck one to choose something else.'
    : 'Choose the ones that sound like your friend.';
  if (draft.chosen.length > 0) problem('choose-error', null);
}

function toDetails(): void {
  if (draft.chosen.length === 0) {
    problem('choose-error', 'Choose at least one.');
    return void document.querySelector<HTMLInputElement>('#options input')?.focus();
  }
  const phrases = $('phrases');
  phrases.replaceChildren(...draft.chosen.map((id) => {
    const item = document.createElement('li');
    item.textContent = options.find((o) => o.id === id)?.phrase ?? '';
    return item;
  }));
  input('name').value = draft.name;
  input('city').value = draft.city;
  input('state').value = draft.state;
  input('consent').checked = draft.consent;
  problem('submit-error', null);
  show('details');
}

function checkDetails(): boolean {
  const problems = detailProblems(details());
  problem('name-error', problems.includes('name') ? 'Choose a name to show with your phrases.' : null, 'name');
  problem('city-error', problems.includes('city') ? 'Add your city.' : null, 'city');
  problem('state-error', problems.includes('state') ? 'Use a two-letter state abbreviation, like WA.' : null, 'state');
  if (problems[0]) input(problems[0]).focus();
  return problems.length === 0;
}

function keep(): void {
  const { name, city, state } = details();
  draft = { ...draft, name, city, state: state.trim().toUpperCase(), consent: input('consent').checked };
  save();
}

async function submit(): Promise<void> {
  const button = $<HTMLButtonElement>('submit');
  button.disabled = true;
  say('Sending to your friend');
  draft.sent = true;
  save();
  const result = await call('submit_vouch', {
    p_token: token!,
    p_submission: draft.key,
    p_options: draft.chosen,
    p_author_name: draft.name,
    p_city: draft.city,
    p_state: draft.state,
    p_consent: draft.consent,
  });
  button.disabled = false;
  if (result.ok) {
    const link = $<HTMLAnchorElement>('withdraw-link');
    // Below this page, wherever the site is served from (thehuxley.app/friend-vouch/withdraw/, or a test host).
    link.href = new URL(`withdraw/#${draft.key}`, location.href).href;
    link.textContent = link.href;
    try {
      if (draftKey) sessionStorage.removeItem(draftKey);
    } catch {
      // Nothing saved.
    }
    return show('done');
  }
  // Only a lost answer may have used the link; every refusal left it as it was.
  if (result.code !== 'NETWORK') {
    draft.sent = false;
    save();
  }
  switch (result.code) {
    case 'NETWORK':
      button.textContent = 'Try again';
      if ($('step-details').hidden) toDetails();
      return problem('submit-error', sentence('NETWORK'));
    case 'KIN_VOUCH_LINK_UNAVAILABLE':
      return show('link');
    case 'KIN_CONSENT_REQUIRED':
      return problem('consent-error', 'Confirm you’re happy for these to be shared.', 'consent');
    case 'KIN_VOUCH_AUTHOR_INVALID':
      return void checkDetails();
    case 'KIN_VOUCH_PHRASES_INVALID':
      show('choose');
      return problem('choose-error', sentence(result.code));
    default:
      problem('submit-error', sentence(result.code));
  }
}

async function open(): Promise<void> {
  if (!location.hash.replace(/^#/, '')) return show('about');
  if (!token) return show('link');
  show('loading');
  draftKey = await draftName(token);
  restore();
  const landing = await call('get_vouch_landing', { p_token: token });
  if (!landing.ok) return show(landing.code === 'NETWORK' ? 'offline' : 'link');
  if (!landing.data) {
    // A submission whose answer never arrived used the link: sending the same key again finds that vouch.
    if (draft.sent) return submit();
    return show('link');
  }
  options = landing.data.options;
  max = landing.data.maxChoices;
  draft.chosen = draft.chosen.filter((id) => options.some((o) => o.id === id)).slice(0, max);
  buildChoices();
  renderChoices();
  show('choose');
}

function on(id: string, event: string, handler: (e: Event) => unknown): void {
  $(id).addEventListener(event, (e) => {
    if (event === 'submit') e.preventDefault();
    handler(e);
  });
}

on('retry-landing', 'click', open);
on('choose-form', 'submit', toDetails);
on('back', 'click', () => {
  keep();
  renderChoices();
  show('choose');
});
for (const id of ['name', 'city', 'state', 'consent']) on(id, 'change', keep);
on('submit-form', 'submit', () => {
  keep();
  if (!checkDetails()) return;
  if (!draft.consent) {
    problem('consent-error', 'Confirm you’re happy for these to be shared.', 'consent');
    return input('consent').focus();
  }
  problem('consent-error', null, 'consent');
  void submit();
});
on('copy', 'click', () => {
  navigator.clipboard.writeText($<HTMLAnchorElement>('withdraw-link').href).then(
    () => say('Link copied'),
    () => say('Copying is blocked here; select the link and copy it instead'),
  );
});

void open();
