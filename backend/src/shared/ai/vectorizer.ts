const STOP_WORDS = new Set([
  'what', 'is', 'the', 'for', 'us', 'our', 'are', 'a', 'an', 'to', 'in', 'on', 'of',
  'do', 'does', 'can', 'tell', 'me', 'about', 'and', 'with', 'from', 'have', 'any',
  'my', 'we', 'how', 'when', 'where', 'why', 'who', 'this', 'that', 'there',
]);

/**
 * Generates a 128-dimensional L2-normalized pseudo-dense vector compatible
 * with existing Qdrant Cosine collections (`student_knowledge_base`, `hod_knowledge_base`).
 */
export function generateDeterministicVector(
  text: string,
  options: { dim?: number; stripStopWords?: boolean } = {},
): number[] {
  const dim = options.dim ?? 128;
  const vec = new Array<number>(dim).fill(0);
  const clean = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const allWords = clean.split(/\s+/).filter(Boolean);

  const words = options.stripStopWords
    ? (() => {
        const filtered = allWords.filter((w) => !STOP_WORDS.has(w));
        return filtered.length > 0 ? filtered : allWords;
      })()
    : allWords;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let hash = 0;
    for (let j = 0; j < word.length; j++) {
      hash = (hash * 31 + word.charCodeAt(j)) >>> 0;
    }
    vec[hash % dim] += 1.0;

    if (i < words.length - 1) {
      const bigram = `${word}_${words[i + 1]}`;
      let bHash = 0;
      for (let j = 0; j < bigram.length; j++) {
        bHash = (bHash * 37 + bigram.charCodeAt(j)) >>> 0;
      }
      vec[bHash % dim] += 1.5;
    }
  }

  let norm = 0;
  for (let i = 0; i < dim; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dim; i++) {
      vec[i] = Number((vec[i] / norm).toFixed(6));
    }
  }

  return vec;
}
