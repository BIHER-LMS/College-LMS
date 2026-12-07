import { isFeatureEnabled, type FeatureFlagKey } from './featureFlags';

export type PortalRole = 'STUDENT' | 'FACULTY' | 'HOD';

export interface RegisteredNavItem {
  id: string;
  role: PortalRole;
  label: string;
  path: string;
  materialIcon: string;
  order: number;
  featureFlag?: FeatureFlagKey;
}

const navRegistry: RegisteredNavItem[] = [];

export function registerPortalNavItems(items: RegisteredNavItem[]): void {
  for (const item of items) {
    if (!navRegistry.some((existing) => existing.id === item.id && existing.role === item.role)) {
      navRegistry.push(item);
    }
  }
}

export function getPortalNavItems(role: PortalRole): RegisteredNavItem[] {
  return navRegistry
    .filter((item) => item.role === role && (!item.featureFlag || isFeatureEnabled(item.featureFlag)))
    .sort((a, b) => a.order - b.order);
}
