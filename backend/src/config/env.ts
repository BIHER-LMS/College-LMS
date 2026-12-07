import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  FIREBASE_PROJECT_ID: z.string().min(1, 'FIREBASE_PROJECT_ID is required'),
  FIREBASE_CLIENT_EMAIL: z.string().min(1, 'FIREBASE_CLIENT_EMAIL is required'),
  FIREBASE_PRIVATE_KEY: z.string().min(1, 'FIREBASE_PRIVATE_KEY is required'),
  FIREBASE_API_KEY: z.string().optional(),

  FRONTEND_URL: z.string().url().default('http://localhost:3000'),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(10_000),

  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),

  // Cloudinary Storage (supplied via environment at runtime)
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_URL: z.string().optional(),

  // Shared AI & Vector RAG Infrastructure
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default('openai/gpt-oss-120b'),
  GROQ_FALLBACK_MODEL: z.string().default('llama-3.3-70b-versatile'),
  QDRANT_URL: z.string().url().optional(),
  QDRANT_API_KEY: z.string().optional(),
  QDRANT_COLLECTION_NAME: z.string().default('hod_knowledge_base'),
  QDRANT_STUDENT_COLLECTION_NAME: z.string().default('student_knowledge_base'),

  // Feature Modules & External Integrations
  SANDBOX_PROVIDER: z.enum(['judge0', 'mock']).default('mock'),
  JUDGE0_API_URL: z.string().url().optional(),
  JUDGE0_API_KEY: z.string().optional(),
  TIMETABLE_SOLVER_TIMEOUT_MS: z.coerce.number().default(15_000),
  CROSSREF_MAILTO: z.string().email().optional(),

  // Feature Flags (disabled by default until staged)
  FEATURE_COPILOT_ENABLED: z.coerce.boolean().default(false),
  FEATURE_CODING_LAB_ENABLED: z.coerce.boolean().default(false),
  FEATURE_EXAM_STUDIO_ENABLED: z.coerce.boolean().default(false),
  FEATURE_TIMETABLE_OPT_ENABLED: z.coerce.boolean().default(false),
  FEATURE_RESEARCH_ENABLED: z.coerce.boolean().default(false),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
