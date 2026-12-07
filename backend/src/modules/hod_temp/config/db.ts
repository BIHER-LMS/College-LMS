// Re-export the shared, PgBouncer-optimized Prisma singleton so hod_temp
// shares the exact connection pool and serverless limits as the main backend.
export { prisma } from '../../../config/database';
