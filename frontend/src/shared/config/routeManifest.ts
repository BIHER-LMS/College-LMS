import type { ReactNode } from 'react';
import { isFeatureEnabled, type FeatureFlagKey } from './featureFlags';
import type { PortalRole } from './navigationRegistry';

export interface RegisteredRoute {
  role: PortalRole;
  path: string;
  element: ReactNode;
  featureFlag?: FeatureFlagKey;
}

const routeRegistry: RegisteredRoute[] = [];

export function registerPortalRoutes(routes: RegisteredRoute[]): void {
  for (const r of routes) {
    if (!routeRegistry.some((e) => e.role === r.role && e.path === r.path)) {
      routeRegistry.push(r);
    }
  }
}

export function getPortalRoutes(role: PortalRole): RegisteredRoute[] {
  return routeRegistry.filter(
    (r) => r.role === role && (!r.featureFlag || isFeatureEnabled(r.featureFlag)),
  );
}
