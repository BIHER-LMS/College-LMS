import { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../../../store';
import { copilotApi } from '../services/copilotApi';
import {
  appendStreamDelta,
  completeStreamingTurn,
  createConversation,
  failStreamingTurn,
  startStreamingTurn,
  type CopilotState,
} from '../store/copilotSlice';
import type { CopilotLanguage, CopilotMessage } from '../types/copilot.types';

export function useCopilotState(): CopilotState {
  return useSelector((state: RootState & { copilot?: CopilotState }) => {
    if (state.copilot) return state.copilot;
    return {
      conversations: [],
      activeConversationId: null,
      messagesByConversation: {},
      language: 'en',
      selectedSubjectId: null,
      weakTopics: null,
      subjectPriorities: null,
      deadlines: null,
      completionStats: null,
      reminders: [],
      weeklySummary: null,
      studyPlans: [],
      studyPreferences: {
        weekdayHours: 2,
        weekendHours: 3,
        preferredWindows: ['MORNING', 'EVENING'],
        maxSessionMinutes: 45,
        autoRescheduleMissed: true,
        subjectPriorities: {},
      },
      lastRescheduleNotice: null,
      activeQuiz: null,
      drawerOpen: false,
      quizModalOpen: false,
      loadingConversations: false,
      loadingMessages: false,
      loadingWeakTopics: false,
      loadingSubjectPriorities: false,
      loadingStudyPlans: false,
      savingPreferences: false,
      reschedulingPlanId: null,
      generatingPlan: false,
      generatingQuiz: false,
      isStreaming: false,
      error: null,
    };
  });
}

export function useCopilotStream() {
  const dispatch = useDispatch<AppDispatch>();
  const { activeConversationId, language, selectedSubjectId, isStreaming } = useCopilotState();
  const abortRef = useRef<AbortController | null>(null);

  const stopStream = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const sendMessage = useCallback(
    async (
      rawText: string,
      options?: {
        conversationId?: string;
        language?: CopilotLanguage;
        classSubjectId?: string;
        contentId?: string;
      },
    ) => {
      const text = rawText.trim();
      if (!text || isStreaming) return;

      const lang = options?.language ?? language;
      const subjectId = options?.classSubjectId ?? selectedSubjectId ?? undefined;
      let convId = options?.conversationId ?? activeConversationId;

      if (!convId) {
        const created = await dispatch(
          createConversation({
            title: text.slice(0, 60),
            languagePref: lang,
            classSubjectId: subjectId,
          }),
        );
        if (!createConversation.fulfilled.match(created)) {
          return;
        }
        convId = created.payload.id;
      }

      const userMessage: CopilotMessage = {
        id: `user-${Date.now()}`,
        conversationId: convId,
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
      };
      const assistantMessageId = `assistant-${Date.now()}`;

      dispatch(
        startStreamingTurn({
          conversationId: convId,
          userMessage,
          assistantMessageId,
        }),
      );

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await copilotApi.streamMessage(
          {
            conversationId: convId,
            message: text,
            language: lang,
            classSubjectId: subjectId,
            contentId: options?.contentId,
          },
          {
            signal: controller.signal,
            onDelta: (delta) => {
              dispatch(
                appendStreamDelta({
                  conversationId: convId!,
                  assistantMessageId,
                  delta,
                }),
              );
            },
            onDone: (meta) => {
              dispatch(
                completeStreamingTurn({
                  conversationId: convId!,
                  assistantMessageId,
                  meta,
                }),
              );
            },
          },
        );
        // Ensure completion if stream closes cleanly without an explicit done frame
        dispatch(
          completeStreamingTurn({
            conversationId: convId,
            assistantMessageId,
          }),
        );
      } catch (err) {
        const isAborted =
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError');
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to reach AI Copilot right now.';

        dispatch(
          failStreamingTurn({
            conversationId: convId,
            assistantMessageId,
            error: message,
            aborted: isAborted,
            retryPayload: {
              message: text,
              language: lang,
              classSubjectId: subjectId,
              contentId: options?.contentId,
            },
          }),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [activeConversationId, dispatch, isStreaming, language, selectedSubjectId],
  );

  return { sendMessage, stopStream, isStreaming };
}
