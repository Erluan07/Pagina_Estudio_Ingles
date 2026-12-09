// Pronunciación del vocabulario: IPA (data/pron.json) + audio pregrabado, con respaldo de Web Speech.
import { h, fetchJSON } from './util.js';

let cache = null;
export async function loadPron() {
  if (cache) return cache;
  try { cache = await fetchJSON('data/pron.json'); } catch (e) { cache = {}; }
  return cache;
}
export const ipaOf = (w) => (cache && cache[w] ? cache[w].ipa : '');

let current = null;
function speak(txt, rate = 0.9) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(txt); u.lang = 'en-US'; u.rate = rate;
  window.speechSynthesis.speak(u);
}
/** Reproduce el audio de la palabra; si falta o falla, usa la voz del navegador. */
export function playWord(w) {
  if (current) { current.pause(); current = null; }
  const info = cache && cache[w];
  if (!info) return speak(w);
  const a = new Audio(info.file);
  current = a;
  a.addEventListener('error', () => speak(w));
  a.play().catch(() => speak(w));
}
export const speakExample = (txt) => speak(txt, 0.95);

/** Controles reutilizables: IPA + botones de pronunciación y de frase de ejemplo. */
export function pronControls(card) {
  const ipa = ipaOf(card.w);
  return {
    ipa: ipa ? h('div', { class: 'pron', lang: 'en', 'aria-label': `Pronunciación: ${ipa}` }, `/${ipa}/`) : null,
    buttons: [
      h('button', { class: 'btn btn-ghost btn-small', type: 'button', onclick: () => playWord(card.w), 'aria-label': `Escuchar ${card.w}` }, '🔊 Palabra'),
      card.ex ? h('button', { class: 'btn btn-ghost btn-small', type: 'button', onclick: () => speakExample(card.ex), 'aria-label': 'Escuchar la frase de ejemplo' }, '🔊 Ejemplo') : null,
    ],
  };
}
