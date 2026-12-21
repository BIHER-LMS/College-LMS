import { createElement, lazy } from 'react';
import { registerPortalNavItems, type PortalRole } from '../../shared/config/navigationRegistry';
import { registerPortalRoutes } from '../../shared/config/routeManifest';
import { registerFeatureReducers } from '../../shared/store/reducerRegistry';
import researchReducer from './store/researchSlice';

const ResearchProjectsPage = lazy(() =>
  import('./pages/ResearchProjectsPage').then((m) => ({ default: m.ResearchProjectsPage })),
);
const ProjectWorkspacePage = lazy(() =>
  import('./pages/ProjectWorkspacePage').then((m) => ({ default: m.ProjectWorkspacePage })),
);
const CitationExplorerPage = lazy(() =>
  import('./pages/CitationExplorerPage').then((m) => ({ default: m.CitationExplorerPage })),
);

const PORTALS: Array<{ role: PortalRole; prefix: string }> = [
  { role: 'STUDENT', prefix: '/student' },
  { role: 'FACULTY', prefix: '/faculty' },
  { role: 'HOD', prefix: '/hod' },
];

export function registerResearchModule(): void {
  registerFeatureReducers({ research: researchReducer });

  registerPortalNavItems(
    PORTALS.map((p) => ({
      id: 'research-workspace',
      role: p.role,
      label: 'Research Workspace',
      path: `${p.prefix}/research`,
      materialIcon: 'science',
      order: 60,
      featureFlag: 'FEATURE_RESEARCH_ENABLED',
    })),
  );

  registerPortalRoutes(
    PORTALS.flatMap((p) => [
      {
        role: p.role,
        path: 'research',
        element: createElement(ResearchProjectsPage),
        featureFlag: 'FEATURE_RESEARCH_ENABLED',
      },
      {
        role: p.role,
        path: 'research/citations',
        element: createElement(CitationExplorerPage),
        featureFlag: 'FEATURE_RESEARCH_ENABLED',
      },
      {
        role: p.role,
        path: 'research/:projectId',
        element: createElement(ProjectWorkspacePage),
        featureFlag: 'FEATURE_RESEARCH_ENABLED',
      },
    ]),
  );
}

registerResearchModule();
