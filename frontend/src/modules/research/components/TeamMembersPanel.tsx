import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  MemberRole,
  ResearchCustomRole,
  ResearchDirectoryUser,
  ResearchProjectMember,
} from '../types/research.types';

interface TeamMembersPanelProps {
  members: ResearchProjectMember[];
  customRoles?: ResearchCustomRole[];
  ownerUid: string;
  mentorFacultyUid: string | null;
  myRole: MemberRole | 'HOD' | null;
  directoryUsers: ResearchDirectoryUser[];
  myClassStudents?: ResearchDirectoryUser[];
  onCreateRole?: (payload: {
    name: string;
    description?: string;
    permissionsLevel: 'CO_AUTHOR' | 'REVIEWER';
  }) => Promise<void>;
  onDeleteRole?: (roleId: string) => Promise<void>;
  onAddMember: (payload: {
    userUid: string;
    memberRole: 'CO_AUTHOR' | 'MENTOR' | 'REVIEWER';
    customRoleId?: string | null;
  }) => Promise<void>;
  onUpdateMemberRole: (
    userUid: string,
    memberRole: 'CO_AUTHOR' | 'REVIEWER',
    customRoleId?: string | null,
  ) => Promise<void>;
  onAssignMentor: (mentorFacultyUid: string | null) => Promise<void>;
  onTransferOwnership: (newOwnerUid: string) => Promise<void>;
  onRemoveMember: (userUid: string) => Promise<void>;
}

const ROLE_PILL: Record<MemberRole, string> = {
  OWNER: 'bg-primary text-on-primary',
  MENTOR: 'bg-emerald-100 text-emerald-800',
  CO_AUTHOR: 'bg-primary-fixed text-on-primary-fixed',
  REVIEWER: 'bg-surface-container text-on-surface-variant',
};

export const TeamMembersPanel: React.FC<TeamMembersPanelProps> = ({
  members,
  customRoles = [],
  ownerUid,
  mentorFacultyUid,
  myRole,
  directoryUsers,
  myClassStudents = [],
  onCreateRole,
  onDeleteRole,
  onAddMember,
  onUpdateMemberRole,
  onAssignMentor,
  onTransferOwnership,
  onRemoveMember,
}) => {
  const [selectedUid, setSelectedUid] = useState('');
  const [selectedRoleValue, setSelectedRoleValue] = useState<string>('std:CO_AUTHOR');
  const [search, setSearch] = useState('');

  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleLevel, setNewRoleLevel] = useState<'CO_AUTHOR' | 'REVIEWER'>('CO_AUTHOR');

  const [mentorSearch, setMentorSearch] = useState('');
  const [selectedMentorUid, setSelectedMentorUid] = useState('');
  const [confirmTransferUid, setConfirmTransferUid] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const isOwner = myRole === 'OWNER';
  const canAssignMentor = myRole === 'OWNER' || myRole === 'MENTOR' || myRole === 'HOD';
  const existingUids = useMemo(() => new Set(members.map((m) => m.userUid)), [members]);

  const currentMentor = useMemo(
    () => members.find((m) => m.userUid === mentorFacultyUid || m.memberRole === 'MENTOR') || null,
    [members, mentorFacultyUid],
  );

  const facultyCandidates = useMemo(() => {
    const q = mentorSearch.trim().toLowerCase();
    return directoryUsers
      .filter((u) => (u.role === 'FACULTY' || u.role === 'HOD') && u.uid !== ownerUid)
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q),
      )
      .slice(0, 25);
  }, [directoryUsers, ownerUid, mentorSearch]);

  const availablePeers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const baseList = myClassStudents.length > 0 ? myClassStudents : directoryUsers;
    return baseList
      .filter((u) => !existingUids.has(u.uid))
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.registerNumber || '').toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [directoryUsers, myClassStudents, existingUids, search]);

  const flashSuccess = (msg: string) => {
    setSuccessNotice(msg);
    setTimeout(() => setSuccessNotice(null), 2500);
  };

  const resolveRoleSelection = (val: string): { memberRole: 'CO_AUTHOR' | 'REVIEWER'; customRoleId: string | null } => {
    if (val.startsWith('custom:')) {
      const roleId = val.slice(7);
      const found = customRoles.find((r) => r.id === roleId);
      return {
        memberRole: found?.permissionsLevel || 'CO_AUTHOR',
        customRoleId: roleId,
      };
    }
    return {
      memberRole: val === 'std:REVIEWER' ? 'REVIEWER' : 'CO_AUTHOR',
      customRoleId: null,
    };
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateRole || !newRoleName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateRole({ name: newRoleName.trim(), permissionsLevel: newRoleLevel });
      setNewRoleName('');
      flashSuccess('Project role created.');
    } catch (err: any) {
      setError(err?.message || 'Failed to create role');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCustomRole = async (roleId: string) => {
    if (!onDeleteRole) return;
    setBusy(true);
    setError(null);
    try {
      await onDeleteRole(roleId);
      flashSuccess('Project role removed.');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete role');
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUid) return;
    setBusy(true);
    setError(null);
    try {
      const resolved = resolveRoleSelection(selectedRoleValue);
      await onAddMember({
        userUid: selectedUid,
        memberRole: resolved.memberRole,
        customRoleId: resolved.customRoleId,
      });
      setSelectedUid('');
      setSearch('');
      flashSuccess('Student / member added to project.');
    } catch (err: any) {
      setError(err?.message || 'Failed to add member');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMentorUid) return;
    setBusy(true);
    setError(null);
    try {
      await onAssignMentor(selectedMentorUid);
      setSelectedMentorUid('');
      setMentorSearch('');
      flashSuccess('Faculty mentor updated.');
    } catch (err: any) {
      setError(err?.message || 'Failed to assign faculty mentor');
    } finally {
      setBusy(false);
    }
  };

  const handleClearMentor = async () => {
    setBusy(true);
    setError(null);
    try {
      await onAssignMentor(null);
      flashSuccess('Faculty mentor unassigned.');
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign mentor');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (userUid: string, selectionValue: string) => {
    setBusy(true);
    setError(null);
    try {
      const resolved = resolveRoleSelection(selectionValue);
      await onUpdateMemberRole(userUid, resolved.memberRole, resolved.customRoleId);
      flashSuccess('Member role updated.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update member role');
    } finally {
      setBusy(false);
    }
  };

  const handleTransferOwnership = async (newOwnerUid: string) => {
    setBusy(true);
    setError(null);
    try {
      await onTransferOwnership(newOwnerUid);
      setConfirmTransferUid(null);
      flashSuccess('Project ownership transferred.');
    } catch (err: any) {
      setError(err?.message || 'Failed to transfer ownership');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (uid: string) => {
    setBusy(true);
    setError(null);
    try {
      await onRemoveMember(uid);
      flashSuccess('Member removed from project.');
    } catch (err: any) {
      setError(err?.message || 'Failed to remove member');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Dedicated Faculty Mentor Assignment Card */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-3.5 overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-headline-sm text-on-surface flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-emerald-700" />
            Faculty Mentor Assignment
          </h3>
          {currentMentor && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
              Assigned
            </span>
          )}
        </div>

        {currentMentor ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-sm text-on-surface truncate">
                {currentMentor.displayName}
              </div>
              <div className="text-xs text-on-surface-variant truncate">
                {currentMentor.userRole || 'FACULTY'} · {currentMentor.email}
              </div>
            </div>
            {canAssignMentor && (
              <button
                type="button"
                disabled={busy}
                onClick={handleClearMentor}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 shrink-0"
              >
                <UserMinus className="w-3.5 h-3.5" />
                Unassign
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low/40 p-3 text-xs text-on-surface-variant">
            No faculty mentor assigned yet. Pair this project with a Faculty or HOD mentor to enable milestone approvals and feedback.
          </div>
        )}

        {canAssignMentor && (
          <form onSubmit={handleAssignMentor} className="space-y-2.5 pt-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-2.5" />
              <input
                type="text"
                value={mentorSearch}
                onChange={(e) => setMentorSearch(e.target.value)}
                placeholder="Filter faculty / HOD by name or email..."
                className="w-full rounded-lg border border-outline-variant bg-white pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 min-w-0">
              <select
                value={selectedMentorUid}
                onChange={(e) => setSelectedMentorUid(e.target.value)}
                className="flex-1 min-w-0 w-full rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
              >
                <option value="">
                  {currentMentor ? 'Reassign to another Faculty/HOD...' : 'Select Faculty/HOD mentor...'}
                </option>
                {facultyCandidates.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.role}) — {u.email}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || !selectedMentorUid}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-60 shrink-0"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {currentMentor ? 'Reassign Mentor' : 'Assign Mentor'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Student Research Team Management Card */}
      <div className="bg-surface-container-lowest border border-outline-variant/40 rounded-2xl p-5 space-y-4 overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-headline-sm text-on-surface flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            Research Team ({members.length})
          </h3>
          {!isOwner && (
            <span className="text-[11px] font-medium text-on-surface-variant">
              Owner manages team
            </span>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-error/30 bg-error-container px-4 py-2.5 text-xs text-on-error-container">
            {error}
          </div>
        )}

        {successNotice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
            {successNotice}
          </div>
        )}

        {isOwner && onCreateRole && (
          <div className="rounded-xl border border-outline-variant/50 bg-surface-container-low/40 p-4 space-y-3">
            <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-primary" />
              Project Roles ({customRoles.length})
            </div>
            <form onSubmit={handleCreateCustomRole} className="space-y-2">
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Role name (e.g. Lead Researcher, Data Analyst)..."
                className="w-full rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
              />
              <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                <select
                  value={newRoleLevel}
                  onChange={(e) => setNewRoleLevel(e.target.value as 'CO_AUTHOR' | 'REVIEWER')}
                  className="flex-1 min-w-0 w-full rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
                >
                  <option value="CO_AUTHOR">Contributor (Edit)</option>
                  <option value="REVIEWER">Viewer (Read-Only)</option>
                </select>
                <button
                  type="submit"
                  disabled={busy || !newRoleName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Role
                </button>
              </div>
            </form>
            {customRoles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customRoles.map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-outline-variant text-[11px] font-semibold text-on-surface"
                  >
                    {r.name}
                    <span className="text-[10px] text-on-surface-variant font-normal">
                      ({r.permissionsLevel === 'CO_AUTHOR' ? 'Edit' : 'View'})
                    </span>
                    {onDeleteRole && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteCustomRole(r.id)}
                        className="text-on-surface-variant hover:text-error"
                        title={`Delete ${r.name}`}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {isOwner && (
          <form
            onSubmit={handleInvite}
            className="rounded-xl border border-outline-variant/50 bg-surface-container-low/60 p-4 space-y-3"
          >
            <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-primary" />
              {myClassStudents.length > 0 ? 'Add Class Student to Project' : 'Add Student / Team Member'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, reg no..."
                className="sm:col-span-2 rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
              />
              <select
                value={selectedRoleValue}
                onChange={(e) => setSelectedRoleValue(e.target.value)}
                className="rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
              >
                <option value="std:CO_AUTHOR">Co-Author (Contributor)</option>
                <option value="std:REVIEWER">Reviewer (Read-Only)</option>
                {customRoles.map((r) => (
                  <option key={r.id} value={`custom:${r.id}`}>
                    {r.name} ({r.permissionsLevel === 'CO_AUTHOR' ? 'Edit' : 'View'})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 min-w-0">
              <select
                value={selectedUid}
                onChange={(e) => setSelectedUid(e.target.value)}
                className="flex-1 min-w-0 w-full rounded-lg border border-outline-variant bg-white px-3 py-2 text-xs text-on-surface"
              >
                <option value="">
                  {myClassStudents.length > 0
                    ? 'Select student from your class...'
                    : 'Select user from college directory...'}
                </option>
                {availablePeers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} {u.registerNumber ? `(${u.registerNumber})` : `(${u.role})`} — {u.email}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy || !selectedUid}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-60 shrink-0"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Add Student
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-outline-variant/30">
          {members.map((m) => {
            const isRowOwner = m.userUid === ownerUid;
            const isRowMentor = m.memberRole === 'MENTOR';
            const canEditPeerRole = isOwner && !isRowOwner && !isRowMentor;
            const canTransfer = isOwner && !isRowOwner && !isRowMentor;
            const canRemove = isRowOwner ? false : isRowMentor ? canAssignMentor : isOwner;

            return (
              <div key={m.id} className="py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-on-surface truncate">
                        {m.displayName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                          ROLE_PILL[m.memberRole]
                        }`}
                      >
                        {m.customRoleName || m.memberRole.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant truncate">
                      {m.email}
                      {m.registerNumber ? ` · ${m.registerNumber}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEditPeerRole && (
                      <select
                        value={m.customRoleId ? `custom:${m.customRoleId}` : `std:${m.memberRole}`}
                        disabled={busy}
                        onChange={(e) => handleRoleChange(m.userUid, e.target.value)}
                        aria-label={`Change role for ${m.displayName}`}
                        className="rounded-lg border border-outline-variant bg-white px-2 py-1 text-[11px] font-medium text-on-surface"
                      >
                        <option value="std:CO_AUTHOR">Co-Author</option>
                        <option value="std:REVIEWER">Reviewer</option>
                        {customRoles.map((r) => (
                          <option key={r.id} value={`custom:${r.id}`}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {canTransfer && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmTransferUid(m.userUid)}
                        title={`Transfer ownership to ${m.displayName}`}
                        className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary hover:bg-primary-fixed/50"
                        aria-label={`Transfer ownership to ${m.displayName}`}
                      >
                        <ArrowRightLeft className="w-4 h-4" />
                      </button>
                    )}

                    {canRemove && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemove(m.userUid)}
                        className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error-container/40"
                        aria-label={`Remove ${m.displayName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {confirmTransferUid === m.userUid && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                    <span>
                      Transfer project ownership to <strong>{m.displayName}</strong>? You will become a Co-Author.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmTransferUid(null)}
                        className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransferOwnership(m.userUid)}
                        className="px-2.5 py-1 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 disabled:opacity-60"
                      >
                        Confirm Transfer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
