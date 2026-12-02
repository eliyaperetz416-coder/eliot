// Feedback from users (bug / idea / other) for the server inbox (OUR DESIGN). Pure.
export const FEEDBACK_KINDS = ['bug', 'idea', 'other'];
export const FEEDBACK_MAX = 1000;

/** Checks and cleans a feedback form. `screen` says where it came from ('settings' or 'crash'). */
export function buildFeedback({ kind, text }, { version = '', screen = 'settings', lang = 'he' } = {}) {
  const body = String(text ?? '').trim().slice(0, FEEDBACK_MAX);
  const k = FEEDBACK_KINDS.includes(kind) ? kind : 'other';
  const errors = {};
  if (!body) errors.text = true;
  return {
    ok: !errors.text, errors,
    value: { kind: k, body, version: String(version).replace(/[^0-9.]/g, '').slice(0, 20), screen: String(screen).replace(/[^a-z0-9/_-]/g, '').slice(0, 40), lang: lang === 'en' ? 'en' : 'he' },
  };
}

/** Maps a server/network error to a text key suffix. */
export function feedbackError(message) {
  return String(message ?? '').match(/too_many|server_full/)?.[0] ?? 'offline';
}
