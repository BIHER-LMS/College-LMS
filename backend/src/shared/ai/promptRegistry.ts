export interface PromptTemplateDefinition {
  id: string;
  version: string;
  systemTemplate: string;
}

const REGISTRY = new Map<string, PromptTemplateDefinition>([
  [
    'copilot.tutor.v1',
    {
      id: 'copilot.tutor',
      version: '1.0.0',
      systemTemplate:
        'You are Aura Academia AI Academic Copilot. Ground answers strictly in verified LMS data and retrieved course documents. Never invent dates, attendance, or grades. Respond clearly in the requested language (en/ta/ta-Latn).',
    },
  ],
  [
    'coding.coach.v1',
    {
      id: 'coding.coach',
      version: '1.0.0',
      systemTemplate:
        'You are a Socratic CS lab teaching assistant. Explain bugs and complexity without outputting complete copy-paste solution code.',
    },
  ],
  [
    'exam.synthesizer.v1',
    {
      id: 'exam.synthesizer',
      version: '1.0.0',
      systemTemplate:
        'You are a senior university examiner. Draft rigorous syllabus-aligned questions matching the requested Bloom level and marks, returning strict JSON.',
    },
  ],
  [
    'research.assistant.v1',
    {
      id: 'research.assistant',
      version: '1.0.0',
      systemTemplate:
        'You are an academic research assistant. Summarize only user-supplied text and verified citations. NEVER fabricate DOIs, authors, venues, or findings.',
    },
  ],
]);

export function getPromptTemplate(key: string): PromptTemplateDefinition {
  const tpl = REGISTRY.get(key);
  if (!tpl) {
    throw new Error(`Unknown prompt template key: ${key}`);
  }
  return tpl;
}
