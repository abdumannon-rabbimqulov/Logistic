import { api } from './client';

export type Audience = 'all' | 'sender' | 'driver' | 'user';
export interface NotificationItem { id: number; text: string; created_at: string; read_at: string | null }
export interface AnnouncementHistory {
  id: number; audience: Audience; target_user_id: number | null; text: string; created_at: string;
  total: number; read: number; queued: number; sending: number; sent: number; failed: number; unknown: number;
}
export const getNotifications = (beforeId?: number) =>
  api.get<NotificationItem[]>(`/notifications?limit=30${beforeId ? `&before_id=${beforeId}` : ''}`);
export const getNotificationUnread = () => api.get<{ count: number }>('/notifications/unread');
export const markNotificationRead = (id: number) => api.post<{ok: boolean}>(`/notifications/${id}/read`, {});
export const markAllNotificationsRead = () => api.post<{ok: boolean}>('/notifications/read-all', {});
export const getAudienceCount = (audience: Audience, id?: number) =>
  api.get<{count: number}>(`/system/notifications/audience?audience=${audience}${id ? `&target_user_id=${id}` : ''}`);
export const sendAnnouncement = (body: {request_key: string; audience: Audience; target_user_id?: number; text: string}) =>
  api.post<{id: number; recipients: number}>('/system/notifications', body);
export const getAnnouncementHistory = (beforeId?: number) =>
  api.get<AnnouncementHistory[]>(`/system/notifications?limit=30${beforeId ? `&before_id=${beforeId}` : ''}`);
