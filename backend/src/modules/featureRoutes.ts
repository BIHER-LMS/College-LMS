import { Router } from 'express';
import timetableOptimizerRoutes from './timetable-optimizer/timetableOptimizer.routes';

export interface FeatureMountEntry {
  prefix: string;
  envFlag: string;
  router: Router;
}

/**
 * Central feature mount manifest.
 * Team Lead registers feature routers here during integration PRs so parallel
 * feature branches never collide in `backend/src/app.ts`.
 */
export const FEATURE_ROUTE_MANIFEST: FeatureMountEntry[] = [
  {
    prefix: '/api/timetable-optimizer',
    envFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
    router: timetableOptimizerRoutes,
  },
];

export function mountFeatureRoutes(app: { use: (path: string, router: Router) => void }): void {
  for (const entry of FEATURE_ROUTE_MANIFEST) {
    if (process.env[entry.envFlag] === 'true') {
      app.use(entry.prefix, entry.router);
    }
  }
}
