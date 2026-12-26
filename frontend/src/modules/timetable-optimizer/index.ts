import { createElement, lazy } from 'react';
import { registerPortalNavItems } from '../../shared/config/navigationRegistry';
import { registerPortalRoutes } from '../../shared/config/routeManifest';
import './store/timetableOptimizerSlice';

const OptimizerDashboardPage = lazy(() =>
  import('./pages/OptimizerDashboardPage').then((m) => ({
    default: m.OptimizerDashboardPage,
  })),
);

const ScheduleWorkbenchPage = lazy(() =>
  import('./pages/ScheduleWorkbenchPage').then((m) => ({
    default: m.ScheduleWorkbenchPage,
  })),
);

const RoomsAndAvailabilityPage = lazy(() =>
  import('./pages/RoomsAndAvailabilityPage').then((m) => ({
    default: m.RoomsAndAvailabilityPage,
  })),
);

const SubstitutionsPage = lazy(() =>
  import('./pages/SubstitutionsPage').then((m) => ({
    default: m.SubstitutionsPage,
  })),
);

registerPortalNavItems([
  {
    id: 'timetable-optimizer-dashboard',
    role: 'HOD',
    label: 'Timetable Optimizer',
    path: '/hod/timetable-optimizer',
    materialIcon: 'auto_awesome',
    order: 100,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    id: 'timetable-optimizer-workbench',
    role: 'HOD',
    label: 'Schedule Workbench',
    path: '/hod/timetable-optimizer/workbench',
    materialIcon: 'edit_calendar',
    order: 101,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    id: 'timetable-optimizer-rooms',
    role: 'HOD',
    label: 'Rooms & Availability',
    path: '/hod/timetable-optimizer/rooms',
    materialIcon: 'meeting_room',
    order: 102,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    id: 'timetable-optimizer-substitutions',
    role: 'HOD',
    label: 'Substitutions',
    path: '/hod/timetable-optimizer/substitutions',
    materialIcon: 'swap_horiz',
    order: 103,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    id: 'faculty-timetable-preferences',
    role: 'FACULTY',
    label: 'Availability Matrix',
    path: '/faculty/timetable-preferences',
    materialIcon: 'event_available',
    order: 100,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    id: 'faculty-substitutions',
    role: 'FACULTY',
    label: 'Substitutions',
    path: '/faculty/substitutions',
    materialIcon: 'swap_horiz',
    order: 101,
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
]);

registerPortalRoutes([
  {
    role: 'HOD',
    path: 'timetable-optimizer',
    element: createElement(OptimizerDashboardPage),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'HOD',
    path: 'timetable-optimizer/workbench',
    element: createElement(ScheduleWorkbenchPage),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'HOD',
    path: 'timetable-optimizer/workbench/:runId',
    element: createElement(ScheduleWorkbenchPage),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'HOD',
    path: 'timetable-optimizer/rooms',
    element: createElement(RoomsAndAvailabilityPage, { mode: 'hod' }),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'HOD',
    path: 'timetable-optimizer/substitutions',
    element: createElement(SubstitutionsPage, { mode: 'hod' }),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'FACULTY',
    path: 'timetable-preferences',
    element: createElement(RoomsAndAvailabilityPage, { mode: 'faculty' }),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
  {
    role: 'FACULTY',
    path: 'substitutions',
    element: createElement(SubstitutionsPage, { mode: 'faculty' }),
    featureFlag: 'FEATURE_TIMETABLE_OPT_ENABLED',
  },
]);
