import { Router, Response } from 'express';
import { authenticateFirebaseUser, requireUser, AuthenticatedRequest } from '../../middleware/auth.middleware';
import { requireTenant, getTenantId } from '../../middleware/tenant.middleware';
import { uploadMemory, uploadImageOnly } from '../../middleware/upload.middleware';
import { storageService } from '../../services/storage.service';
import { sendSuccess, sendError, ErrorCodes } from '../../utils/response';

const router = Router();

const ALLOWED_SUBFOLDERS = new Set(['uploads', 'announcements', 'profiles', 'assignments', 'content', 'research']);

function resolveTenantFolder(req: AuthenticatedRequest): string {
  const tenantId = (getTenantId(req) || 'global').replace(/[^a-zA-Z0-9_-]/g, '');
  const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder.trim() : '';
  const tail = rawFolder.split('/').filter(Boolean).pop() || 'uploads';
  const safeSubfolder = ALLOWED_SUBFOLDERS.has(tail) ? tail : 'uploads';
  return `college_lms/${tenantId}/${safeSubfolder}`;
}

// All uploads require verified Firebase user + onboarded account + tenant binding
router.use(authenticateFirebaseUser, requireUser, requireTenant());

// Universal image and document upload to Cloudinary
router.post(
  '/',
  uploadMemory.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.file) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'No file was uploaded. Please include a file in the "file" field.');
      }

      const folder = resolveTenantFolder(req);
      const result = await storageService.uploadBuffer(req.file.buffer, {
        folder,
        originalFilename: req.file.originalname,
        resourceType: req.file.mimetype.startsWith('image/') ? 'image' : 'auto',
      });

      return sendSuccess(
        res,
        {
          url: result.secureUrl,
          secureUrl: result.secureUrl,
          publicId: result.publicId,
          format: result.format,
          bytes: result.bytes,
        },
        201
      );
    } catch (err: any) {
      console.error('Upload endpoint error:', err);
      return sendError(res, 500, ErrorCodes.INTERNAL_ERROR, err.message || 'Failed to upload file to Cloudinary');
    }
  }
);

// Image-specific upload (strictly enforces image MIME filter via uploadImageOnly)
router.post(
  '/image',
  uploadImageOnly.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.file) {
        return sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'No image file was uploaded.');
      }

      const folder = resolveTenantFolder(req);
      const result = await storageService.uploadImage(req.file.buffer, folder, undefined, req.file.originalname);

      return sendSuccess(
        res,
        {
          url: result.secureUrl,
          secureUrl: result.secureUrl,
          publicId: result.publicId,
          format: result.format,
          bytes: result.bytes,
        },
        201
      );
    } catch (err: any) {
      console.error('Image upload endpoint error:', err);
      return sendError(res, 500, ErrorCodes.INTERNAL_ERROR, err.message || 'Failed to upload image to Cloudinary');
    }
  }
);

export default router;
