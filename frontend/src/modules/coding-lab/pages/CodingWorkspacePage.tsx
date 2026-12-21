import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { MarkdownViewer } from '../../../components/MarkdownViewer';
import { ErrorState, LoadingSkeleton } from '../../student/components/LoadingSkeleton';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { AppDispatch } from '../../../store';
import {
  clearAiDebug,
  fetchCodingAssignmentDetail,
  fetchCodingSubmissions,
  requestCodingAiDebug,
  resetWorkspace,
  runCodingPractice,
  setActiveLanguage,
  setCustomStdin,
  submitCodingSolution,
  type CodingLabState,
} from '../store/codingLabSlice';
import {
  DEFAULT_STARTER_CODE,
  getDraftStorageKey,
  type CodingLanguage,
} from '../types';
import { ConsoleTestRunner } from '../components/ConsoleTestRunner';
import { AiDebugPanel } from '../components/AiDebugPanel';
import { SubmissionHistoryTab } from '../components/SubmissionHistoryTab';

// Lazy-load CodeMirror 6 so entry bundle never pays editor weight
const CodeMirrorPane = lazy(() => import('../components/CodeMirrorPane'));

const EditorFallback: React.FC = () => (
  <div className="h-[360px] flex items-center justify-center bg-surface-container-low border border-outline-variant rounded-lg text-sm text-on-surface-variant">
    Loading code editor...
  </div>
);

export const CodingWorkspacePage: React.FC = () => {
  const { assignmentId = '' } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector((s: { codingLab?: CodingLabState }) => s.codingLab);

  const localUser = JSON.parse(localStorage.getItem('lms_user') || '{}');
  const uid: string = localUser.uid || localUser.email || 'anon';
  const backPath =
    localUser.role === 'HOD'
      ? '/hod/coding-lab'
      : localUser.role === 'FACULTY' || localUser.role === 'TRAINER'
        ? '/faculty/coding-lab'
        : '/student/coding-lab';

  const [leftTab, setLeftTab] = useState<'problem' | 'submissions' | 'coach'>('problem');
  const [sourceCode, setSourceCode] = useState('');

  const assignment = state?.activeAssignment ?? null;
  const language: CodingLanguage = state?.activeLanguage ?? 'python';
  const customStdin = state?.customStdin ?? '';

  useEffect(() => {
    if (!assignmentId) return;
    dispatch(fetchCodingAssignmentDetail(assignmentId));
    dispatch(fetchCodingSubmissions(assignmentId));
    return () => {
      dispatch(resetWorkspace());
    };
  }, [assignmentId, dispatch]);

  // Restore draft from localStorage (keyed by uid + assignmentId + language) or starter code
  useEffect(() => {
    if (!assignment) return;
    try {
      const saved = localStorage.getItem(getDraftStorageKey(uid, assignment.id, language));
      if (saved !== null) {
        setSourceCode(saved);
        return;
      }
    } catch {
      // Ignore storage access errors
    }
    const starter = assignment.starterCode?.[language] ?? DEFAULT_STARTER_CODE[language];
    setSourceCode(starter);
  }, [assignment, language, uid]);

  const handleLanguageChange = (nextLang: CodingLanguage) => {
    dispatch(setActiveLanguage(nextLang));
  };

  const handleRunCustom = () => {
    if (!assignment) return;
    dispatch(
      runCodingPractice({
        assignmentId: assignment.id,
        language,
        sourceCode,
        customStdin,
      }),
    );
  };

  const handleRunSamples = () => {
    if (!assignment) return;
    dispatch(
      runCodingPractice({
        assignmentId: assignment.id,
        language,
        sourceCode,
      }),
    );
  };

  const handleSubmit = async () => {
    if (!assignment) return;
    const action = await dispatch(
      submitCodingSolution({
        assignmentId: assignment.id,
        language,
        sourceCode,
      }),
    );
    if (submitCodingSolution.fulfilled.match(action)) {
      dispatch(fetchCodingSubmissions(assignment.id));
    }
  };

  const handleAiDebug = (mode: 'hint' | 'explain') => {
    if (!assignment) return;
    dispatch(clearAiDebug());
    const lastResult = state?.lastResult;
    const failedHiddenCount =
      lastResult?.results.filter((r) => r.isHidden && !r.passed).length ?? 0;
    const failedPublicSummary = lastResult?.results
      .filter((r) => !r.isHidden && !r.passed)
      .slice(0, 5)
      .map((r) => ({
        ordinal: r.ordinal,
        expectedPreview: (r.expected || '').slice(0, 300),
        actualPreview: (r.actual || '').slice(0, 300),
      }));

    setLeftTab('coach');
    dispatch(
      requestCodingAiDebug({
        assignmentId: assignment.id,
        language,
        sourceCode,
        mode,
        stderr: lastResult?.stderr ?? null,
        failedHiddenCount,
        failedPublicSummary,
        submissionId: lastResult?.submissionId,
      }),
    );
  };

  if (state?.activeAssignmentLoading && !assignment) {
    return (
      <div className="p-6">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="p-6">
        <ErrorState
          message={state?.executionError || 'Coding assignment not found or inaccessible.'}
          onRetry={() => dispatch(fetchCodingAssignmentDetail(assignmentId))}
        />
      </div>
    );
  }

  const publicTestCases = assignment.testCases.filter((tc) => !tc.isHidden);

  return (
    <div className="p-4 lg:p-5 max-w-[1600px] mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="inline-flex items-center gap-1 text-xs font-medium text-on-surface-variant hover:text-primary"
          >
            <span className="material-symbols-outlined text-[18px]">arrow_back</span>
            <span>Challenges</span>
          </button>
          <div className="h-4 w-px bg-outline-variant" />
          <h1 className="text-base font-semibold text-on-surface">{assignment.title}</h1>
          <StatusBadge
            label={assignment.difficulty}
            variant={
              assignment.difficulty === 'EASY'
                ? 'success'
                : assignment.difficulty === 'MEDIUM'
                  ? 'warning'
                  : 'error'
            }
          />
        </div>

        <div className="flex items-center gap-3 text-xs text-on-surface-variant font-mono">
          <span>CPU: {assignment.timeLimitMs}ms</span>
          <span>RAM: {Math.round(assignment.memoryLimitKb / 1024)}MB</span>
          <span>Max: {assignment.maxScore} pts</span>
        </div>
      </div>

      {/* Split Pane IDE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Pane: Problem / Submissions / AI Coach */}
        <div className="xl:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden flex flex-col max-h-[calc(100vh-170px)]">
          <div className="flex border-b border-outline-variant bg-surface-container-low">
            {(
              [
                { id: 'problem', label: 'Problem', icon: 'description' },
                { id: 'submissions', label: 'Submissions', icon: 'history' },
                { id: 'coach', label: 'AI Coach', icon: 'psychology' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLeftTab(tab.id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  leftTab === tab.id
                    ? 'border-primary text-primary bg-surface-container-lowest'
                    : 'border-transparent text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="p-4 overflow-y-auto flex-1">
            {leftTab === 'problem' && (
              <div className="space-y-4">
                <MarkdownViewer content={assignment.problemMarkdown} />

                <div className="pt-3 border-t border-outline-variant space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                    Test Suite Summary
                  </h4>
                  <p className="text-xs text-on-surface-variant">
                    {publicTestCases.length} public sample test(s) • {assignment.hiddenTestCount}{' '}
                    hidden grading test(s)
                  </p>
                </div>
              </div>
            )}

            {leftTab === 'submissions' && (
              <SubmissionHistoryTab
                submissions={state?.submissions ?? []}
                loading={state?.submissionsLoading ?? false}
                onRefresh={() => dispatch(fetchCodingSubmissions(assignment.id))}
              />
            )}

            {leftTab === 'coach' && (
              <AiDebugPanel
                loading={state?.aiDebugLoading ?? false}
                response={state?.aiDebugResponse ?? null}
                error={state?.aiDebugError ?? null}
                onRequestHint={handleAiDebug}
              />
            )}
          </div>
        </div>

        {/* Right Pane: Lazy CodeMirror + Console Test Runner */}
        <div className="xl:col-span-7 flex flex-col gap-4">
          <div className="h-[430px]">
            <Suspense fallback={<EditorFallback />}>
              <CodeMirrorPane
                uid={uid}
                assignmentId={assignment.id}
                allowedLanguages={assignment.allowedLanguages}
                language={language}
                starterCodeMap={assignment.starterCode || {}}
                value={sourceCode}
                onChange={setSourceCode}
                onLanguageChange={handleLanguageChange}
                onRunShortcut={handleRunSamples}
              />
            </Suspense>
          </div>

          <ConsoleTestRunner
            sampleTestCases={publicTestCases}
            hiddenTestCount={assignment.hiddenTestCount}
            customStdin={customStdin}
            onCustomStdinChange={(val) => dispatch(setCustomStdin(val))}
            result={state?.lastResult ?? null}
            executionError={state?.executionError ?? null}
            runLoading={state?.runLoading ?? false}
            submitLoading={state?.submitLoading ?? false}
            onRunCustom={handleRunCustom}
            onRunSamples={handleRunSamples}
            onSubmit={handleSubmit}
          />
        </div>
      </div>
    </div>
  );
};

export default CodingWorkspacePage;
