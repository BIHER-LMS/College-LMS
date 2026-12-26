import React, { useState } from 'react';
import { Award, CheckCircle2, ChevronLeft, ChevronRight, X, XCircle } from 'lucide-react';
import { StatusBadge } from '../../../shared/components/StatusBadge';
import type { PracticeQuizResponse } from '../types/copilot.types';

interface PracticeQuizModalProps {
  open: boolean;
  quiz: PracticeQuizResponse | null;
  loading: boolean;
  onClose: () => void;
}

export const PracticeQuizModal: React.FC<PracticeQuizModalProps> = ({
  open,
  quiz,
  loading,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<number, boolean>>({});

  if (!open) return null;

  const questions = quiz?.questions || [];
  const current = questions[currentIndex];
  const selectedOption = selectedAnswers[currentIndex];
  const isChecked = Boolean(checkedQuestions[currentIndex]);

  const totalAnswered = Object.keys(checkedQuestions).length;
  const totalCorrect = questions.reduce((acc, q, idx) => {
    if (checkedQuestions[idx] && selectedAnswers[idx] === q.correctIndex) {
      return acc + 1;
    }
    return acc;
  }, 0);

  const handleSelectOption = (optionIdx: number) => {
    if (isChecked) return;
    setSelectedAnswers((prev) => ({ ...prev, [currentIndex]: optionIdx }));
  };

  const handleCheckAnswer = () => {
    if (selectedOption === undefined) return;
    setCheckedQuestions((prev) => ({ ...prev, [currentIndex]: true }));
  };

  const handleClose = () => {
    setCurrentIndex(0);
    setSelectedAnswers({});
    setCheckedQuestions({});
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-background/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Practice Quiz"
    >
      <div className="w-full max-w-2xl bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-outline-variant/60 bg-surface-container-low flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-headline-sm text-base font-semibold text-on-surface">
                Self-Practice Quiz
              </h2>
              <StatusBadge label="Practice Only" variant="info" />
            </div>
            {quiz && (
              <p className="text-xs text-on-surface-variant mt-0.5">
                {quiz.subjectName ? `${quiz.subjectName} · ` : ''}
                {quiz.topicTitle || 'Selected Topic'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            aria-label="Close practice quiz"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {loading ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-on-surface-variant">
                Generating syllabus-aligned practice questions...
              </p>
            </div>
          ) : !current ? (
            <p className="text-sm text-on-surface-variant text-center py-8">
              No practice questions available for this topic yet.
            </p>
          ) : (
            <>
              {/* Progress Bar */}
              <div className="flex items-center justify-between text-xs text-on-surface-variant">
                <span>
                  Question <strong className="text-on-surface">{currentIndex + 1}</strong> of{' '}
                  {questions.length}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-on-surface">
                  <Award className="w-3.5 h-3.5 text-primary" />
                  Score: {totalCorrect}/{totalAnswered}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50">
                <p className="text-body-md font-semibold text-on-surface leading-relaxed">
                  {current.question}
                </p>
              </div>

              {/* Options */}
              <div className="space-y-2.5">
                {current.options.map((opt, idx) => {
                  const isSelected = selectedOption === idx;
                  const isCorrectOption = idx === current.correctIndex;

                  let styleClass =
                    'bg-surface-container-lowest border-outline-variant/70 hover:bg-surface-container-low text-on-surface';
                  if (isChecked) {
                    if (isCorrectOption) {
                      styleClass =
                        'bg-emerald-50 border-emerald-400 text-emerald-900 font-medium';
                    } else if (isSelected && !isCorrectOption) {
                      styleClass =
                        'bg-error-container/60 border-error text-on-error-container';
                    }
                  } else if (isSelected) {
                    styleClass =
                      'bg-primary-fixed border-primary text-on-primary-fixed font-medium';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isChecked}
                      onClick={() => handleSelectOption(idx)}
                      className={`w-full text-left px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-3 transition-colors ${styleClass}`}
                    >
                      <span>
                        <strong className="mr-2">{String.fromCharCode(65 + idx)}.</strong>
                        {opt}
                      </span>
                      {isChecked && isCorrectOption && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      {isChecked && isSelected && !isCorrectOption && (
                        <XCircle className="w-4 h-4 text-error shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explanation */}
              {isChecked && (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface leading-relaxed">
                  <p className="font-semibold text-primary mb-1">Explanation</p>
                  <p>{current.explanation}</p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!loading && current && (
          <div className="px-5 py-3.5 border-t border-outline-variant/60 bg-surface flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-on-surface hover:bg-surface-container-low disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>

            <div className="flex items-center gap-2">
              {!isChecked ? (
                <button
                  type="button"
                  disabled={selectedOption === undefined}
                  onClick={handleCheckAnswer}
                  className="px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant disabled:opacity-50"
                >
                  Check Answer
                </button>
              ) : currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => i + 1)}
                  className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-on-primary-fixed-variant"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  Finish Practice
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
