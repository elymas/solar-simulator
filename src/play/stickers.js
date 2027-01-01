// Sticker inventory + daily mission completion persistence (SPEC-PLAY-001 M1).
//
// One namespaced key holds ONE JSON blob (plan.md §B: "Single JSON blob under one
// namespaced key"). Key choice: 'solar.play' — sibling of KIDS-001's 'solar.muted',
// and deliberately NOT 'solar.play.state' so the whole play layer keeps a single
// storage entry as it grows. Stickers and per-date completions live together so
// corrupt-state recovery is exactly one read/parse/validate/reset path.
//
// Every path degrades to session memory rather than throwing: a blocked or full
// localStorage must cost the child their sticker history, never the app.

export const PLAY_STATE_KEY = 'solar.play';

const EMPTY = () => ({ stickers: [], done: {} });

// @MX:ANCHOR: [AUTO] The only reader/writer of PLAY_STATE_KEY. Mission engine,
// sticker book and mission HUD all persist through the store this returns.
// @MX:SPEC: [AUTO] SPEC-PLAY-001 REQ-PLAY-403
// @MX:REASON: [AUTO] fan_in >= 3 (missions engine + StickerBook + mission HUD in
// later milestones). A second writer touching the key directly would break the
// single-blob invariant that makes the defensive reset one code path.
/**
 * Build a play-state store over an injectable storage backend.
 * @param {{storage?: {getItem: Function, setItem: Function} | null}} [options]
 *   `undefined` uses the browser localStorage; `null` forces session memory.
 */
export function createStickerStore({ storage = readGlobalStorage() } = {}) {
  const state = load(storage);

  function persist() {
    try {
      storage?.setItem(PLAY_STATE_KEY, JSON.stringify(state));
    } catch {
      // Quota, private browsing, disabled storage: the in-memory `state` stays
      // authoritative for this session (acceptance.md §3 documented degradation).
    }
  }

  return {
    /** @returns {string[]} earned sticker ids, in award order */
    planOn(date) {
      return state.plan?.date === date ? [...state.plan.ids] : null;
    },
    pinPlan(date, ids, version) {
      state.plan = { date, version, ids:[...ids] };
      persist();
    },
    memory(id) {
      const value = state.memories?.[id];
      return validMemory(value) ? {...value} : null;
    },
    remember(id, body, story) {
      if (!validDiscovery(id) || !validMemory({body,story})) return;
      (state.memories ??= {})[id] = {body,story};
      persist();
    },
    discoveries: () => [...(state.discoveries ?? [])],
    discover(id) {
      if (!validDiscovery(id) || state.discoveries?.includes(id)) return false;
      (state.discoveries ??= []).push(id);
      persist();
      return true;
    },
    stickers: () => [...state.stickers],
    hasSticker: (id) => state.stickers.includes(id),
    /** @returns {boolean} true only on the FIRST award — the award-once invariant */
    awardSticker(id) {
      if (!id || state.stickers.includes(id)) return false;
      state.stickers.push(id);
      persist();
      return true;
    },
    /** @param {string} date - 'YYYY-MM-DD' real calendar date */
    completedOn: (date) => [...(state.done[date] ?? [])],
    /** @returns {boolean} true only on the first completion of that mission that day */
    markCompleted(date, missionId) {
      if (!date || !missionId) return false;
      const list = state.done[date] ?? (state.done[date] = []);
      if (list.includes(missionId)) return false;
      list.push(missionId);
      persist();
      return true;
    },
  };
}

// @MX:NOTE: [AUTO] Defensive parse. Absent key, malformed JSON, a non-object blob
// and wrong field types all collapse to the same empty inventory — silently, since
// a console warning would surface a storage detail to a 5-year-old's parent as if
// the app were broken.
function load(storage) {
  let raw = null;
  try {
    raw = storage?.getItem(PLAY_STATE_KEY) ?? null;
  } catch {
    return EMPTY();
  }
  if (!raw) return EMPTY();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY();
  }
  if (!isPlainObject(parsed)) return EMPTY();

  const stickers = parsed.stickers;
  const done = parsed.done;
  if (!Array.isArray(stickers) || !stickers.every((s) => typeof s === 'string')) return EMPTY();
  if (!isPlainObject(done)) return EMPTY();

  const cleanDone = {};
  for (const [date, list] of Object.entries(done)) {
    if (!Array.isArray(list) || !list.every((id) => typeof id === 'string')) return EMPTY();
    cleanDone[date] = [...list];
  }
  const state = { stickers: [...stickers], done: cleanDone };
  if (isPlainObject(parsed.memories)) {
    state.memories = Object.fromEntries(Object.entries(parsed.memories)
      .filter(([id, value]) => validDiscovery(id) && validMemory(value)));
  }
  const plan = parsed.plan;
  if (isPlainObject(plan) && typeof plan.date === 'string' && Number.isInteger(plan.version)
    && Array.isArray(plan.ids) && plan.ids.every(id => typeof id === 'string')) {
    state.plan = {date:plan.date, ids:[...plan.ids], version:plan.version};
  }
  if (Array.isArray(parsed.discoveries)) {
    state.discoveries = [...new Set(parsed.discoveries.filter(validDiscovery))];
  }
  return state;
}

function validMemory(value) {
  return isPlainObject(value) && typeof value.body === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(value.body)
    && Number.isInteger(value.story) && value.story >= 0 && value.story < 10;
}

function validDiscovery(id) {
  return typeof id === 'string' && /^[a-z][a-z-]{1,30}$/.test(id);
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Reading the global is itself a trust boundary: `localStorage` throws
// SecurityError on an opaque origin before any getItem guard can run (same
// reasoning as tts.js).
function readGlobalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
