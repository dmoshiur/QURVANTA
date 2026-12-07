import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type Permission, type UserRole } from '@qurvanta/shared';
import { ApiError } from '../utils/errors.js';

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }
    if (!allowed.includes(req.user.role)) {
      return next(
        ApiError.forbidden(`Access denied. Required role: ${allowed.join(' or ')}.`),
      );
    }
    next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }
    if (!hasPermission(req.user.role, permission)) {
      return next(ApiError.forbidden(`Missing required permission: ${permission}`));
    }
    next();
  };
}
