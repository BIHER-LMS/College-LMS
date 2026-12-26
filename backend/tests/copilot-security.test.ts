import { beforeEach, describe, expect, it, vi } from 'vitest';
import prisma from '../src/config/database';
import { copilotRepository } from '../src/modules/copilot/copilot.repository';
import { copilotAdapter } from '../src/modules/copilot/services/copilotAdapter';
import { copilotMessageInputSchema } from '../src/modules/copilot/copilot.validation';

describe('Copilot Security, Validation & Ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preserves Tamil Unicode characters in message validation', () => {
    const parsed = copilotMessageInputSchema.parse({
      message: 'தமிழில் Deadlock பற்றி விளக்குங்கள்',
      language: 'ta',
    });
    expect(parsed.message).toBe('தமிழில் Deadlock பற்றி விளக்குங்கள்');
    expect(parsed.language).toBe('ta');
  });

  it('rejects cross-student or cross-tenant conversation access with 404', async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([]);

    await expect(
      copilotRepository.assertConversationOwnership(
        '11111111-1111-1111-1111-111111111111',
        'college-a',
        'student-2',
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('denies unpublished or cross-class learning_contents with 404', async () => {
    vi.mocked(prisma.learningContent.findFirst).mockResolvedValueOnce(null);

    await expect(
      copilotAdapter.getPublishedContentForStudent(
        {
          uid: 'student-1',
          email: 's1@test.edu',
          displayName: 'Student One',
          photoURL: null,
          role: 'STUDENT',
          collegeId: 'college-a',
          departmentId: 'dept-1',
          classId: 'class-1',
          approvalStatus: 'APPROVED',
        },
        '22222222-2222-2222-2222-222222222222',
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
