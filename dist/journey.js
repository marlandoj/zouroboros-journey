// journey.js — the journey JSON schema, normalization and the archetype rule.
// Pure module: no DOM, no globals. Imported by the browser app and by the
// node tests alike.

export const SCHEMA_VERSION = 1;

/** The archetype rule, stated once and reused on screen, in the README and in tests. */
export const ARCHETYPE = Object.freeze({
  name: 'THE SYSTEM THAT OUTLIVED ITS HOST',
  hostsChapterId: 'hosts',
  minHosts: 3,
  rule:
    'Awarded when a single system has run under 3 or more hosts in one year while keeping its memory, skills and factory intact.',
});

/** What a journey earns when the rule does not fire. Deterministic as well. */
export const FALLBACK_ARCHETYPE = Object.freeze({
  name: 'THE SYSTEM THAT KEPT ITS HOST',
  rule:
    'Fewer than 3 hosts in the year: the system ran where it was born. The rule for THE SYSTEM THAT OUTLIVED ITS HOST needs 3 or more.',
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNonEmptyStr = (v) => isStr(v) && v.trim().length > 0;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Format a number the way the dataset does: en-US grouping of the integer part,
 * and every fractional digit the value carries. Nothing is rounded: 2.5 -> "2.5",
 * 2.345 -> "2.345", 1234.5 -> "1,234.5", 1475 -> "1,475".
 */
export function formatDisplay(value) {
  if (!isFiniteNum(value)) return '';
  const sign = value < 0 ? '-' : '';
  const plain = Math.abs(value).toString();
  if (/e/i.test(plain)) return value.toLocaleString('en-US', { maximumFractionDigits: 20 }); // beyond 1e21 or below 1e-6: let Intl spell it out
  const [int, frac] = plain.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac ? `${sign}${grouped}.${frac}` : `${sign}${grouped}`;
}

/** Number of decimal places a display string shows ("2.5" -> 1, "1,475" -> 0). */
export function displayDecimals(display) {
  const m = /\.(\d+)$/.exec(String(display));
  return m ? m[1].length : 0;
}

/** Parse a display string such as "1,475" back to a number, or NaN. */
export function parseDisplay(display) {
  if (!isStr(display)) return NaN;
  const cleaned = display.replace(/[,\s_]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

/**
 * Strict structural validation. Returns { ok: true } or { ok: false, errors: [...] }.
 * Hard errors are things we cannot render around; soft gaps are handled in normalize().
 */
export function validateJourney(input) {
  const errors = [];
  if (!isObj(input)) {
    return { ok: false, errors: ['Journey must be a JSON object at the top level.'] };
  }
  if (!isObj(input.meta)) {
    errors.push('meta must be an object with subject and year.');
  } else {
    if (!isNonEmptyStr(input.meta.subject)) errors.push('meta.subject must be a non-empty string.');
    if (!Number.isInteger(input.meta.year)) errors.push('meta.year must be an integer.');
    if (input.meta.title !== undefined && !isStr(input.meta.title)) errors.push('meta.title must be a string when present.');
  }
  if (!Array.isArray(input.chapters)) {
    errors.push('chapters must be an array.');
  } else if (input.chapters.length === 0) {
    errors.push('chapters must contain at least one chapter.');
  } else {
    const seen = new Set();
    input.chapters.forEach((ch, i) => {
      const at = `chapters[${i}]`;
      if (!isObj(ch)) { errors.push(`${at} must be an object.`); return; }
      if (!isNonEmptyStr(ch.id)) errors.push(`${at}.id must be a non-empty string.`);
      else if (seen.has(ch.id)) errors.push(`${at}.id "${ch.id}" is duplicated.`);
      else seen.add(ch.id);
      if (!isNonEmptyStr(ch.title)) errors.push(`${at}.title must be a non-empty string.`);
      if (!isObj(ch.headline)) errors.push(`${at}.headline must be an object with value and label.`);
      else {
        if (!isFiniteNum(ch.headline.value)) errors.push(`${at}.headline.value must be a finite number.`);
        if (ch.headline.display !== undefined && !isStr(ch.headline.display)) errors.push(`${at}.headline.display must be a string when present.`);
        if (ch.headline.display !== undefined && isFiniteNum(ch.headline.value) && parseDisplay(ch.headline.display) !== ch.headline.value) {
          errors.push(`${at}.headline.display "${ch.headline.display}" does not equal headline.value ${ch.headline.value}.`);
        }
        if (!isNonEmptyStr(ch.headline.label)) errors.push(`${at}.headline.label must be a non-empty string.`);
      }
      if (ch.lines !== undefined) {
        if (!Array.isArray(ch.lines) || !ch.lines.every(isStr)) errors.push(`${at}.lines must be an array of strings when present.`);
      }
    });
  }
  if (input.archetype !== undefined) {
    if (!isObj(input.archetype)) errors.push('archetype must be an object when present.');
    else {
      if (input.archetype.name !== undefined && !isStr(input.archetype.name)) errors.push('archetype.name must be a string when present.');
      if (input.archetype.rule !== undefined && !isStr(input.archetype.rule)) errors.push('archetype.rule must be a string when present.');
      if (input.archetype.card !== undefined) {
        if (!isObj(input.archetype.card)) errors.push('archetype.card must be an object when present.');
        else if (input.archetype.card.lines !== undefined && (!Array.isArray(input.archetype.card.lines) || !input.archetype.card.lines.every(isStr))) {
          errors.push('archetype.card.lines must be an array of strings when present.');
        }
      }
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}

/** Find the hosts chapter and read its headline value (NaN when absent). */
export function hostCount(journey) {
  const ch = (journey?.chapters || []).find((c) => c && c.id === ARCHETYPE.hostsChapterId);
  const v = ch?.headline?.value;
  return isFiniteNum(v) ? v : NaN;
}

/**
 * The archetype rule, applied to the data. Deterministic:
 *   hosts chapter headline value >= 3  ->  THE SYSTEM THAT OUTLIVED ITS HOST
 *   otherwise                           ->  fallback archetype
 */
export function deriveArchetype(journey) {
  const hosts = hostCount(journey);
  const qualifies = Number.isFinite(hosts) && hosts >= ARCHETYPE.minHosts;
  const base = qualifies ? ARCHETYPE : FALLBACK_ARCHETYPE;
  return {
    name: base.name,
    rule: base.rule,
    qualifies,
    hosts,
    threshold: ARCHETYPE.minHosts,
    evidence: Number.isFinite(hosts)
      ? `${formatDisplay(hosts)} host${hosts === 1 ? '' : 's'} ${qualifies ? '≥' : '<'} ${ARCHETYPE.minHosts}`
      : 'no hosts chapter in this journey',
  };
}

/** Default share-card lines when the journey does not carry any: one per chapter. */
export function defaultCardLines(chapters) {
  return chapters.map((c) => `${c.headline.display} ${c.headline.label.toLowerCase()}`);
}

/**
 * Normalize a validated journey into the shape the screens render.
 * Fills the soft gaps (missing display, lines, title, archetype, card) and
 * reports each fill as a warning so the loader can tell the visitor.
 */
export function normalizeJourney(input) {
  const v = validateJourney(input);
  if (!v.ok) throw new JourneyError(v.errors);
  const warnings = [];
  const meta = {
    subject: input.meta.subject.trim(),
    year: input.meta.year,
    title: isNonEmptyStr(input.meta.title) ? input.meta.title : `${input.meta.year} Wrapped — ${input.meta.subject.trim()}`,
    generated: isStr(input.meta.generated) ? input.meta.generated : null,
    note: isStr(input.meta.note) ? input.meta.note : null,
  };
  if (!isNonEmptyStr(input.meta.title)) warnings.push('meta.title missing; built one from subject and year.');

  const chapters = input.chapters.map((ch, i) => {
    const display = isStr(ch.headline.display) ? ch.headline.display : formatDisplay(ch.headline.value);
    if (!isStr(ch.headline.display)) warnings.push(`chapters[${i}] (${ch.id}) headline.display missing; formatted the value.`);
    const lines = Array.isArray(ch.lines) ? ch.lines.filter(isNonEmptyStr) : [];
    if (!Array.isArray(ch.lines) || lines.length === 0) warnings.push(`chapters[${i}] (${ch.id}) has no lines; showing the headline only.`);
    return {
      id: ch.id,
      index: i,
      title: ch.title,
      headline: { value: ch.headline.value, display, label: ch.headline.label },
      lines,
    };
  });

  const derived = deriveArchetype({ chapters });
  const given = isObj(input.archetype) ? input.archetype : null;
  if (!given) warnings.push('archetype missing; derived it from the hosts rule.');
  const givenName = isNonEmptyStr(given?.name) ? given.name.trim() : null;
  const matchesRule = givenName ? givenName.toUpperCase() === derived.name : true;
  // The rule governs the award: the name shown on screen and on the card is always the
  // derived one. A supplied name that disagrees is kept as `given` and noted as supplied-by-data.
  const archetype = {
    name: derived.name,
    given: givenName,
    rule: matchesRule && isNonEmptyStr(given?.rule) ? given.rule : derived.rule,
    derived,
    matchesRule,
    card: {
      lines: Array.isArray(given?.card?.lines) && given.card.lines.length
        ? given.card.lines.filter(isNonEmptyStr)
        : defaultCardLines(chapters),
    },
  };
  if (!(Array.isArray(given?.card?.lines) && given.card.lines.length)) warnings.push('archetype.card.lines missing; built the card from chapter headlines.');
  if (!matchesRule) warnings.push(`archetype.name "${givenName}" does not match the rule result "${derived.name}"; awarding the rule result and noting the supplied name.`);

  return { schemaVersion: SCHEMA_VERSION, meta, chapters, archetype, warnings };
}

export class JourneyError extends Error {
  constructor(errors) {
    const list = Array.isArray(errors) ? errors : [String(errors)];
    super(list[0] || 'Invalid journey JSON.');
    this.name = 'JourneyError';
    this.errors = list;
  }
}
