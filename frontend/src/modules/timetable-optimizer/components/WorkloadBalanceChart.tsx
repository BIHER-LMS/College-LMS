import React, { useMemo, useState } from 'react';
import type {
  AcademicRoom,
  FacultyAvailability,
  TimetableVersionSlot,
} from '../types/timetableOptimizer.types';

interface WorkloadBalanceChartProps {
  slots: TimetableVersionSlot[];
  availability: FacultyAvailability[];
  rooms: AcademicRoom[];
  workingDays: number;
  periodsPerDay: number;
}

export const WorkloadBalanceChart: React.FC<WorkloadBalanceChartProps> = ({
  slots,
  availability,
  rooms,
  workingDays,
  periodsPerDay,
}) => {
  const [activeTab, setActiveTab] = useState<'faculty' | 'rooms'>('faculty');

  const facultyMetrics = useMemo(() => {
    const capMap = new Map<string, FacultyAvailability>();
    for (const item of availability) {
      capMap.set(item.facultyUid, item);
    }

    const grouped = new Map<
      string,
      {
        facultyUid: string;
        facultyName: string;
        totalPeriods: number;
        dayCounts: Map<number, number>;
        labPeriods: number;
      }
    >();

    for (const slot of slots) {
      const existing = grouped.get(slot.facultyUid) || {
        facultyUid: slot.facultyUid,
        facultyName: slot.facultyName || capMap.get(slot.facultyUid)?.facultyName || slot.facultyUid,
        totalPeriods: 0,
        dayCounts: new Map<number, number>(),
        labPeriods: 0,
      };
      existing.totalPeriods += 1;
      if (slot.isLabBlock) existing.labPeriods += 1;
      existing.dayCounts.set(slot.dayOfWeek, (existing.dayCounts.get(slot.dayOfWeek) || 0) + 1);
      grouped.set(slot.facultyUid, existing);
    }

    return Array.from(grouped.values())
      .map((item) => {
        const cap = capMap.get(item.facultyUid);
        const maxWeek = cap?.maxPeriodsPerWeek ?? 18;
        const maxDayCap = cap?.maxPeriodsPerDay ?? 4;
        const peakDaily = Math.max(0, ...Array.from(item.dayCounts.values()));
        const pct = maxWeek > 0 ? Math.min(100, Math.round((item.totalPeriods / maxWeek) * 100)) : 0;
        const overloaded = item.totalPeriods > maxWeek || peakDaily > maxDayCap;
        return {
          ...item,
          maxWeek,
          maxDayCap,
          peakDaily,
          pct,
          overloaded,
        };
      })
      .sort((a, b) => b.totalPeriods - a.totalPeriods);
  }, [slots, availability]);

  const roomMetrics = useMemo(() => {
    const totalWeeklyCapacity = Math.max(1, workingDays * periodsPerDay);
    const roomInfo = new Map<string, AcademicRoom>();
    for (const r of rooms) {
      roomInfo.set(r.id, r);
    }

    const usage = new Map<
      string,
      { roomId: string; roomCode: string; roomType: string; usedPeriods: number }
    >();

    for (const r of rooms.filter((rm) => rm.isActive)) {
      usage.set(r.id, {
        roomId: r.id,
        roomCode: r.roomCode,
        roomType: r.roomType,
        usedPeriods: 0,
      });
    }

    for (const slot of slots) {
      const meta = roomInfo.get(slot.roomId);
      const existing = usage.get(slot.roomId) || {
        roomId: slot.roomId,
        roomCode: slot.roomCode || meta?.roomCode || slot.roomId,
        roomType: slot.roomType || meta?.roomType || 'LECTURE',
        usedPeriods: 0,
      };
      existing.usedPeriods += 1;
      usage.set(slot.roomId, existing);
    }

    return Array.from(usage.values())
      .map((item) => ({
        ...item,
        totalWeeklyCapacity,
        pct: Math.min(100, Math.round((item.usedPeriods / totalWeeklyCapacity) * 100)),
      }))
      .sort((a, b) => b.usedPeriods - a.usedPeriods);
  }, [slots, rooms, workingDays, periodsPerDay]);

  return (
    <section className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 pb-3">
        <div>
          <h3 className="font-headline-sm text-base text-on-surface">
            Workload &amp; Room Utilization Analytics
          </h3>
          <p className="text-xs text-on-surface-variant">
            Real-time distribution across faculty weekly caps and room slot capacity
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-outline-variant/50 bg-surface-container-low p-1">
          <button
            type="button"
            onClick={() => setActiveTab('faculty')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              activeTab === 'faculty'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Faculty Load ({facultyMetrics.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rooms')}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              activeTab === 'rooms'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Room Utilization ({roomMetrics.length})
          </button>
        </div>
      </div>

      {activeTab === 'faculty' ? (
        facultyMetrics.length === 0 ? (
          <p className="py-8 text-center text-xs text-on-surface-variant">
            No scheduled faculty periods in this run yet.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {facultyMetrics.map((item) => (
              <div
                key={item.facultyUid}
                className={`rounded-xl border p-3.5 ${
                  item.overloaded
                    ? 'border-error/40 bg-error-container/20'
                    : 'border-outline-variant/40 bg-surface-container-low/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-on-surface">
                    {item.facultyName}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.overloaded
                        ? 'bg-error-container text-on-error-container'
                        : 'bg-primary-fixed text-on-primary-fixed-variant'
                    }`}
                  >
                    {item.totalPeriods} / {item.maxWeek} hrs
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-container">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.overloaded
                        ? 'bg-error'
                        : item.pct >= 85
                          ? 'bg-amber-500'
                          : 'bg-primary'
                    }`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-on-surface-variant">
                  <span>
                    Peak daily: <strong>{item.peakDaily}</strong> / {item.maxDayCap}
                  </span>
                  <span>Lab hrs: {item.labPeriods}</span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : roomMetrics.length === 0 ? (
        <p className="py-8 text-center text-xs text-on-surface-variant">
          No active rooms available to measure utilization.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roomMetrics.map((item) => (
            <div
              key={item.roomId}
              className="rounded-xl border border-outline-variant/40 bg-surface-container-low/40 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-bold text-on-surface">
                    {item.roomCode}
                  </span>
                  <span className="rounded bg-surface-container px-1.5 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                    {item.roomType}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-primary">{item.pct}%</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-container">
                <div
                  className="h-full rounded-full bg-tertiary transition-all"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-on-surface-variant">
                {item.usedPeriods} of {item.totalWeeklyCapacity} weekly periods occupied
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
