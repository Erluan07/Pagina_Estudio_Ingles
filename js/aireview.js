// Revisión con IA externa (opcional): esta web es estática y no incluye ninguna IA ni claves.
// Genera un prompt listo para pegar en ChatGPT / Claude / Gemini, guarda la respuesta que pegues
// y, si indicas la nota que te dio la IA, la suma a tu perfil como una evaluación más.
import { h, today, clamp, roundHalf, toast } from './util.js';
import * as store from './store.js';

const WRITING_CRITERIA = ['Task completion (answers every point of the prompt, develops ideas)', 'Organization and coherence', 'Grammar accuracy and range', 'Vocabulary precision and register'];
const SPEAKING_CRITERIA = ['Topic development (direct answer + reason + example)', 'Coherence and organization of ideas', 'Grammar accuracy and range', 'Vocabulary precision'];

const TASK_NAMES = { email: 'Write an Email', discussion: 'Write for an Academic Discussion', interview: 'Take an Interview (spoken answers, transcribed)', free: 'free writing' };

export function buildPrompt({ skill, task, taskPrompt, minWords, text, level = 'C1' }) {
  const speaking = skill === 'speaking';
  const crit = (speaking ? SPEAKING_CRITERIA : WRITING_CRITERIA).map((c, i) => `   ${i + 1}) ${c}`).join('\n');
  return `You are an experienced TOEFL iBT (2026 format) ${speaking ? 'speaking' : 'writing'} rater and English teacher. The student is a Spanish speaker who needs band 5.0 (CEFR ${level}) for a master's admission requirement. Write ALL your feedback in SPANISH, but keep every English example, correction and rewritten sentence in English. Be strict and realistic: do not inflate the score.

TASK TYPE: ${speaking && task === 'free' ? 'a spoken summary (transcribed)' : (TASK_NAMES[task] || task)}${minWords ? ` (expected length: at least ${minWords} words)` : ''}
TASK PROMPT:
"""
${(taskPrompt || '').trim()}
"""

STUDENT ${speaking ? 'TRANSCRIPT (what the student said; pronunciation and fluency cannot be judged from text, so comment only on content, language and organization)' : 'RESPONSE'}:
"""
${text.trim()}
"""

Evaluate using these criteria, each scored 0-5:
${crit}

Reply with EXACTLY this structure:
1. NOTA: an estimated TOEFL band from 1 to 6 in steps of 0.5, plus one line justifying it.
2. PUNTOS POR CRITERIO: the 0-5 score for each criterion with one sentence each.
3. ERRORES: a table with columns | original sentence | correction | error type (grammar, article, tense, word choice, preposition, punctuation...) | short explanation in Spanish |. Include every real error you find, not just a sample.
4. TRES PRIORIDADES: the three most valuable things to improve next, each with a concrete exercise.
5. VERSIÓN MEJORADA: rewrite my text at band 5.5 level, keeping my own ideas.
6. The very last line must be exactly: NOTA_TOTAL: X.X   (the band from point 1).`;
}

/** Extrae NOTA_TOTAL de la respuesta pegada (si existe). */
export function parseBand(txt) {
  const m = txt.match(/NOTA_TOTAL:\s*([1-6](?:[.,][05])?)/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

async function copy(text, fallbackEl) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    if (fallbackEl) { fallbackEl.focus(); fallbackEl.select(); try { return document.execCommand('copy'); } catch (er) { return false; } }
    return false;
  }
}

/**
 * Panel plegable. opts: { id, skill, task, taskPrompt, minWords, getText(), ctx, transcriptField }
 * Si transcriptField es true muestra una caja para escribir lo que dijiste (Speaking).
 */
export function aiReviewPanel({ id, skill, task, taskPrompt, minWords, getText, ctx, transcriptField }) {
  const key = 'ai:' + id;
  const saved = store.get().drafts[key] || {};
  const transcript = transcriptField ? h('textarea', { rows: 5, id: 'tr-' + id, 'aria-label': 'Transcripción de lo que dijiste', placeholder: 'Escribe (o dicta) aquí, en inglés, lo que dijiste en tus respuestas…' }) : null;
  if (transcript) transcript.value = saved.transcript || '';
  const preview = h('textarea', { rows: 6, readonly: true, 'aria-label': 'Prompt para la IA', class: 'mono' });
  const reply = h('textarea', { rows: 8, id: 'reply-' + id, 'aria-label': 'Respuesta de la IA', placeholder: 'Pega aquí la respuesta completa de la IA…' });
  reply.value = saved.reply || '';
  const band = h('input', { type: 'number', min: 1, max: 6, step: 0.5, id: 'band-' + id, 'aria-label': 'Nota que te dio la IA (1 a 6)', value: saved.band ?? '' });
  const msg = h('div', { role: 'status', 'aria-live': 'polite' });
  const persist = () => store.update((s) => { s.drafts[key] = { reply: reply.value, band: band.value, transcript: transcript ? transcript.value : undefined }; });
  reply.addEventListener('input', () => { persist(); const b = parseBand(reply.value); if (b !== null && !band.value) { band.value = b; persist(); } });
  band.addEventListener('change', persist);
  if (transcript) transcript.addEventListener('input', persist);

  const build = () => {
    const text = transcript ? transcript.value : getText();
    if (!text || text.trim().split(/\s+/).length < 5) { msg.replaceChildren(h('div', { class: 'notice' }, transcript ? 'Escribe primero la transcripción de lo que dijiste.' : 'Escribe primero tu texto (al menos unas palabras).')); return null; }
    const p = buildPrompt({ skill, task, taskPrompt, minWords, text });
    preview.value = p;
    return p;
  };
  const copyBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const p = build(); if (!p) return;
    const ok = await copy(p, preview);
    msg.replaceChildren(h('div', { class: `notice ${ok ? 'good' : ''}` }, ok ? 'Prompt copiado. Pégalo en la IA que prefieras (enlaces abajo), espera su respuesta y pégala en la segunda caja.' : 'No pude copiar automáticamente: selecciona el texto de la caja «Prompt» y cópialo (Ctrl+C).'));
    toast(ok ? 'Prompt copiado' : 'Copia el texto manualmente');
  } }, '📋 Copiar prompt para la IA');
  const saveBtn = h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => {
    const b = Number(band.value);
    if (!b || b < 1 || b > 6) { msg.replaceChildren(h('div', { class: 'notice' }, 'Escribe la nota de la IA (entre 1 y 6) para guardarla en tu progreso.')); return; }
    const val = clamp(roundHalf(b), 1, 6);
    persist();
    store.update((s) => {
      s.evals = s.evals.filter((e) => e.task !== id + ':ia');
      s.evals.push({ date: today(), day: ctx && ctx.day != null ? ctx.day : null, skill, task: id + ':ia', avg: val - 1, band: val, scores: {}, kind: 'ia' });
    });
    msg.replaceChildren(h('div', { class: 'notice good' }, `Nota de la IA guardada (banda ${val}). Entra al panel de progreso junto con tus demás evaluaciones.`));
  } }, 'Guardar la nota de la IA en mi progreso');

  const link = (href, t) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t);
  return h('details', { class: 'reveal ai-panel' },
    h('summary', null, '🤖 Pedir revisión a una IA (opcional)'),
    h('p', { class: 'small muted' }, 'Esta página no incluye ninguna IA (es estática y gratuita). Copia el prompt, pégalo en la IA que uses y pega aquí su respuesta. Tu texto se enviará solo a la IA que tú elijas.'),
    transcript ? h('div', null, h('label', { class: 'small muted', for: 'tr-' + id }, 'Transcripción de tus respuestas (la IA no oye el audio):'), transcript) : null,
    h('div', { class: 'btn-row' }, copyBtn),
    h('label', { class: 'small muted', for: 'prompt-' + id }, 'Prompt (se rellena al copiar):'),
    (preview.id = 'prompt-' + id, preview),
    h('p', { class: 'small' }, 'Abrir: ', link('https://chatgpt.com/', 'ChatGPT'), ' · ', link('https://claude.ai/new', 'Claude'), ' · ', link('https://gemini.google.com/', 'Gemini')),
    h('label', { class: 'small muted', for: 'reply-' + id }, 'Respuesta de la IA:'), reply,
    h('p', null, h('label', { for: 'band-' + id }, 'Nota que te dio la IA (1-6): '), band, ' ', h('span', { class: 'small muted' }, '(se rellena sola si la IA termina con «NOTA_TOTAL: X.X»)')),
    h('div', { class: 'btn-row' }, saveBtn), msg,
    h('p', { class: 'small muted' }, 'Consejo: pídele también que te haga 3 ejercicios cortos sobre tus errores más frecuentes y apúntalos en tu banco de errores. Recuerda que una IA puede equivocarse: compara con el modelo de la lección.'));
}
