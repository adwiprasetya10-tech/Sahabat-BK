import { SapaBkDatabase, Student, UserAccount } from '../types';
import type { PublicDisplayStats } from '../utils/publicStatsUtils';

export interface AuthStatusResponse {
  adminConfigured: boolean;
  usingEnvAdmin: boolean;
  adminUsername: string | null;
  dummyPurged: boolean;
  userCount: number;
  sessionUser: UserAccount | null;
}

export interface AuthSuccessResponse {
  token: string;
  user: UserAccount;
}

let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
}

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extra || {}),
  };
  if (inMemoryBearerToken) {
    headers.Authorization = `Bearer ${inMemoryBearerToken}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status}).`);
  }
  return data;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status', {
    headers: inMemoryBearerToken
      ? { Authorization: `Bearer ${inMemoryBearerToken}` }
      : undefined,
  });
  return parseJsonOrThrow<AuthStatusResponse>(res);
}

export async function setupAdminAccount(payload: {
  username: string;
  name: string;
  email: string;
  password: string;
}): Promise<AuthSuccessResponse> {
  const res = await fetch('/api/auth/setup-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<AuthSuccessResponse>(res);
}

export async function loginWithServer(
  identifier: string,
  password: string
): Promise<AuthSuccessResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  return parseJsonOrThrow<AuthSuccessResponse>(res);
}

export async function logoutFromServer(): Promise<void> {
  if (!inMemoryBearerToken) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    });
  } finally {
    inMemoryBearerToken = null;
  }
}

export async function changeAdminCredentials(payload: {
  currentPassword: string;
  newUsername?: string;
  newName?: string;
  newEmail?: string;
  newPassword?: string;
}): Promise<{ ok: boolean; token: string; user: UserAccount }> {
  const res = await fetch('/api/auth/change-admin-password', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ ok: boolean; token: string; user: UserAccount }>(res);
}

function toStudentCredentialPayloads(students: Student[]) {
  return students.map((s) => ({
    id: s.id,
    nis: s.nis,
    nisn: s.nisn,
    nama: s.nama,
    email: s.email,
    kelas: s.kelas,
    status: s.status,
    isSekretaris: s.isSekretaris,
  }));
}

export async function syncUsersToServer(
  users: UserAccount[],
  markDummyPurged = false,
  students?: Student[]
): Promise<{ ok: boolean; count: number }> {
  if (!inMemoryBearerToken) return { ok: false, count: 0 };
  const res = await fetch('/api/users/sync', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      users,
      markDummyPurged,
      ...(students ? { students: toStudentCredentialPayloads(students) } : {}),
    }),
  });
  return parseJsonOrThrow<{ ok: boolean; count: number }>(res);
}

export async function activateStudentAccountsOnServer(
  students: Student[]
): Promise<{ ok: boolean; activatedCount: number; totalUsers: number }> {
  if (!inMemoryBearerToken) {
    return { ok: false, activatedCount: 0, totalUsers: 0 };
  }
  const res = await fetch('/api/users/activate-students', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      students: toStudentCredentialPayloads(students),
    }),
  });
  return parseJsonOrThrow<{
    ok: boolean;
    activatedCount: number;
    totalUsers: number;
  }>(res);
}

export async function fetchServerDatabaseState(): Promise<{
  payload: SapaBkDatabase | null;
  updatedAt: string | null;
}> {
  if (!inMemoryBearerToken) return { payload: null, updatedAt: null };
  const res = await fetch('/api/db/state', {
    headers: authHeaders(),
  });
  return parseJsonOrThrow<{
    payload: SapaBkDatabase | null;
    updatedAt: string | null;
  }>(res);
}

export async function pushServerDatabaseState(
  db: SapaBkDatabase
): Promise<{ ok: boolean }> {
  if (!inMemoryBearerToken) return { ok: false };
  const res = await fetch('/api/db/state', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ payload: db }),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || 'Gagal menyimpan data ke server.');
  }
  return { ok: true };
}

export async function deleteChatThreadOnServer(threadId: string): Promise<void> {
  if (!inMemoryBearerToken) return;
  const res = await fetch(`/api/chats/${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function deleteChatMessageOnServer(
  threadId: string,
  messageId: string
): Promise<void> {
  if (!inMemoryBearerToken) return;
  const res = await fetch(
    `/api/chats/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'DELETE',
      headers: authHeaders(),
    }
  );
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function clearChatMessagesOnServer(threadId: string): Promise<void> {
  if (!inMemoryBearerToken) return;
  const res = await fetch(`/api/chats/${encodeURIComponent(threadId)}/clear`, {
    method: 'POST',
    headers: authHeaders(),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function submitGuestbookToServer(
  entry: object
): Promise<void> {
  const res = await fetch('/api/guestbook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function fetchPublicDisplayStats(): Promise<{
  stats: PublicDisplayStats | null;
  updatedAt: string | null;
}> {
  const res = await fetch('/api/public/stats');
  return parseJsonOrThrow<{
    stats: PublicDisplayStats | null;
    updatedAt: string | null;
  }>(res);
}

export interface SchoolLocationLookupResponse {
  lat: number;
  lng: number;
  label: string;
  source: 'admin-settings' | 'nominatim';
}

export async function resolveSchoolLocationApi(params?: {
  queries?: string[];
  ignoreSaved?: boolean;
}): Promise<SchoolLocationLookupResponse> {
  const res = await fetch('/api/commute/resolve-school', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(params || {}),
  });
  return parseJsonOrThrow<SchoolLocationLookupResponse>(res);
}

export interface ServerCommuteEstimateResponse {
  distanceKm: string;
  durationMinutes: string;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  schoolLabel?: string;
  schoolSource?: 'admin-settings' | 'nominatim';
  routeSource: 'osrm-route' | 'coords';
}

export async function estimateCommuteApi(payload: {
  homeLat?: number | string;
  homeLng?: number | string;
  homeAddress?: string;
  schoolLat?: number | string;
  schoolLng?: number | string;
  schoolQueries?: string[];
  mode: string;
}): Promise<ServerCommuteEstimateResponse> {
  const res = await fetch('/api/commute/estimate', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<ServerCommuteEstimateResponse>(res);
}

