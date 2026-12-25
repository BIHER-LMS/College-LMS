import { z } from 'zod';
import type { DayPeriodCoord } from './timetableOptimizer.types';

export const dayPeriodCoordSchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  periodNumber: z.number().int().min(1).max(12),
});

export const roomTypeSchema = z.enum(['LECTURE', 'LAB', 'SEMINAR']);

function deduplicateCoords(coords: DayPeriodCoord[]): DayPeriodCoord[] {
  const seen = new Set<string>();
  const unique: DayPeriodCoord[] = [];
  for (const c of coords) {
    const key = `${c.dayOfWeek}:${c.periodNumber}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push({ dayOfWeek: c.dayOfWeek, periodNumber: c.periodNumber });
    }
  }
  return unique.sort((a, b) =>
    a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.periodNumber - b.periodNumber,
  );
}

// ── Rooms (FR-TT-01) ────────────────────────────────────────────────────────

export const listRoomsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  roomType: roomTypeSchema.optional(),
  activeOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === true || v === 'true')),
});

export const createRoomSchema = z
  .object({
    departmentId: z.string().uuid().nullable().optional(),
    roomCode: z.string().trim().min(1).max(40),
    building: z.string().trim().min(1).max(100),
    roomType: roomTypeSchema,
    capacity: z.number().int().min(1).max(2000),
    equipmentTags: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .default([])
      .transform((tags) => Array.from(new Set(tags))),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateRoomSchema = z
  .object({
    roomCode: z.string().trim().min(1).max(40).optional(),
    building: z.string().trim().min(1).max(100).optional(),
    roomType: roomTypeSchema.optional(),
    capacity: z.number().int().min(1).max(2000).optional(),
    equipmentTags: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .transform((tags) => Array.from(new Set(tags)))
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one room field must be provided for update',
  });

export const roomIdParamSchema = z.object({
  roomId: z.string().uuid('Invalid roomId parameter'),
});

// ── Faculty Availability (FR-TT-02) ─────────────────────────────────────────

export const upsertAvailabilitySchema = z
  .object({
    departmentId: z.string().uuid().optional(),
    facultyUid: z.string().min(1).optional(),
    maxPeriodsPerDay: z.number().int().min(1).max(10).default(4),
    maxPeriodsPerWeek: z.number().int().min(1).max(42).default(18),
    maxConsecutive: z.number().int().min(1).max(6).default(2),
    unavailableSlots: z.array(dayPeriodCoordSchema).max(84).default([]),
    preferredSlots: z.array(dayPeriodCoordSchema).max(84).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.maxPeriodsPerDay > data.maxPeriodsPerWeek) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxPeriodsPerDay'],
        message: 'maxPeriodsPerDay cannot exceed maxPeriodsPerWeek',
      });
    }

    if (data.maxConsecutive > data.maxPeriodsPerDay) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxConsecutive'],
        message: 'maxConsecutive cannot exceed maxPeriodsPerDay',
      });
    }

    const unavailableKeys = new Set(
      data.unavailableSlots.map((c) => `${c.dayOfWeek}:${c.periodNumber}`),
    );
    const conflict = data.preferredSlots.find((c) =>
      unavailableKeys.has(`${c.dayOfWeek}:${c.periodNumber}`),
    );

    if (conflict) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['preferredSlots'],
        message: `Slot (Day ${conflict.dayOfWeek}, Period ${conflict.periodNumber}) cannot be both preferred and unavailable`,
      });
    }
  })
  .transform((data) => ({
    departmentId: data.departmentId,
    maxPeriodsPerDay: data.maxPeriodsPerDay,
    maxPeriodsPerWeek: data.maxPeriodsPerWeek,
    maxConsecutive: data.maxConsecutive,
    unavailableSlots: deduplicateCoords(data.unavailableSlots),
    preferredSlots: deduplicateCoords(data.preferredSlots),
  }));

export const listAvailabilityQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
});

export const facultyUidParamSchema = z.object({
  facultyUid: z.string().trim().min(1, 'facultyUid is required').max(128),
});

// ── Solver Runs (FR-TT-03..07) ──────────────────────────────────────────────

export const createTimetableRunSchema = z
  .object({
    departmentId: z.string().uuid(),
    semesterNumber: z.number().int().min(1).max(12),
    workingDays: z.number().int().min(5).max(6).default(5),
    periodsPerDay: z.number().int().min(5).max(10).default(7),
    labBlockLength: z.number().int().min(2).max(4).default(3),
    lockedSlots: z
      .array(
        z.object({
          classId: z.string().uuid(),
          subjectId: z.string().uuid(),
          facultyUid: z.string().min(1),
          roomId: z.string().uuid(),
          dayOfWeek: z.number().int().min(1).max(7),
          periodNumber: z.number().int().min(1).max(12),
        }),
      )
      .max(200)
      .default([]),
    softWeights: z
      .object({
        minimizeGaps: z.number().min(0).max(10).default(5),
        balanceDailyLoad: z.number().min(0).max(10).default(4),
        respectPreferredSlots: z.number().min(0).max(10).default(3),
      })
      .optional(),
  })
  .strict();

export const listRunsQuerySchema = z.object({
  departmentId: z.string().uuid().optional(),
  semesterNumber: z.coerce.number().int().min(1).max(12).optional(),
});

export const runIdParamSchema = z.object({
  runId: z.string().uuid('Invalid runId parameter'),
});

export const slotIdParamSchema = z.object({
  runId: z.string().uuid('Invalid runId parameter'),
  slotId: z.string().uuid('Invalid slotId parameter'),
});

export const alternativesQuerySchema = z.object({
  slotId: z.string().uuid('Invalid slotId query parameter'),
  limit: z.coerce.number().int().min(1).max(10).default(3),
});

export const validateMoveSchema = z
  .object({
    slotId: z.string().uuid(),
    targetDayOfWeek: z.number().int().min(1).max(7),
    targetPeriodNumber: z.number().int().min(1).max(12),
    targetRoomId: z.string().uuid().optional(),
    targetFacultyUid: z.string().min(1).optional(),
  })
  .strict();

export const updateSlotSchema = z
  .object({
    dayOfWeek: z.number().int().min(1).max(7).optional(),
    periodNumber: z.number().int().min(1).max(12).optional(),
    roomId: z.string().uuid().optional(),
    facultyUid: z.string().min(1).optional(),
    isLocked: z.boolean().optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one slot field must be provided for update',
  });

// ── Faculty Substitutions (FR-TT-08) ────────────────────────────────────────

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const listSubstitutionsQuerySchema = z.object({
  date: z.string().regex(isoDateRegex, 'date must be YYYY-MM-DD').optional(),
  classId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

export const substitutionSuggestionsQuerySchema = z.object({
  date: z.string().regex(isoDateRegex, 'date must be YYYY-MM-DD'),
  classId: z.string().uuid(),
  subjectId: z.string().uuid(),
  periodNumber: z.coerce.number().int().min(1).max(12),
  absentFacultyUid: z.string().trim().min(1).optional(),
});

export const createSubstitutionSchema = z
  .object({
    departmentId: z.string().uuid().optional(),
    classId: z.string().uuid(),
    subjectId: z.string().uuid(),
    substitutionDate: z.string().regex(isoDateRegex, 'substitutionDate must be YYYY-MM-DD'),
    periodNumber: z.number().int().min(1).max(12),
    absentFacultyUid: z.string().trim().min(1),
    substituteFacultyUid: z.string().trim().min(1),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.absentFacultyUid === data.substituteFacultyUid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['substituteFacultyUid'],
        message: 'Substitute faculty cannot be the same as the absent faculty',
      });
    }
  });

export const substitutionIdParamSchema = z.object({
  substitutionId: z.string().uuid('Invalid substitutionId parameter'),
});
