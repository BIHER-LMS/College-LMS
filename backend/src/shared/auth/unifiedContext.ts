import type { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { memoryCache } from '../../lib/cache';

export interface UnifiedActorContext {
  userId: string;
  firebaseUid: string;
  email: string;
  collegeId: string | null;
  primaryRole: string;
  roles: string[];
  isSuperAdmin: boolean;
}

/**
 * Extracts a normalized actor context from `req.user` (populated by `authenticateFirebaseUser`)
 * without trusting client-supplied tenant or identity fields.
 */
export function getUnifiedActor(req: AuthenticatedRequest): UnifiedActorContext | null {
  if (!req.user) return null;
  const roles = req.user.roles.map((r) => r.name);
  return {
    userId: req.user.id,
    firebaseUid: req.user.firebaseUid,
    email: req.user.email,
    collegeId: req.user.collegeId,
    primaryRole: roles[0] || 'USER',
    roles,
    isSuperAdmin: roles.includes('SUPER_ADMIN'),
  };
}

/**
 * Invalidates all cached auth/actor/role entries for a user upon approval, suspension, or role update.
 */
export function invalidateActorAuthCache(firebaseUid: string): void {
  memoryCache.del(`auth_user:${firebaseUid}`);
  memoryCache.del(`faculty_context:${firebaseUid}`);
  memoryCache.del(`student_context:${firebaseUid}`);
  memoryCache.delPattern(new RegExp(`^actor:.*${firebaseUid}`));
}
