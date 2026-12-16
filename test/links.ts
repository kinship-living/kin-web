// Links and what the stub received through them (stub.mjs).
import { randomBytes } from 'node:crypto';
import type { Args } from '../vouch/src/contract.ts';

export const token = (): string => `open-${randomBytes(24).toString('base64url')}`;

export async function received(link: string): Promise<{ args: Args<'submit_vouch'>; withdrawn: boolean }[]> {
  return (await fetch(`http://127.0.0.1:54540/vouches/${link}`)).json() as never;
}
