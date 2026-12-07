import type { UserRole } from './types.js';

export type Permission =
  | 'learn:access'
  | 'progress:own'
  | 'recording:submit'
  | 'teacher:students'
  | 'teacher:assignments'
  | 'teacher:review_recitations'
  | 'parent:view_children'
  | 'admin:analytics'
  | 'admin:users'
  | 'admin:roles_super'
  | 'admin:content'
  | 'admin:quran'
  | 'admin:audio'
  | 'admin:quizzes'
  | 'admin:languages'
  | 'admin:storage'
  | 'admin:email'
  | 'admin:settings'
  | 'admin:audit'
  | 'admin:backup';

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  student: 10,
  parent: 15,
  teacher: 30,
  admin: 80,
  super_admin: 100,
};

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  student: ['learn:access', 'progress:own', 'recording:submit'],
  parent: ['learn:access', 'progress:own', 'parent:view_children'],
  teacher: [
    'learn:access',
    'progress:own',
    'recording:submit',
    'teacher:students',
    'teacher:assignments',
    'teacher:review_recitations',
  ],
  admin: [
    'learn:access',
    'progress:own',
    'recording:submit',
    'teacher:students',
    'teacher:assignments',
    'teacher:review_recitations',
    'admin:analytics',
    'admin:users',
    'admin:content',
    'admin:quran',
    'admin:audio',
    'admin:quizzes',
    'admin:languages',
    'admin:storage',
    'admin:email',
    'admin:settings',
    'admin:audit',
    'admin:backup',
  ],
  super_admin: [
    'learn:access',
    'progress:own',
    'recording:submit',
    'teacher:students',
    'teacher:assignments',
    'teacher:review_recitations',
    'parent:view_children',
    'admin:analytics',
    'admin:users',
    'admin:roles_super',
    'admin:content',
    'admin:quran',
    'admin:audio',
    'admin:quizzes',
    'admin:languages',
    'admin:storage',
    'admin:email',
    'admin:settings',
    'admin:audit',
    'admin:backup',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isTeacherOrAdmin(role: UserRole): boolean {
  return role === 'teacher' || isAdminRole(role);
}
