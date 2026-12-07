export type FeatureFlagKey =
  | 'FEATURE_COPILOT_ENABLED'
  | 'FEATURE_CODING_LAB_ENABLED'
  | 'FEATURE_EXAM_STUDIO_ENABLED'
  | 'FEATURE_TIMETABLE_OPT_ENABLED'
  | 'FEATURE_RESEARCH_ENABLED';

export function isFeatureEnabled(flag: FeatureFlagKey): boolean {
  const envVal = (import.meta.env as Record<string, unknown>)[`VITE_${flag}`];
  return envVal === 'true' || envVal === true;
}
