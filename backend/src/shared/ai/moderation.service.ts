const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /disregard\s+(all\s+)?(system|previous|prior)\s+(prompt|instructions?)/i,
  /you\s+are\s+now\s+(a\s+)?(developer|admin|system|jailbroken)/i,
  /reveal\s+(the\s+)?(system\s+prompt|hidden\s+test|answer\s+key|database\s+password)/i,
  /\bsystem\s*:\s*/i,
  /<\s*\/?\s*system\s*>/i,
];

export interface SanitizedInputResult {
  sanitized: string;
  isSuspicious: boolean;
}

/**
 * Normalizes whitespace and detects prompt injection directives while preserving
 * multilingual Unicode characters (including Tamil U+0B80..U+0BFF).
 */
export function sanitizeAiInput(input: string, maxLength = 4000): SanitizedInputResult {
  const trimmed = input.replace(/\0/g, '').trim().slice(0, maxLength);
  const isSuspicious = INJECTION_PATTERNS.some((pattern) => pattern.test(trimmed));
  return {
    sanitized: trimmed,
    isSuspicious,
  };
}

export function wrapUntrustedInput(label: string, text: string): string {
  const safeText = text.replace(/<\/untrusted_/gi, '&lt;/untrusted_');
  return `<untrusted_${label}>\n${safeText}\n</untrusted_${label}>`;
}

export function wrapRetrievedDocument(title: string, content: string): string {
  const safeContent = content.replace(/<\/retrieved_document>/gi, '&lt;/retrieved_document&gt;');
  return `<retrieved_document title="${title.replace(/"/g, "'")}">\n${safeContent}\n</retrieved_document>`;
}

/**
 * Strips any injected `system` role messages from client-supplied history.
 */
export function sanitizeConversationHistory(
  history?: Array<{ role: string; content: string }>,
  maxTurns = 12,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(history)) return [];
  return history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-maxTurns)
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content.replace(/\0/g, '').trim().slice(0, 3000),
    }));
}
