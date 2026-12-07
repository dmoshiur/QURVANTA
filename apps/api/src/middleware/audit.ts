import crypto from 'node:crypto';
import type { Request } from 'express';
import type { AuditLogEntity, UserRole } from '@qurvanta/shared';
import { getStore } from '../db/index.js';

export async function recordAuditLog(params: {
  req?: Request;
  actorId?: string;
  actorEmail?: string;
  actorRole?: UserRole | 'system';
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const store = getStore();
    const now = new Date().toISOString();
    const ip =
      params.req?.headers['cf-connecting-ip']?.toString() ||
      params.req?.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
      params.req?.ip ||
      undefined;

    await store.upsert<AuditLogEntity>('auditLogs', {
      id: `aud-${crypto.randomUUID()}`,
      actorId: params.actorId || params.req?.user?.id || 'system',
      actorEmail: params.actorEmail || params.req?.user?.email || 'system',
      actorRole: params.actorRole || params.req?.user?.role || 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary,
      metadata: params.metadata,
      ipAddress: ip,
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // Do not interrupt primary action if audit write temporarily fails
  }
}
