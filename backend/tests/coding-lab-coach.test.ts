import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  buildCoachUserPrompt,
  enforceSocraticGuardrail,
  codingCoachService,
} from '../src/modules/coding-lab/ai/codingCoach.service';
import { aiGatewayService } from '../src/shared/ai/aiGateway.service';
import { memoryCache } from '../src/lib/cache';

describe('Coding Lab Socratic AI Coach', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ENABLE_TEST_CACHE = 'true';
    memoryCache.clear();
  });

  afterEach(() => {
    delete process.env.ENABLE_TEST_CACHE;
    memoryCache.clear();
  });

  it('never injects hidden test inputs or expected outputs into LLM prompts', () => {
    const prompt = buildCoachUserPrompt({
      tenantId: 'col-1',
      userId: 'stu-1',
      assignmentId: 'assign-1',
      title: 'Two Sum',
      problemMarkdown: 'Find indices of two numbers that add up to target.',
      language: 'python',
      sourceCode: 'def solve(): pass',
      mode: 'hint',
      stderr: 'IndexError: list index out of range',
      failedHiddenCount: 3,
      failedPublicSummary: [
        { ordinal: 1, expectedPreview: '0 1', actualPreview: '1 0' },
      ],
    });

    expect(prompt).toContain('3 hidden test case(s) failed');
    expect(prompt).toContain('confidential and intentionally withheld');
    expect(prompt).toContain('Public Test #1');
    expect(prompt).toContain('<untrusted_student_code>');
    expect(prompt).toContain('<untrusted_stderr>');
  });

  it('strips full replacement code blocks (>= 6 non-empty lines) while preserving short snippets', () => {
    const raw = [
      'Check your loop boundary first.',
      '```python',
      'for i in range(n):',
      '    x = nums[i]',
      '    if target - x in seen:',
      '        return [seen[target - x], i]',
      '    seen[x] = i',
      'return []',
      '```',
      'Tiny snippet:',
      '```python',
      'seen = {}',
      '```',
    ].join('\n');

    const guarded = enforceSocraticGuardrail(raw);
    expect(guarded.guardrailApplied).toBe(true);
    expect(guarded.text).toContain('[Full code snippet withheld by Socratic Coding Coach');
    expect(guarded.text).toContain('seen = {}');
    expect(guarded.text).not.toContain('return [seen[target - x], i]');
  });

  it('caches identical hint requests for 60s to prevent double-billing', async () => {
    const spy = vi.spyOn(aiGatewayService, 'complete').mockResolvedValue({
      content: 'Try checking whether your loop handles an empty input array.',
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
      latencyMs: 120,
    });

    const req = {
      tenantId: 'col-1',
      userId: 'stu-1',
      assignmentId: 'assign-1',
      title: 'Sum Array',
      problemMarkdown: 'Sum integers from stdin.',
      language: 'python' as const,
      sourceCode: 'print(sum([]))',
      mode: 'hint' as const,
      failedHiddenCount: 1,
    };

    const first = await codingCoachService.generateHint(req);
    const second = await codingCoachService.generateHint(req);

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(first.hint).toBe(second.hint);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('returns deterministic Socratic fallback when AI gateway is unavailable', async () => {
    vi.spyOn(aiGatewayService, 'complete').mockRejectedValue(new Error('AI unavailable'));

    const res = await codingCoachService.generateHint({
      tenantId: 'col-1',
      userId: 'stu-1',
      assignmentId: 'assign-2',
      title: 'Java Hello',
      problemMarkdown: 'Print Hello World',
      language: 'java',
      sourceCode: 'class Foo {}',
      mode: 'hint',
      stderr: 'error: class Foo is public, should be declared in a file named Foo.java',
      failedHiddenCount: 0,
    });

    expect(res.provider).toBe('fallback');
    expect(res.hint).toContain('public class Main');
  });
});
