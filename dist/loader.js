// loader.js — turn text (a dropped file, a pasted blob, the bundled sample)
// into a normalized journey, or into a readable rejection.
// Pure: no DOM. The browser glue (File reading, drag events) lives in app.js.

import { normalizeJourney, JourneyError } from './journey.js';

export const MAX_BYTES = 2 * 1024 * 1024; // a journey is a few KB; refuse anything absurd

/**
 * Parse journey text.
 * Returns { ok: true, journey, warnings } or { ok: false, message, errors }.
 * Never throws.
 */
export function loadJourneyText(text, { source = 'file' } = {}) {
  if (typeof text !== 'string') {
    return reject(`Could not read the ${source}.`, ['Input was not text.']);
  }
  if (text.length > MAX_BYTES) {
    return reject(`That ${source} is too large to be a journey JSON.`, [`Size ${text.length} bytes exceeds ${MAX_BYTES}.`]);
  }
  const trimmed = text.replace(/^﻿/, '').trim();
  if (!trimmed) {
    return reject(`The ${source} is empty.`, ['No JSON found.']);
  }
  let data;
  try {
    data = JSON.parse(trimmed);
  } catch (err) {
    return reject(`That ${source} is not valid JSON.`, [err.message]);
  }
  try {
    const journey = normalizeJourney(data);
    return { ok: true, journey, warnings: journey.warnings };
  } catch (err) {
    if (err instanceof JourneyError) {
      return reject(`That ${source} is JSON, but not a journey.`, err.errors);
    }
    return reject(`Could not load the ${source}.`, [String(err && err.message || err)]);
  }
}

/** Convenience for already-parsed objects (the bundled sample module). */
export function loadJourneyObject(data, { source = 'sample' } = {}) {
  try {
    const journey = normalizeJourney(data);
    return { ok: true, journey, warnings: journey.warnings };
  } catch (err) {
    if (err instanceof JourneyError) return reject(`The ${source} is not a journey.`, err.errors);
    return reject(`Could not load the ${source}.`, [String(err && err.message || err)]);
  }
}

function reject(message, errors) {
  return { ok: false, message, errors };
}
