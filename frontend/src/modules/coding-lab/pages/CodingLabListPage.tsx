import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { EmptyState } from '../../student/components/EmptyState';
import { ErrorState, LoadingSkeleton } from '../../student/components/LoadingSkeleton';
import { StatusBadge, type SharedStatusVariant } from '../../../shared/components/StatusBadge';
import type { AppDispatch } from '../../../store';
import {
  fetchCodingAssignments,
  type CodingLabState,
} from '../store/codingLabSlice';
import { LANGUAGE_LABELS, type CodingDifficulty } from '../types';

function difficultyVariant(diff: CodingDifficulty): SharedStatusVariant {
  if (diff === 'EASY') return 'success';
  if (diff === 'MEDIUM') return 'warning';
  return 'error';
}

export const CodingLabListPage: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const state = useSelector(
    (s: { codingLab?: CodingLabState }) => s.codingLab,
  );

  const [difficulty, setDifficulty] = useState<CodingDifficulty | ''>('');
  const [search, setSearch] = useState('');

  const localUser = JSON.parse(localStorage.getItem('lms_user') || '{}');
  const isStaff = ['FACULTY', 'TRAINER', 'HOD', 'SUPER_ADMIN'].includes(localUser.role || '');
  const basePath =
    localUser.role === 'HOD'
      ? '/hod/coding-lab'
      : localUser.role === 'FACULTY' || localUser.role === 'TRAINER'
        ? '/faculty/coding-lab'
        : '/student/coding-lab';

  const loadList = () => {
    dispatch(
      fetchCodingAssignments({
        difficulty: difficulty || undefined,
        search: search.trim() || undefined,
      }),
    );
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty]);

  const assignments = state?.assignments ?? [];
  const loading = state?.assignmentsLoading ?? false;
  const error = state?.assignmentsError ?? null;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-headline-md text-headline-md text-on-surface font-semibold">
            AI Coding Laboratory
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Practice Python, C, C++, and Java in an isolated sandbox with automated test suites and Socratic AI debugging hints.
          </p>
        </div>

        {isStaff && (
          <button
            type="button"
            onClick={() => navigate(`${basePath}/manage`)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            <span>Manage Lab Assignments</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 bg-surface-container-lowest p-4 rounded-lg border border-outline-variant">
        <div className="flex-1 relative">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-2.5">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadList();
            }}
            placeholder="Search challenges by title or slug..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded border border-outline-variant bg-surface text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value as CodingDifficulty | '')}
          className="px-3 py-2 text-sm rounded border border-outline-variant bg-surface text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="">All Difficulties</option>
          <option value="EASY">Easy</option>
          <option value="MEDIUM">Medium</option>
          <option value="HARD">Hard</option>
        </select>

        <button
          type="button"
          onClick={loadList}
          className="px-4 py-2 text-sm font-semibold rounded border border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container transition-colors"
        >
          Filter
        </button>
      </div>

      {/* Content */}
      {loading && <LoadingSkeleton rows={4} />}
      {!loading && error && <ErrorState message={error} onRetry={loadList} />}
      {!loading && !error && assignments.length === 0 && (
        <EmptyState
          icon="terminal"
          title="No coding challenges found"
          description={
            isStaff
              ? 'Create your first coding lab assignment with starter templates and hidden test cases.'
              : 'No published coding lab assignments match your current filter.'
          }
          actionText={isStaff ? 'Create Assignment' : undefined}
          onAction={isStaff ? () => navigate(`${basePath}/manage`) : undefined}
        />
      )}

      {!loading && !error && assignments.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {assignments.map((item) => (
            <div
              key={item.id}
              onClick={() => navigate(`${basePath}/${item.id}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigate(`${basePath}/${item.id}`);
              }}
              className="group cursor-pointer bg-surface-container-lowest border border-outline-variant rounded-lg p-5 hover:border-primary hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <StatusBadge label={item.difficulty} variant={difficultyVariant(item.difficulty)} />
                  {item.bestStatus === 'ACCEPTED' ? (
                    <StatusBadge label="Solved" variant="success" />
                  ) : !item.isPublished ? (
                    <StatusBadge label="Draft" variant="neutral" />
                  ) : null}
                </div>

                <h3 className="text-base font-semibold text-on-surface group-hover:text-primary transition-colors">
                  {item.title}
                </h3>

                <div className="flex flex-wrap gap-1.5">
                  {item.allowedLanguages.map((lang) => (
                    <span
                      key={lang}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-container-low text-on-surface-variant border border-outline-variant"
                    >
                      {LANGUAGE_LABELS[lang]}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-outline-variant flex items-center justify-between text-xs text-on-surface-variant">
                <span>Max Score: {item.maxScore}</span>
                <span>
                  {item.bestScore !== null && item.bestScore !== undefined
                    ? `Best: ${item.bestScore}`
                    : item.dueDate
                      ? `Due ${new Date(item.dueDate).toLocaleDateString()}`
                      : 'Self-paced'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CodingLabListPage;
