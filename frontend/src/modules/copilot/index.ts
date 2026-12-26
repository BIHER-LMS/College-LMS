import React from 'react';
import { registerPortalNavItems } from '../../shared/config/navigationRegistry';
import { registerPortalRoutes } from '../../shared/config/routeManifest';
import { registerFeatureReducers } from '../../shared/store/reducerRegistry';
import { CopilotWorkspacePage } from './pages/CopilotWorkspacePage';
import { StudyPlansPage } from './pages/StudyPlansPage';
import copilotReducer from './store/copilotSlice';

let registered = false;

export function registerCopilotModule(): void {
  if (registered) return;
  registered = true;

  registerFeatureReducers({ copilot: copilotReducer });

  registerPortalRoutes([
    {
      role: 'STUDENT',
      path: 'copilot',
      element: React.createElement(CopilotWorkspacePage),
      featureFlag: 'FEATURE_COPILOT_ENABLED',
    },
    {
      role: 'STUDENT',
      path: 'copilot/study-plans',
      element: React.createElement(StudyPlansPage),
      featureFlag: 'FEATURE_COPILOT_ENABLED',
    },
  ]);

  registerPortalNavItems([
    {
      id: 'student-ai-copilot',
      role: 'STUDENT',
      label: 'AI Copilot',
      path: '/student/copilot',
      materialIcon: 'auto_awesome',
      order: 15,
      featureFlag: 'FEATURE_COPILOT_ENABLED',
    },
    {
      id: 'student-study-plans',
      role: 'STUDENT',
      label: 'Study Plans',
      path: '/student/copilot/study-plans',
      materialIcon: 'event_note',
      order: 16,
      featureFlag: 'FEATURE_COPILOT_ENABLED',
    },
  ]);
}

registerCopilotModule();

export { CopilotDrawer } from './components/CopilotDrawer';
export { CopilotMessageItem } from './components/CopilotMessageItem';
export { LanguageToggle } from './components/LanguageToggle';
export { PracticeQuizModal } from './components/PracticeQuizModal';
export { RemindersAndSummaryPanel } from './components/RemindersAndSummaryPanel';
export { SubjectPriorityPanel } from './components/SubjectPriorityPanel';
export { WeakTopicPanel } from './components/WeakTopicPanel';
export { CopilotWorkspacePage } from './pages/CopilotWorkspacePage';
export { StudyPlansPage } from './pages/StudyPlansPage';
export { copilotApi } from './services/copilotApi';
export { useCopilotState, useCopilotStream } from './hooks/useCopilotStream';
export * from './store/copilotSlice';
export * from './types/copilot.types';
