const EMOTION_TAG = /\[(?:neutral|happy|annoyed|embarrassed|sad|surprised|sleepy)\]/g;

/** Cleans one sentence for TTS. Returns '' when there is nothing to say. */
export function speakableText(sentence: string): string {
  let t = sentence.replace(EMOTION_TAG, '');
  t = t.replace(/\*[^*]*\*/g, '').replace(/\*/g, '');
  t = t.replace(/[Ѐ-ӿ]+/g, '');
  t = t.replace(/\bnya+h?~*/gi, (m) => (m[0] === 'N' ? 'Nyah' : 'nyah'));
  t = t.replace(/\s*[—–]\s*/g, ', ').replace(/,(?:\s*,)+/g, ',');
  t = t.replace(/[^\p{L}\p{N}\s.,!?'"’\-:;()…%&+/]/gu, '');
  t = t
    .replace(/""|''|\(\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ +([,.!?])/g, '$1')
    .replace(/^[\s,;:.!?…-]+/, '')
    .replace(/\s+$/, '');
  return /[A-Za-z0-9]/.test(t) ? t : '';
}
