import prisma from '../../../config/database';
import { memoryCache } from '../../../lib/cache';
import { AppError } from '../../../utils/errors';
import { StudentRepository } from '../../student/student.repository';
import { StudentService } from '../../student/student.service';
import { StudentContentService } from '../../student/services/studentContent.service';
import type { StudentContext } from '../../student/student.types';
import type { RawSubjectFeature, RawTopicProgress } from './weakTopicAnalyzer';

const studentService = new StudentService(new StudentRepository());
const studentContentService = new StudentContentService();

export interface CopilotDeadlineItem {
  id: string;
  title: string;
  dueDate: string;
  daysLeft: number;
  subjectName?: string;
  subjectCode?: string;
  isSubmitted: boolean;
  isOverdue: boolean;
  urgency: 'OVERDUE' | 'DUE_SOON' | 'UPCOMING' | 'SUBMITTED';
}

export interface CopilotExamMilestone {
  title: string;
  targetDate: string;
  daysLeft: number;
  source: 'SEMESTER_END' | 'ACADEMIC_CALENDAR';
}

export interface CopilotAcademicContext {
  attendancePct: number | null;
  upcomingDeadlines: CopilotDeadlineItem[];
  overdueDeadlines: CopilotDeadlineItem[];
  submittedAssignmentsCount: number;
  activeSemesterEndDate: string | null;
  daysToSemesterEnd: number | null;
  examMilestones: CopilotExamMilestone[];
  subjectFeatures: RawSubjectFeature[];
  topicProgress: RawTopicProgress[];
  publishedContentSnippets: Array<{
    id: string;
    title: string;
    subjectName: string;
    topicTitle: string;
    excerpt: string;
  }>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysBetweenToday(dateInput: Date | string): number {
  const target = new Date(dateInput);
  if (Number.isNaN(target.getTime())) return 0;
  const now = new Date();
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((startTarget - startNow) / MS_PER_DAY);
}

export class CopilotAdapter {
  /**
   * Loads deterministic student LMS context in parallel (<= 5 queries, 45s memory cache).
   * Strictly excludes exam_papers, question_bank_items, and hidden coding_test_cases.
   */
  async getStudentAcademicContext(ctx: StudentContext): Promise<CopilotAcademicContext> {
    const cacheKey = `copilot:ctx:${ctx.collegeId}:${ctx.uid}:v2`;
    return memoryCache.getOrSet(
      cacheKey,
      async () => {
        const [attendanceResult, assignmentsResult, semestersResult, subjectFeaturesRaw, contentTree] =
          await Promise.all([
            studentService.getAttendance(ctx).catch(() => null),
            studentService.getAssignments(ctx).catch(() => []),
            studentService.getSemesters(ctx).catch(() => []),
            prisma.studentSubjectFeature.findMany({
              where: { student_uid: ctx.uid },
              include: {
                classSubject: {
                  include: { subject: { select: { name: true } } },
                },
              },
            }),
            ctx.classId
              ? studentContentService.getStudentSubjectsAndContents(ctx).catch(() => ({ subjects: [] }))
              : Promise.resolve({ subjects: [] }),
          ]);

        // Fixed audit bug: StudentAttendanceResponse stores percentage under `summary.percentage`
        const rawPct =
          attendanceResult?.summary && typeof attendanceResult.summary.percentage === 'number'
            ? attendanceResult.summary.percentage
            : typeof (attendanceResult as any)?.overallPercentage === 'number'
            ? (attendanceResult as any).overallPercentage
            : null;
        const attendancePct = rawPct !== null ? Math.round(rawPct * 10) / 10 : null;

        const allAssignments = Array.isArray(assignmentsResult) ? (assignmentsResult as any[]) : [];
        let submittedAssignmentsCount = 0;
        const upcomingDeadlines: CopilotDeadlineItem[] = [];
        const overdueDeadlines: CopilotDeadlineItem[] = [];

        for (const a of allAssignments) {
          const isSubmitted = Boolean(a.isSubmitted);
          if (isSubmitted) submittedAssignmentsCount++;
          if (!a.dueDate) continue;

          const daysLeft = daysBetweenToday(a.dueDate);
          const isOverdue = !isSubmitted && daysLeft < 0;
          const urgency: CopilotDeadlineItem['urgency'] = isSubmitted
            ? 'SUBMITTED'
            : isOverdue
            ? 'OVERDUE'
            : daysLeft <= 3
            ? 'DUE_SOON'
            : 'UPCOMING';

          const item: CopilotDeadlineItem = {
            id: String(a.id),
            title: String(a.title),
            dueDate: new Date(a.dueDate).toISOString().slice(0, 10),
            daysLeft,
            subjectName: a.subjectName || undefined,
            subjectCode: a.subjectCode || undefined,
            isSubmitted,
            isOverdue,
            urgency,
          };

          if (isOverdue) {
            overdueDeadlines.push(item);
          } else if (!isSubmitted && daysLeft >= 0) {
            upcomingDeadlines.push(item);
          }
        }

        upcomingDeadlines.sort((a, b) => a.daysLeft - b.daysLeft);
        overdueDeadlines.sort((a, b) => a.daysLeft - b.daysLeft);

        // Derive active semester end-date / exam milestone without touching exam_papers
        let activeSemesterEndDate: string | null = null;
        let daysToSemesterEnd: number | null = null;
        const examMilestones: CopilotExamMilestone[] = [];

        if (Array.isArray(semestersResult) && semestersResult.length > 0) {
          const futureSemesters = semestersResult
            .filter((s: any) => s.endDate && daysBetweenToday(s.endDate) >= 0)
            .sort((a: any, b: any) => new Date(a.endDate).getTime() - new Date(b.endDate).getTime());

          const currentSem = futureSemesters[0] || semestersResult[0];
          if (currentSem?.endDate) {
            activeSemesterEndDate = new Date(currentSem.endDate).toISOString().slice(0, 10);
            daysToSemesterEnd = daysBetweenToday(currentSem.endDate);
            if (daysToSemesterEnd >= 0) {
              examMilestones.push({
                title: `Semester ${currentSem.termNumber || ''} End / Final Exams`.trim(),
                targetDate: activeSemesterEndDate,
                daysLeft: daysToSemesterEnd,
                source: 'SEMESTER_END',
              });
            }
          }
        }

        const subjectFeatures: RawSubjectFeature[] = subjectFeaturesRaw.map((f) => ({
          classSubjectId: f.class_subject_id,
          subjectName: f.classSubject?.subject?.name || 'Subject',
          overallCompletionRate: f.overall_completion_rate,
          rewindFrequency: f.rewind_frequency,
          avgAssignmentGrade: f.avg_assignment_grade,
          riskLevel: f.risk_level,
        }));

        const topicProgress: RawTopicProgress[] = [];
        const publishedContentSnippets: CopilotAcademicContext['publishedContentSnippets'] = [];
        const subjectsList = Array.isArray((contentTree as any)?.subjects)
          ? (contentTree as any).subjects
          : [];

        for (const sub of subjectsList) {
          const subjectName = sub.subjectName || sub.name || 'Subject';
          const classSubjectId = sub.classSubjectId || sub.id;
          const topics = Array.isArray(sub.topics) ? sub.topics : [];

          for (const topic of topics) {
            const contents = Array.isArray(topic.contents) ? topic.contents : [];
            let completedContents = 0;
            let pctSum = 0;
            let totalRewinds = 0;
            let totalSeeks = 0;

            for (const c of contents) {
              if (c.progress?.isCompleted) completedContents++;
              pctSum += Number(c.progress?.completionPercentage || 0);
              totalRewinds += Number(c.progress?.rewindCount || 0);
              totalSeeks += Number(c.progress?.seekCount || 0);

              if (publishedContentSnippets.length < 12) {
                const rawText = c.markdownContent || c.description || '';
                publishedContentSnippets.push({
                  id: String(c.id),
                  title: String(c.title),
                  subjectName,
                  topicTitle: String(topic.title),
                  excerpt: String(rawText).slice(0, 320),
                });
              }
            }

            topicProgress.push({
              topicId: String(topic.id),
              topicTitle: String(topic.title),
              classSubjectId: String(classSubjectId),
              subjectName,
              totalContents: contents.length,
              completedContents,
              avgCompletionPct: contents.length > 0 ? pctSum / contents.length : 0,
              totalRewinds,
              totalSeeks,
            });
          }
        }

        return {
          attendancePct,
          upcomingDeadlines: upcomingDeadlines.slice(0, 10),
          overdueDeadlines: overdueDeadlines.slice(0, 10),
          submittedAssignmentsCount,
          activeSemesterEndDate,
          daysToSemesterEnd,
          examMilestones,
          subjectFeatures,
          topicProgress,
          publishedContentSnippets,
        };
      },
      45,
    );
  }

  /**
   * Fetches a single faculty-published learning_content strictly scoped to the student's enrolled class.
   * Returns 404 if unpublished or belonging to another class.
   */
  async getPublishedContentForStudent(ctx: StudentContext, contentId: string) {
    if (!ctx.classId) {
      throw new AppError(404, 'NOT_FOUND', 'Learning content not found');
    }

    const content = await prisma.learningContent.findFirst({
      where: {
        id: contentId,
        is_published: true,
        topic: {
          is_published: true,
          classSubject: {
            class_id: ctx.classId,
          },
        },
      },
      include: {
        topic: {
          select: {
            id: true,
            title: true,
            classSubject: {
              select: {
                id: true,
                subject: { select: { name: true, code: true } },
              },
            },
          },
        },
      },
    });

    if (!content) {
      throw new AppError(404, 'NOT_FOUND', 'Published learning content not found for your class');
    }

    return {
      id: content.id,
      title: content.title,
      contentType: content.content_type,
      description: content.description || '',
      markdownContent: content.markdown_content || '',
      youtubeUrl: content.youtube_url || null,
      topicTitle: content.topic.title,
      subjectName: content.topic.classSubject.subject.name,
      subjectCode: content.topic.classSubject.subject.code,
    };
  }
}

export const copilotAdapter = new CopilotAdapter();
