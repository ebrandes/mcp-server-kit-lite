import { createHash, timingSafeEqual } from 'node:crypto';
import type { ApiKeyEntry } from './config.js';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Returns the label of the configured key that `presented` matches, or `undefined`.
 *
 * Same construction as the full kit's HTTP auth: only SHA-256 digests are compared
 * (so `timingSafeEqual` always sees equal-length inputs) and every configured key is
 * compared on every call, so timing reveals neither how much of a key matched nor
 * which key it was. Over stdio there is no per-request caller, so this runs once at
 * startup as a gate: the server refuses to serve unless the launching environment
 * presents a key the operator configured.
 */
export function findKeyLabel(keys: readonly ApiKeyEntry[], presented: string | undefined): string | undefined {
  if (presented === undefined || presented === '') return undefined;
  const digest = sha256(presented);
  let label: string | undefined;
  for (const candidate of keys) {
    // No early exit: the loop always runs to the end.
    const equal = timingSafeEqual(digest, sha256(candidate.key));
    label ??= equal ? candidate.label : undefined;
  }
  return label;
}
