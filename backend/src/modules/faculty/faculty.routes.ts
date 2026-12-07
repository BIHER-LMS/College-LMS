import { Router } from 'express';
import { FacultyRepository } from './faculty.repository';
import { FacultyService } from './faculty.service';
import { FacultyController } from './faculty.controller';
import { facultyAuthMiddleware, requireFaculty } from './faculty.middleware';
import { validate } from '../../middleware/validation.middleware';
import { facultyAiRoutes, facultyAiController, facultyChatRequestSchema } from './ai';
import { facultyContentController } from './facultyContent.controller';
import { uploadContentMemory } from '../../middleware/upload.middleware';

const router = Router();

const repo = new FacultyRepository();
const service = new FacultyService(repo);
const controller = new FacultyController(service);

// Enforce authentication & faculty role on all faculty portal routes, while
// allowing HOD alias endpoints (/api/faculty, /api/faculty/:uid/subjects) mounted
// later on /api to pass through cleanly to requireHODOrAdmin.
const isHodFacultyAlias = (path: string) =>
  path === '/' ||
  /^\/[^/]+\/subjects$/.test(path) ||
  /^\/[^/]+\/classes\/[^/]+\/subjects\/[^/]+$/.test(path);

router.use((req, res, next) => {
  if (isHodFacultyAlias(req.path)) return next('router');
  return facultyAuthMiddleware(req, res, next);
});

router.use((req, res, next) => {
  if (isHodFacultyAlias(req.path)) return next('router');
  return requireFaculty(req, res, next);
});

// Faculty AI Orchestrator & Tool Endpoints
router.post('/chat', validate(facultyChatRequestSchema), facultyAiController.chat);
router.use('/ai', facultyAiRoutes);

// Dashboard & Search
router.get('/dashboard', controller.getDashboard);
router.get('/today-reminders', controller.getTodayReminders);
router.get('/reminders/today', controller.getTodayReminders);
router.get('/search', controller.search);

// Profile
router.get('/profile', controller.getProfile);
router.patch('/profile', controller.updateProfile);

// Department
router.get('/department', controller.getDepartment);

// Assigned Classes & Students
router.get('/classes', controller.getAssignedClasses);
router.get('/classes/:classId', controller.getClassDetails);
router.get('/classes/:classId/students', controller.getClassStudents);
router.post('/classes/:classId/students', controller.addStudent);
router.delete('/classes/:classId/students/:studentUid', controller.deleteStudent);
router.post('/classes/:classId/students/bulk', controller.bulkUploadStudents);
router.post('/classes/:classId/class-rep', controller.assignClassRepresentative);

// Class Master Timetable (Period-wise Schedule for All Students)
router.get('/classes/:classId/timetable', controller.getClassTimetable);
router.post('/classes/:classId/timetable', controller.saveClassTimetableSlot);
router.post('/classes/:classId/timetable/bulk', controller.bulkSaveClassTimetable);
router.delete('/classes/:classId/timetable/:slotId', controller.deleteClassTimetableSlot);

// Student Details (View Only)
router.get('/students/:studentId', controller.getStudentDetails);

// Subjects & Class-wise Performance
router.get('/subjects', controller.getSubjects);
router.get('/my-subjects', controller.getMySubjects);
router.get('/my-subjects/performance', controller.getMySubjectsPerformance);

// Learning Content Management (Topics & Materials)
router.get('/topics', facultyContentController.getTopics);
router.post('/topics', facultyContentController.createTopic);
router.patch('/topics/:id', facultyContentController.updateTopic);
router.delete('/topics/:id', facultyContentController.deleteTopic);

router.get('/content', facultyContentController.getContents);
router.get('/content/:id', facultyContentController.getContentById);
router.post('/content', facultyContentController.createContent);
router.post('/content/upload', uploadContentMemory.single('file'), facultyContentController.uploadContent);
router.patch('/content/:id', facultyContentController.updateContent);
router.delete('/content/:id', facultyContentController.deleteContent);

// Assignments & Versioned Grading
router.post('/assignments', controller.createAssignment);
router.get('/assignments', controller.getAssignments);
router.get('/assignments/:assignmentId/submissions', controller.getAssignmentSubmissions);
router.post('/assignments/:id/submissions/:submissionId/grade', facultyContentController.gradeSubmission);
router.get('/assignments/:id/submissions/:submissionId/versions', facultyContentController.getSubmissionVersions);

// Learning Analytics
router.get('/analytics/classes/:classSubjectId', facultyContentController.getClassSubjectAnalytics);
router.get('/analytics/classes/:classSubjectId/students/:studentUid', facultyContentController.getStudentDrillDownAnalytics);

// Academic Info
router.get('/academic-years', controller.getAcademicYears);
router.get('/semesters', controller.getSemesters);

// Attendance Management
router.get('/attendance/session', controller.getAttendanceSession);
router.post('/attendance/session', controller.saveAttendanceSession);
router.get('/attendance/stats/:classId', controller.getClassAttendanceStats);
router.get('/attendance/history/:classId', controller.getClassAttendanceHistory);

// Timetable Management
router.get('/timetable', controller.getTimetable);
router.post('/timetable', controller.saveTimetableSlot);
router.post('/timetable/bulk', controller.bulkSaveTimetable);
router.delete('/timetable/:id', controller.deleteTimetableSlot);

// Reminders Management
router.get('/reminders', controller.getReminders);
router.post('/reminders', controller.createReminder);
router.put('/reminders/:id', controller.updateReminder);
router.patch('/reminders/:id/status', controller.toggleReminderStatus);
router.delete('/reminders/:id', controller.deleteReminder);

export default router;

