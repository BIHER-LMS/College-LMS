import React, { useState } from 'react';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import type { CodingSubmissionResultDTO, CodingTestCaseDTO, CodingVerdict } from '../types';

interface ConsoleTestRunnerProps {
  sampleTestCases: CodingTestCaseDTO[];
  hiddenTestCount: number;
  customStdin: string;
  onCustomStdinChange: (value: string) => void;
  result: CodingSubmissionResultDTO | null;
  executionError: string | null;
  runLoading: boolean;
  submitLoading: boolean;
  onRunCustom: () => void;
  onRunSamples: () => void;
  onSubmit: () => void;
}

function verdictBadgeVariant(status: CodingVerdict): SharedStatusVariant {
  switch (status) {
    case 'ACCEPTED':
      return 'success';
    case 'WRONG_ANSWER':
    case 'TIME_LIMIT_EXCEEDED':
    case 'MEMORY_LIMIT_EXCEEDED':
      return 'warning';
    case 'COMPILATION_ERROR':
    case 'RUNTIME_ERROR':
      return 'error';
    case 'SANDBOX_BUSY':
      return 'info';
    default:
      return 'neutral';
  }
}

export const ConsoleTestRunner: React.FC<ConsoleTestRunnerProps> = ({
  sampleTestCases,
  hiddenTestCount,
  customStdin,
  onCustomStdinChange,
  result,
  executionError,
  runLoading,
  submitLoading,
  onRunCustom,
  onRunSamples,
  onSubmit,
}) => {
  const [activeTab, setActiveTab] = useState<'tests' | 'stdin'>('tests');
  const [selectedOrdinal, setSelectedOrdinal] = useState<number | null>(null);

  const isBusy = runLoading || submitLoading;
  const resultList = result?.results ?? [];
  const activeResult =
    resultList.find((r) => r.ordinal === selectedOrdinal) ?? resultList[0] ?? null;

  return (
    <div className="flex flex-col bg-surface-container-lowest border border-outline-variant rounded-lg overflow-hidden">
      {/* Header & Execution Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface-container-low border-b border-outline-variant">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('tests')}
            className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
              activeTab === 'tests'
                ? 'bg-surface-container-lowest text-primary border border-outline-variant shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Test Results
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stdin')}
            className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
              activeTab === 'stdin'
                ? 'bg-surface-container-lowest text-primary border border-outline-variant shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Custom Input (stdin)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setActiveTab('stdin');
              onRunCustom();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container disabled:opacity-50 transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">terminal</span>
            <span>Run Custom</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setActiveTab('tests');
              onRunSamples();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded border border-primary/30 bg-primary-fixed text-on-primary-fixed-variant hover:bg-primary-fixed-dim disabled:opacity-50 transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">play_arrow</span>
            <span>{runLoading ? 'Running...' : 'Run Samples'}</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setActiveTab('tests');
              onSubmit();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]">cloud_upload</span>
            <span>{submitLoading ? 'Grading...' : 'Submit'}</span>
          </button>
        </div>
      </div>

      {/* Execution Error Alert */}
      {executionError && (
        <div className="px-3 py-2 bg-error-container/50 border-b border-error/30 text-xs text-on-error-container flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px]">warning</span>
          <span>{executionError}</span>
        </div>
      )}

      {/* Telemetry Summary Banner */}
      {result && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-surface border-b border-outline-variant">
          <div className="flex items-center gap-2.5">
            <StatusBadge
              label={result.status.replace(/_/g, ' ')}
              variant={verdictBadgeVariant(result.status)}
            />
            <span className="text-xs font-semibold text-on-surface">
              {result.passedTests} / {result.totalTests} passed
            </span>
            {!result.isPractice && (
              <span className="text-xs text-on-surface-variant">
                Score: <strong className="text-on-surface">{result.score}</strong>
                {result.maxScore ? ` / ${result.maxScore}` : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-on-surface-variant">
            <span>Time: {result.execTimeMs !== null ? `${result.execTimeMs} ms` : '—'}</span>
            <span>Memory: {result.memoryKb !== null ? `${result.memoryKb} KB` : '—'}</span>
          </div>
        </div>
      )}

      {/* Tab Content */}
      <div className="p-3 min-h-[160px] max-h-[280px] overflow-y-auto">
        {activeTab === 'stdin' ? (
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="custom-stdin-input"
                className="block text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant mb-1"
              >
                Custom stdin (max 32 KB)
              </label>
              <textarea
                id="custom-stdin-input"
                rows={4}
                value={customStdin}
                onChange={(e) => onCustomStdinChange(e.target.value)}
                placeholder={'5\n1 2 3 4 5'}
                className="w-full font-mono text-xs p-2.5 rounded border border-outline-variant bg-surface text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            {result?.isPractice && (result.stdout || result.stderr) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant mb-1">
                    stdout
                  </div>
                  <pre className="p-2.5 rounded bg-slate-900 text-slate-100 text-xs font-mono whitespace-pre-wrap break-words max-h-36 overflow-auto">
                    {result.stdout || '(empty)'}
                  </pre>
                </div>
                {result.stderr && (
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-error mb-1">
                      stderr
                    </div>
                    <pre className="p-2.5 rounded bg-error-container/40 border border-error/30 text-on-error-container text-xs font-mono whitespace-pre-wrap break-words max-h-36 overflow-auto">
                      {result.stderr}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Compiler / Runtime Error Output */}
            {result?.stderr && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-error mb-1">
                  Compiler / Runtime stderr
                </div>
                <pre className="p-2.5 rounded bg-error-container/40 border border-error/30 text-on-error-container text-xs font-mono whitespace-pre-wrap break-words max-h-36 overflow-auto">
                  {result.stderr}
                </pre>
              </div>
            )}

            {/* Case Pills (Public + Redacted Hidden Badges) */}
            {resultList.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {resultList.map((tc) => {
                    const isSelected = activeResult?.ordinal === tc.ordinal;
                    const pillTone = tc.passed
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-error-container/60 text-on-error-container border-error/30';
                    return (
                      <button
                        key={tc.ordinal}
                        type="button"
                        onClick={() => setSelectedOrdinal(tc.ordinal)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-all ${pillTone} ${
                          isSelected ? 'ring-2 ring-primary/40' : ''
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {tc.isHidden ? 'lock' : tc.passed ? 'check_circle' : 'cancel'}
                        </span>
                        <span>
                          Test #{tc.ordinal}
                          {tc.isHidden ? ' (Hidden)' : ''}
                        </span>
                        <span className="text-[10px] opacity-80">{tc.runtimeMs}ms</span>
                      </button>
                    );
                  })}
                </div>

                {activeResult && !activeResult.isHidden && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 mt-1">
                    <div>
                      <div className="text-[11px] font-semibold text-on-surface-variant mb-1">
                        Input (stdin)
                      </div>
                      <pre className="p-2 rounded bg-surface border border-outline-variant text-xs font-mono whitespace-pre-wrap break-words">
                        {activeResult.stdin ?? '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-on-surface-variant mb-1">
                        Expected
                      </div>
                      <pre className="p-2 rounded bg-surface border border-outline-variant text-xs font-mono whitespace-pre-wrap break-words">
                        {activeResult.expected ?? '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-on-surface-variant mb-1">
                        Actual Output
                      </div>
                      <pre className="p-2 rounded bg-slate-900 text-slate-100 text-xs font-mono whitespace-pre-wrap break-words">
                        {activeResult.actual ?? '(empty)'}
                      </pre>
                    </div>
                  </div>
                )}

                {activeResult?.isHidden && (
                  <div className="flex items-center gap-2 p-3 rounded bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant">
                    <span className="material-symbols-outlined text-[18px] text-primary">lock</span>
                    <span>
                      Hidden test case #{activeResult.ordinal}:{' '}
                      <strong className={activeResult.passed ? 'text-emerald-700' : 'text-error'}>
                        {activeResult.passed ? 'Passed' : 'Failed'}
                      </strong>{' '}
                      ({activeResult.runtimeMs} ms). Inputs and expected outputs are confidential.
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-on-surface-variant flex flex-col gap-2">
                <p>
                  {sampleTestCases.length} public sample test(s) and {hiddenTestCount} confidential
                  hidden test(s) configured.
                </p>
                {sampleTestCases.slice(0, 2).map((tc) => (
                  <div
                    key={tc.ordinal}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded bg-surface border border-outline-variant"
                  >
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
                        Sample #{tc.ordinal} Input
                      </span>
                      <pre className="mt-1 font-mono text-xs whitespace-pre-wrap break-words">
                        {tc.stdin || '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold uppercase text-on-surface-variant">
                        Sample #{tc.ordinal} Expected
                      </span>
                      <pre className="mt-1 font-mono text-xs whitespace-pre-wrap break-words">
                        {tc.expectedStdout || '(empty)'}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ConsoleTestRunner;
