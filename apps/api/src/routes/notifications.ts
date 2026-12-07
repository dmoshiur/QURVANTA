import { Router } from 'express';
import type { NotificationEntity } from '@qurvanta/shared';
import { getStore } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const notifications = await store.list<NotificationEntity>('notifications', {
      filters: [{ field: 'userId', op: '==', value: req.user!.id }],
      orderBy: { field: 'createdAt', direction: 'desc' },
      limit: 50,
    });
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  }),
);

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const n = await store.getById<NotificationEntity>('notifications', String(req.params.id));
    if (!n || n.userId !== req.user!.id) throw ApiError.notFound('Notification not found');
    const updated = await store.update<NotificationEntity>('notifications', n.id, {
      read: true,
      readAt: new Date().toISOString(),
    });
    res.json({ notification: updated });
  }),
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const store = getStore();
    const list = await store.list<NotificationEntity>('notifications', {
      filters: [
        { field: 'userId', op: '==', value: req.user!.id },
        { field: 'read', op: '==', value: false },
      ],
    });
    const now = new Date().toISOString();
    for (const n of list) {
      await store.update<NotificationEntity>('notifications', n.id, { read: true, readAt: now });
    }
    res.json({ markedRead: list.length });
  }),
);
