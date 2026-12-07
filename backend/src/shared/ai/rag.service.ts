import { generateDeterministicVector } from './vectorizer';
import { logger } from '../../utils/logger';

export type RagAudience = 'STUDENT' | 'FACULTY' | 'HOD' | 'ALL';

export interface RagQueryOptions {
  collegeId: string;
  departmentId?: string | null;
  role: 'STUDENT' | 'FACULTY' | 'HOD' | 'COLLEGE_ADMIN' | 'SUPER_ADMIN';
  query: string;
  category?: string;
  limit?: number;
}

export interface RagDocumentHit {
  documentId: string;
  title: string;
  category: string;
  audience: string;
  snippet: string;
  content: string;
  score: number;
  source: string;
}

function allowedAudiencesForRole(role: RagQueryOptions['role']): RagAudience[] {
  if (role === 'STUDENT') return ['STUDENT', 'ALL'];
  if (role === 'FACULTY') return ['FACULTY', 'STUDENT', 'ALL'];
  return ['HOD', 'FACULTY', 'STUDENT', 'ALL'];
}

export class SharedRagService {
  private getConfig() {
    const qdrantUrl = (process.env.QDRANT_URL || '').replace(/\/+$/, '');
    const apiKey = process.env.QDRANT_API_KEY || '';
    const studentColl = process.env.QDRANT_STUDENT_COLLECTION_NAME || 'student_knowledge_base';
    const hodColl = process.env.QDRANT_COLLECTION_NAME || 'hod_knowledge_base';
    return { qdrantUrl, apiKey, studentColl, hodColl };
  }

  public isConfigured(): boolean {
    const { qdrantUrl, apiKey } = this.getConfig();
    return Boolean(qdrantUrl && apiKey);
  }

  /**
   * Executes tenant- and audience-enforced vector similarity search across Qdrant.
   */
  public async search(options: RagQueryOptions): Promise<RagDocumentHit[]> {
    const { qdrantUrl, apiKey, studentColl, hodColl } = this.getConfig();
    if (!qdrantUrl || !apiKey) return [];

    const allowedAudiences = allowedAudiencesForRole(options.role);
    const collections =
      options.role === 'STUDENT' ? [studentColl, hodColl] : [hodColl, studentColl];
    const limit = Math.min(Math.max(options.limit ?? 5, 1), 20);
    const vector = generateDeterministicVector(options.query, { stripStopWords: true });
    const results: RagDocumentHit[] = [];
    const seen = new Set<string>();

    for (const coll of collections) {
      const must: any[] = [
        {
          should: [
            { key: 'college_id', match: { value: options.collegeId } },
            { is_empty: { key: 'college_id' } },
            { is_null: { key: 'college_id' } },
          ],
        },
        {
          should: [
            ...allowedAudiences.map((aud) => ({ key: 'audience', match: { value: aud } })),
            { is_empty: { key: 'audience' } },
            { is_null: { key: 'audience' } },
          ],
        },
      ];

      if (options.departmentId) {
        must.push({
          should: [
            { key: 'department_id', match: { value: options.departmentId } },
            { is_empty: { key: 'department_id' } },
            { is_null: { key: 'department_id' } },
          ],
        });
      }

      if (options.category && options.category !== 'general' && options.category !== 'all') {
        must.push({ key: 'category', match: { value: options.category } });
      }

      try {
        const res = await fetch(`${qdrantUrl}/collections/${coll}/points/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
          body: JSON.stringify({
            vector,
            filter: { must },
            limit,
            with_payload: true,
          }),
          signal: AbortSignal.timeout(5000),
        });

        if (!res.ok) continue;
        const data = (await res.json()) as any;
        const points = Array.isArray(data?.result) ? data.result : [];

        for (const p of points) {
          if (p.score != null && p.score < 0.18) continue;
          const payload = p.payload || {};
          // Defense-in-depth post-filter
          if (payload.college_id && payload.college_id !== options.collegeId) continue;
          if (payload.department_id && options.departmentId && payload.department_id !== options.departmentId) continue;
          if (payload.audience && !allowedAudiences.includes(payload.audience)) continue;

          const docId = payload.document_id || String(p.id);
          if (seen.has(docId)) continue;
          seen.add(docId);

          results.push({
            documentId: docId,
            title: payload.title || 'Academic Document',
            category: payload.category || 'policy',
            audience: payload.audience || 'ALL',
            snippet: payload.snippet || String(payload.content || '').slice(0, 280),
            content: payload.content || payload.snippet || '',
            score: Number(p.score ?? 0.5),
            source: payload.source || 'Institutional Knowledge Vault',
          });
        }
      } catch (err: any) {
        logger.warn('SharedRagService search error', { collection: coll, error: err?.message });
      }
    }

    return results.sort((a, b) => b.score - a.score).slice(0, limit);
  }
}

export const sharedRagService = new SharedRagService();
