import { createElement, lazy, Suspense } from 'react';
import { registerPortalNavItems } from '../../shared/config/navigationRegistry';
import { registerPortalRoutes } from '../../shared/config/routeManifest';
import { registerFeatureReducers } from '../../shared/store/reducerRegistry';
import codingLabReducer from './store/codingLabSlice';

const CodingLabListPage = lazy(() => import('./pages/CodingLabListPage'));
const CodingWorkspacePage = lazy(() => import('./pages/CodingWorkspacePage'));
const FacultyCodingManagerPage = lazy(() => import('./pages/FacultyCodingManagerPage'));

function withLazyFallback(Component: React.LazyExoticComponent<React.ComponentType>) {
  return createElement(
    Suspense,
    {
      fallback: createElement(
        'div',
        {
          className:
            'p-8 text-center flex items-center justify-center min-h-[240px] text-sm text-on-surface-variant',
        },
        'Loading Coding Lab...',
      ),
    },
    createElement(Component),
  );
}

let registered = false;

/**
 * Registers AI Coding Lab Redux slice, portal routes, and navigation entries.
 * All workspace and CodeMirror 6 bundles are strictly lazy-loaded.
 */
export function registerCodingLabModule(): void {
  if (registered) return;
  registered = true;

  registerFeatureReducers({
    codingLab: codingLabReducer,
  });

  registerPortalNavItems([
    {
      id: 'coding-lab',
      role: 'STUDENT',
      label: 'Coding Lab',
      path: '/student/coding-lab',
      materialIcon: 'terminal',
      order: 50,
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
    },
    {
      id: 'coding-lab',
      role: 'FACULTY',
      label: 'Coding Lab',
      path: '/faculty/coding-lab',
      materialIcon: 'terminal',
      order: 50,
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
    },
    {
      id: 'coding-lab',
      role: 'HOD',
      label: 'Coding Lab',
      path: '/hod/coding-lab',
      materialIcon: 'terminal',
      order: 55,
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
    },
  ]);

  registerPortalRoutes([
    {
      role: 'STUDENT',
      path: 'coding-lab',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingLabListPage),
    },
    {
      role: 'STUDENT',
      path: 'coding-lab/:assignmentId',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingWorkspacePage),
    },
    {
      role: 'FACULTY',
      path: 'coding-lab',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingLabListPage),
    },
    {
      role: 'FACULTY',
      path: 'coding-lab/manage',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(FacultyCodingManagerPage),
    },
    {
      role: 'FACULTY',
      path: 'coding-lab/:assignmentId',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingWorkspacePage),
    },
    {
      role: 'HOD',
      path: 'coding-lab',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingLabListPage),
    },
    {
      role: 'HOD',
      path: 'coding-lab/manage',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(FacultyCodingManagerPage),
    },
    {
      role: 'HOD',
      path: 'coding-lab/:assignmentId',
      featureFlag: 'FEATURE_CODING_LAB_ENABLED',
      element: withLazyFallback(CodingWorkspacePage),
    },
  ]);
}

export { codingLabReducer };
export { codingLabApi } from './services/codingLabApi';
export * from './types';
