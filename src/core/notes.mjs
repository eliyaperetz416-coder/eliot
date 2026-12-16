// A note that belongs to an exercise, not to one workout ("seat at 4", "narrow grip"). OUR DESIGN (improvements doc, item 5). Pure.
// Kept per phone like the plate weights, and it travels in the backup file and the account copy (small: at most 200 notes of 200 characters).
export const NOTE_MAX = 200;
export const NOTES_MAX = 200;
const ID = /^[\w.\-]{1,80}$/;

/** One note as text: no hidden characters, no line breaks, no half emoji, trimmed, at most NOTE_MAX characters. '' when nothing is left. */
export function cleanNote(text) {
  const s = String(text ?? '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁤⁦-⁩﻿]/g, '')
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .trim();
  return [...s].slice(0, NOTE_MAX).join('').trim();
}

/** A saved notes object made safe: { exerciseId: text }, valid ids, cleaned text, empty ones dropped, at most NOTES_MAX kept. */
export function cleanNotes(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, text] of Object.entries(raw)) {
    if (Object.keys(out).length >= NOTES_MAX) break;
    if (!ID.test(id) || typeof text !== 'string') continue;
    const n = cleanNote(text);
    if (n) out[id] = n;
  }
  return out;
}

/** The notes with one exercise's note set (an empty text removes it). Returns the same notes when the list is full and this is a new one. */
export function withNote(notes, exerciseId, text) {
  const cur = cleanNotes(notes);
  if (!ID.test(String(exerciseId))) return cur;
  const n = cleanNote(text);
  const next = { ...cur };
  if (n) { if (!(exerciseId in next) && Object.keys(next).length >= NOTES_MAX) return cur; next[exerciseId] = n; } else delete next[exerciseId];
  return next;
}
