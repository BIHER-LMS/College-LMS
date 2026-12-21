import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import prisma from '../../../config/database';
import { storageService } from '../../../services/storage.service';
import { AppError } from '../../../utils/errors';
import { ErrorCodes } from '../../../utils/response';
import { logger } from '../../../utils/logger';
import type {
  DocumentType,
  ResearchDocumentDTO,
  ResearchDocumentVersionDTO,
} from '../research.validation';

export const RESEARCH_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.pptx', '.csv', '.zip', '.md']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/zip',
  'application/x-zip-compressed',
  'text/markdown',
  'text/x-markdown',
  'text/plain',
  'application/octet-stream', // some browsers send octet-stream for .md/.csv/.zip; checked with ext
]);

export const uploadResearchMemory = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: RESEARCH_MAX_FILE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(
        new AppError(
          400,
          ErrorCodes.VALIDATION_ERROR,
          `Unsupported file extension "${ext || 'unknown'}". Allowed: .pdf, .docx, .pptx, .csv, .zip, .md`,
        ),
      );
      return;
    }

    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
      return;
    }

    cb(
      new AppError(
        400,
        ErrorCodes.VALIDATION_ERROR,
        `Unsupported MIME type: ${file.mimetype}`,
      ),
    );
  },
});

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function mapVersionRow(row: any): ResearchDocumentVersionDTO {
  return {
    id: row.id,
    documentId: row.document_id,
    versionNumber: Number(row.version_number),
    fileUrl: row.file_url,
    publicId: row.public_id,
    fileSizeBytes: Number(row.file_size_bytes),
    sha256Checksum: String(row.sha256_checksum).trim(),
    changelog: row.changelog ?? null,
    uploadedByUid: row.uploaded_by_uid,
    uploadedByName: row.uploaded_by_name ?? undefined,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export class DocumentVersionerService {
  private async uploadToTenantFolder(params: {
    buffer: Buffer;
    originalFilename: string;
    collegeId: string;
    projectId: string;
    tag: string;
  }) {
    const ext = path.extname(params.originalFilename || '').toLowerCase();
    const forceRaw = ext === '.csv' || ext === '.md' ? 'raw' : undefined;

    return storageService.uploadBuffer(params.buffer, {
      folder: `college_lms/${params.collegeId}/research/${params.projectId}`,
      originalFilename: params.originalFilename,
      resourceType: forceRaw,
      tags: ['research_workspace', `project_${params.projectId}`, params.tag],
    });
  }

  private async cleanupOrphanUpload(publicId: string, resourceType: string): Promise<void> {
    const normalizedType: 'image' | 'raw' | 'video' =
      resourceType === 'raw' ? 'raw' : resourceType === 'video' ? 'video' : 'image';
    try {
      await storageService.deleteFile(publicId, normalizedType);
    } catch (err) {
      logger.warn('Failed best-effort Cloudinary cleanup after DB error', {
        publicId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async createDocumentWithInitialVersion(params: {
    collegeId: string;
    projectId: string;
    uploadedByUid: string;
    title: string;
    docType: DocumentType;
    changelog?: string;
    file: Express.Multer.File;
  }): Promise<ResearchDocumentDTO> {
    if (!params.file?.buffer || params.file.buffer.length === 0) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Document file is required');
    }

    const sha256 = computeSha256(params.file.buffer);
    const uploadRes = await this.uploadToTenantFolder({
      buffer: params.file.buffer,
      originalFilename: params.file.originalname,
      collegeId: params.collegeId,
      projectId: params.projectId,
      tag: params.docType.toLowerCase(),
    });

    try {
      const result = await prisma.$transaction(async (tx: any) => {
        const docRows: any[] = await tx.$queryRawUnsafe(
          `
          INSERT INTO research_documents (
            project_id, uploaded_by_uid, title, doc_type, current_version, created_at, updated_at
          )
          VALUES ($1::uuid, $2, $3, $4, 1, NOW(), NOW())
          RETURNING id, project_id, uploaded_by_uid, title, doc_type, current_version, retention_until, created_at, updated_at
          `,
          params.projectId,
          params.uploadedByUid,
          params.title,
          params.docType,
        );

        const doc = docRows[0];
        if (!doc) {
          throw new AppError(500, ErrorCodes.INTERNAL_ERROR, 'Failed to persist research document');
        }

        const versionRows: any[] = await tx.$queryRawUnsafe(
          `
          INSERT INTO research_document_versions (
            document_id, version_number, file_url, public_id, file_size_bytes,
            sha256_checksum, changelog, uploaded_by_uid, created_at
          )
          VALUES ($1::uuid, 1, $2, $3, $4::bigint, $5, $6, $7, NOW())
          RETURNING id, document_id, version_number, file_url, public_id, file_size_bytes, sha256_checksum, changelog, uploaded_by_uid, created_at
          `,
          doc.id,
          uploadRes.secureUrl,
          uploadRes.publicId,
          params.file.size || params.file.buffer.length,
          sha256,
          params.changelog || 'Initial version (v1)',
          params.uploadedByUid,
        );

        return { doc, version: versionRows[0] };
      });

      return {
        id: result.doc.id,
        projectId: result.doc.project_id,
        uploadedByUid: result.doc.uploaded_by_uid,
        title: result.doc.title,
        docType: result.doc.doc_type,
        currentVersion: Number(result.doc.current_version),
        retentionUntil: result.doc.retention_until
          ? new Date(result.doc.retention_until).toISOString().slice(0, 10)
          : null,
        createdAt: new Date(result.doc.created_at).toISOString(),
        updatedAt: new Date(result.doc.updated_at).toISOString(),
        versions: [mapVersionRow(result.version)],
      };
    } catch (err) {
      await this.cleanupOrphanUpload(uploadRes.publicId, uploadRes.resourceType);
      throw err;
    }
  }

  async addNewDocumentVersion(params: {
    collegeId: string;
    projectId: string;
    documentId: string;
    uploadedByUid: string;
    changelog?: string;
    file: Express.Multer.File;
  }): Promise<ResearchDocumentVersionDTO> {
    if (!params.file?.buffer || params.file.buffer.length === 0) {
      throw new AppError(400, ErrorCodes.VALIDATION_ERROR, 'Document file is required');
    }

    const sha256 = computeSha256(params.file.buffer);
    const uploadRes = await this.uploadToTenantFolder({
      buffer: params.file.buffer,
      originalFilename: params.file.originalname,
      collegeId: params.collegeId,
      projectId: params.projectId,
      tag: 'version_update',
    });

    try {
      const versionRow = await prisma.$transaction(async (tx: any) => {
        const lockedDocs: any[] = await tx.$queryRawUnsafe(
          `
          SELECT id, project_id, current_version
          FROM research_documents
          WHERE id = $1::uuid AND project_id = $2::uuid
          FOR UPDATE
          `,
          params.documentId,
          params.projectId,
        );

        const doc = lockedDocs[0];
        if (!doc) {
          throw new AppError(404, ErrorCodes.NOT_FOUND, 'Research document not found');
        }

        const nextVersion = Number(doc.current_version) + 1;

        const inserted: any[] = await tx.$queryRawUnsafe(
          `
          INSERT INTO research_document_versions (
            document_id, version_number, file_url, public_id, file_size_bytes,
            sha256_checksum, changelog, uploaded_by_uid, created_at
          )
          VALUES ($1::uuid, $2, $3, $4, $5::bigint, $6, $7, $8, NOW())
          RETURNING id, document_id, version_number, file_url, public_id, file_size_bytes, sha256_checksum, changelog, uploaded_by_uid, created_at
          `,
          params.documentId,
          nextVersion,
          uploadRes.secureUrl,
          uploadRes.publicId,
          params.file.size || params.file.buffer.length,
          sha256,
          params.changelog || `Version v${nextVersion}`,
          params.uploadedByUid,
        );

        await tx.$executeRawUnsafe(
          `
          UPDATE research_documents
          SET current_version = $2, updated_at = NOW()
          WHERE id = $1::uuid
          `,
          params.documentId,
          nextVersion,
        );

        return inserted[0];
      });

      return mapVersionRow(versionRow);
    } catch (err) {
      await this.cleanupOrphanUpload(uploadRes.publicId, uploadRes.resourceType);
      throw err;
    }
  }
}

export const documentVersionerService = new DocumentVersionerService();
