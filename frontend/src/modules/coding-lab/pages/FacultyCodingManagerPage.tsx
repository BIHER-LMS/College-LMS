import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import { EmptyState } from '../../student/components/EmptyState';
import type { AppDispatch } from '../../../store';
import { codingLabApi } from '../services/codingLabApi';
import {
  fetchCodingAnalytics,
  fetchCodingAssignments,
  type CodingLabState,
} from '../store/codingLabSlice';
import {
  DEFAULT_STARTER_CODE,
  LANGUAGE_LABELS,
  type CodingDifficulty,
  type CodingLanguage,
  type CodingTestCaseDTO,
} from '../types';

const ALL_LANGS: CodingLanguage[] = ['python', 'c', 'cpp', 'java'];

export const FacultyCodingManagerPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector((s: { codingLab?: CodingLabState }) => s.codingLab);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [difficulty, setDifficulty] = useState<CodingDifficulty>('MEDIUM');
  const [classSubjectId, setClassSubjectId] = useState('');
  const [maxScore, setMaxScore] = useState(100);
  const [timeLimitMs, setTimeLimitMs] = useState(2000);
  const [memoryLimitKb, setMemoryLimitKb] = useState(262144);
  const [isPublished, setIsPublished] = useState(false);
  const [allowedLanguages, setAllowedLanguages] = useState<CodingLanguage[]>([...ALL_LANGS]);
  const [problemMarkdown, setProblemMarkdown] = useState(
    '### Problem Statement\n\nDescribe the task, input format, constraints, and expected output.',
  );
  const [starterCode, setStarterCode] = useState<Partial<Record<CodingLanguage, string>>>({
    ...DEFAULT_STARTER_CODE,
  });
  const [activeStarterLang, setActiveStarterLang] = useState<CodingLanguage>('python');
  const [testCases, setTestCases] = useState<CodingTestCaseDTO[]>([
    { ordinal: 1, stdin: '3\n1 2 3', expectedStdout: '6', isHidden: false, points: 40, explanation: 'Sample sum' },
    { ordinal: 2, stdin: '5\n10 20 30 40 50', expectedStdout: '150', isHidden: true, points: 60, explanation: '' },
  ]);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedAnalyticsId, setSelectedAnalyticsId] = useState<string | null>(null);

  useEffect(() => {
    dispatch(fetchCodingAssignments({ includeUnpublished: true }));
  }, [dispatch]);

  const toggleLanguage = (lang: CodingLanguage) => {
    setAllowedLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang],
    );
  };

  const addTestCase = (isHidden: boolean) => {
    setTestCases((prev) => [
      ...prev,
      {
        ordinal: prev.length + 1,
        stdin: '',
        expectedStdout: '',
        isHidden,
        points: 10,
        explanation: '',
      },
    ]);
  };

  const updateTestCase = (idx: number, patch: Partial<CodingTestCaseDTO>) => {
    setTestCases((prev) => prev.map((tc, i) => (i === idx ? { ...tc, ...patch } : tc)));
  };

  const removeTestCase = (idx: number) => {
    setTestCases((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((tc, i) => ({ ...tc, ordinal: i + 1 })),
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await codingLabApi.createAssignment({
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        difficulty,
        classSubjectId: classSubjectId.trim() || null,
        maxScore,
        timeLimitMs,
        memoryLimitKb,
        isPublished,
        allowedLanguages,
        problemMarkdown,
        starterCode,
        testCases: testCases.map((tc, idx) => ({
          ordinal: idx + 1,
          stdin: tc.stdin,
          expectedStdout: tc.expectedStdout,
          isHidden: tc.isHidden,
          points: tc.points,
          explanation: tc.explanation || null,
        })),
      });
      setFeedback({ type: 'ok', text: 'Coding assignment created successfully.' });
      setTitle('');
      setSlug('');
      dispatch(fetchCodingAssignments({ includeUnpublished: true }));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to create coding assignment.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (id: string, current: boolean) => {
    try {
      await codingLabApi.updateAssignment(id, { isPublished: !current });
      dispatch(fetchCodingAssignments({ includeUnpublished: true }));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Failed to toggle publish state.' });
    }
  };

  const handleOpenAnalytics = (id: string) => {
    setSelectedAnalyticsId(id);
    dispatch(fetchCodingAnalytics(id));
  };

  const assignments = state?.assignments ?? [];
  const analytics = state?.analytics;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="font-headline-md text-headline-md text-on-surface font-semibold">
          Faculty Coding Lab Manager
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Author programming challenges, starter templates, public/hidden weighted test suites, and monitor class analytics.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg text-sm border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-error-container/50 text-on-error-container border-error/30'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Authoring Form */}
      <form
        onSubmit={handleCreate}
        className="bg-surface-container-lowest border border-outline-variant rounded-lg p-5 space-y-5"
      >
        <h2 className="text-base font-semibold text-on-surface">Create New Coding Assignment</h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">Title</label>
            <input
              required
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slug) {
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, ''),
                  );
                }
              }}
              placeholder="Two Sum"
              className="w-full px-3 py-2 text-sm rounded border border-outline-variant bg-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">Slug</label>
            <input
              required
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="two-sum"
              className="w-full px-3 py-2 text-sm font-mono rounded border border-outline-variant bg-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as CodingDifficulty)}
              className="w-full px-3 py-2 text-sm rounded border border-outline-variant bg-surface"
            >
              <option value="EASY">Easy</option>
              <option value="MEDIUM">Medium</option>
              <option value="HARD">Hard</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Class Subject UUID (Optional)
            </label>
            <input
              type="text"
              value={classSubjectId}
              onChange={(e) => setClassSubjectId(e.target.value)}
              placeholder="Dept challenge bank if blank"
              className="w-full px-3 py-2 text-xs font-mono rounded border border-outline-variant bg-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              CPU Limit (ms)
            </label>
            <input
              type="number"
              min={200}
              max={5000}
              value={timeLimitMs}
              onChange={(e) => setTimeLimitMs(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded border border-outline-variant bg-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Memory Limit (KB)
            </label>
            <input
              type="number"
              min={16384}
              max={262144}
              value={memoryLimitKb}
              onChange={(e) => setMemoryLimitKb(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded border border-outline-variant bg-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Max Score
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={maxScore}
              onChange={(e) => setMaxScore(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded border border-outline-variant bg-surface"
            />
          </div>
        </div>

        {/* Languages */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-on-surface-variant">Allowed Languages:</span>
          {ALL_LANGS.map((lang) => {
            const active = allowedLanguages.includes(lang);
            return (
              <button
                key={lang}
                type="button"
                onClick={() => toggleLanguage(lang)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface text-on-surface-variant border-outline-variant'
                }`}
              >
                {LANGUAGE_LABELS[lang]}
              </button>
            );
          })}
          <label className="ml-auto inline-flex items-center gap-2 text-xs font-medium text-on-surface">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            Publish immediately
          </label>
        </div>

        {/* Problem Statement Markdown */}
        <div>
          <label className="block text-xs font-semibold text-on-surface-variant mb-1">
            Problem Statement (Markdown)
          </label>
          <textarea
            rows={5}
            required
            value={problemMarkdown}
            onChange={(e) => setProblemMarkdown(e.target.value)}
            className="w-full p-3 font-mono text-xs rounded border border-outline-variant bg-surface"
          />
        </div>

        {/* Starter Templates */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-on-surface-variant">Starter Template:</span>
            {ALL_LANGS.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setActiveStarterLang(lang)}
                className={`px-2.5 py-1 text-xs rounded border ${
                  activeStarterLang === lang
                    ? 'bg-primary-fixed text-on-primary-fixed-variant border-primary/30 font-semibold'
                    : 'bg-surface text-on-surface-variant border-outline-variant'
                }`}
              >
                {LANGUAGE_LABELS[lang]}
              </button>
            ))}
          </div>
          <textarea
            rows={5}
            value={starterCode[activeStarterLang] ?? ''}
            onChange={(e) =>
              setStarterCode((prev) => ({ ...prev, [activeStarterLang]: e.target.value }))
            }
            className="w-full p-3 font-mono text-xs rounded border border-outline-variant bg-slate-900 text-slate-100"
          />
        </div>

        {/* Ordered Test Cases */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
              Test Cases ({testCases.length})
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => addTestCase(false)}
                className="px-2.5 py-1 text-xs font-medium rounded border border-outline-variant bg-surface hover:bg-surface-container"
              >
                + Public Sample
              </button>
              <button
                type="button"
                onClick={() => addTestCase(true)}
                className="px-2.5 py-1 text-xs font-medium rounded border border-primary/30 bg-primary-fixed text-on-primary-fixed-variant"
              >
                + Hidden Test
              </button>
            </div>
          </div>

          {testCases.map((tc, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded border border-outline-variant bg-surface items-start"
            >
              <div className="md:col-span-2 flex items-center gap-2">
                <span className="text-xs font-semibold">#{idx + 1}</span>
                <label className="inline-flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={tc.isHidden}
                    onChange={(e) => updateTestCase(idx, { isHidden: e.target.checked })}
                  />
                  Hidden
                </label>
              </div>
              <div className="md:col-span-4">
                <textarea
                  rows={2}
                  placeholder="stdin"
                  value={tc.stdin}
                  onChange={(e) => updateTestCase(idx, { stdin: e.target.value })}
                  className="w-full p-1.5 font-mono text-xs rounded border border-outline-variant bg-surface-container-lowest"
                />
              </div>
              <div className="md:col-span-4">
                <textarea
                  rows={2}
                  placeholder="expected stdout"
                  value={tc.expectedStdout}
                  onChange={(e) => updateTestCase(idx, { expectedStdout: e.target.value })}
                  className="w-full p-1.5 font-mono text-xs rounded border border-outline-variant bg-surface-container-lowest"
                />
              </div>
              <div className="md:col-span-2 flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={tc.points}
                  onChange={(e) => updateTestCase(idx, { points: Number(e.target.value) })}
                  className="w-16 p-1.5 text-xs rounded border border-outline-variant bg-surface-container-lowest"
                  title="Points weight"
                />
                {testCases.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeTestCase(idx)}
                    className="text-error text-xs font-medium hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Create Assignment'}
        </button>
      </form>

      {/* Existing Assignments & Analytics */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-lg p-5 space-y-4">
        <h2 className="text-base font-semibold text-on-surface">Existing Challenges</h2>
        {assignments.length === 0 ? (
          <EmptyState icon="code" title="No challenges created yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-3 py-2 font-semibold">Title</th>
                  <th className="px-3 py-2 font-semibold">Difficulty</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Max Score</th>
                  <th className="px-3 py-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-semibold text-on-surface">{a.title}</td>
                    <td className="px-3 py-2">{a.difficulty}</td>
                    <td className="px-3 py-2">
                      <StatusBadge
                        label={a.isPublished ? 'Published' : 'Draft'}
                        variant={a.isPublished ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="px-3 py-2">{a.maxScore}</td>
                    <td className="px-3 py-2 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(a.id, a.isPublished)}
                        className="text-primary hover:underline font-medium"
                      >
                        {a.isPublished ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenAnalytics(a.id)}
                        className="text-on-surface hover:text-primary font-medium"
                      >
                        Analytics
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {selectedAnalyticsId && analytics && analytics.assignmentId === selectedAnalyticsId && (
          <div className="mt-4 p-4 rounded-lg bg-surface border border-outline-variant space-y-4">
            <h3 className="text-sm font-semibold text-on-surface">Assignment Analytics</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 bg-surface-container-lowest rounded border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">Completion Rate</div>
                <div className="text-lg font-bold text-on-surface">{analytics.completionRate}%</div>
              </div>
              <div className="p-3 bg-surface-container-lowest rounded border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">Average Score</div>
                <div className="text-lg font-bold text-on-surface">{analytics.averageScore}</div>
              </div>
              <div className="p-3 bg-surface-container-lowest rounded border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">Avg Runtime</div>
                <div className="text-lg font-bold text-on-surface">{analytics.averageRuntimeMs} ms</div>
              </div>
              <div className="p-3 bg-surface-container-lowest rounded border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">Submissions</div>
                <div className="text-lg font-bold text-on-surface">{analytics.totalSubmissions}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {ALL_LANGS.map((lang) => (
                <StatusBadge
                  key={lang}
                  label={`${LANGUAGE_LABELS[lang]}: ${analytics.languageBreakdown[lang] ?? 0}`}
                  variant="info"
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FacultyCodingManagerPage;
