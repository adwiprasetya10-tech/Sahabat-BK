import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { promisify } from 'node:util';
import { GoogleGenAI, Type } from '@google/genai';
import { buildPublicDisplayStats } from './src/utils/publicStatsUtils.ts';
import {
  buildSchoolSearchQueries,
  estimateMinutesFromDistance,
  estimateModeMinutesWithOsrmDriving,
  formatDistanceKm,
  getModeProfile,
  haversineDistanceKm,
  parseLatLngPair,
} from './src/utils/commuteCalculator.ts';
import type { SapaBkDatabase } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_AI_MODEL = 'gemini-4-hydrogen';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_STORE_PATH = path.resolve(DATA_DIR, 'server-auth.json');
const DB_STORE_PATH = path.resolve(DATA_DIR, 'server-db.json');

type Role = 'admin' | 'guru_bk' | 'sekretaris' | 'siswa';

interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  email: string;
  nipOrNis: string;
  status: 'Aktif' | 'Nonaktif';
  linkedId?: string;
  kelas?: string;
  assignedClasses?: string[];
}

interface StoredAdminRecord {
  id: string;
  username: string;
  name: string;
  email: string;
  nipOrNis: string;
  passwordHash: string;
  updatedAt: string;
}

interface StoredUserCredential {
  id: string;
  username: string;
  name: string;
  role: Exclude<Role, 'admin'>;
  email: string;
  nipOrNis: string;
  status: 'Aktif' | 'Nonaktif';
  linkedId?: string;
  kelas?: string;
  assignedClasses?: string[];
  passwordHash: string;
  updatedAt: string;
}

interface ServerAuthStore {
  admin: StoredAdminRecord | null;
  users: StoredUserCredential[];
  dummyPurged?: boolean;
  officialCounselorsSeeded?: boolean;
  officialCounselorsDbSeeded?: boolean;
}

const OFFICIAL_GURU_BK_ACCOUNTS: Array<{
  nip: string;
  nama: string;
  pendidikan: string;
}> = [
  { nip: '196810011995122002', nama: 'Dra. Ida Sulistyani', pendidikan: 'S1 Bimbingan dan Konseling' },
  { nip: '198203172010011020', nama: 'Daviq Prasetian, S.Pd', pendidikan: 'S1 Pendidikan (S.Pd)' },
  { nip: '198210312009032006', nama: 'Hanum Salimah, S.Pd', pendidikan: 'S1 Pendidikan (S.Pd)' },
  { nip: '198105012022212022', nama: 'Palupi Etikawati, S.Pd', pendidikan: 'S1 Pendidikan (S.Pd)' },
  { nip: '198406262022212021', nama: 'Yunita Anggraini, S.Psi', pendidikan: 'S1 Psikologi (S.Psi)' },
  { nip: '198711142025211020', nama: 'Harjito Tri Khamdhani, S.Pd.', pendidikan: 'S1 Pendidikan (S.Pd)' },
  { nip: '199105102025211035', nama: 'Aditya Dwi Prasetya, S.Pd.', pendidikan: 'S1 Pendidikan (S.Pd)' },
];

const SERVER_AVATAR_PALETTE = [
  '#0f766e',
  '#0369a1',
  '#1d4ed8',
  '#047857',
  '#b45309',
  '#4338ca',
  '#be123c',
  '#7c3aed',
];

function makeServerInitialsAvatar(name: string): string {
  const clean = (name || 'BK').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const initials = ((parts[0]?.[0] || '') + (parts[1]?.[0] || '') || clean.slice(0, 2) || 'BK').toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) | 0;
  }
  const fill = SERVER_AVATAR_PALETTE[Math.abs(hash) % SERVER_AVATAR_PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${fill}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="44" font-weight="600">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface TokenPayload {
  user: SessionUser;
  jti: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  sessionUser?: SessionUser;
  tokenId?: string;
}

const revokedTokenIds = new Set<string>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function assertInsideDataDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid server storage path');
  }
  return resolved;
}

function readJsonStore<T>(filePath: string, fallback: T): T {
  try {
    const safePath = assertInsideDataDir(filePath);
    if (!fs.existsSync(safePath)) return fallback;
    const raw = fs.readFileSync(safePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStore(filePath: string, data: unknown): void {
  ensureDataDir();
  const safePath = assertInsideDataDir(filePath);
  const tmpPath = assertInsideDataDir(`${filePath}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, safePath);
}

const scryptAsync = promisify(crypto.scrypt);

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function hashPasswordAsync(plain: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(plain, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

function verifyPasswordHash(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(plain, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

async function verifyPasswordHashAsync(plain: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = (await scryptAsync(plain, salt, 64)) as Buffer;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(user: SessionUser): string {
  const payload: TokenPayload = {
    user,
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payloadB64)
      .digest('base64url');
    if (!safeTimingEqualStrings(sigB64, expectedSig)) return null;
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!decoded || !decoded.user || !decoded.jti || typeof decoded.exp !== 'number') {
      return null;
    }
    if (Date.now() > decoded.exp) return null;
    if (revokedTokenIds.has(decoded.jti)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const tok = header.slice(7).trim();
  return tok || null;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sesi login telah berakhir atau tidak valid.' });
    return;
  }
  req.sessionUser = verified.user;
  req.tokenId = verified.jti;
  next();
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.sessionUser || req.sessionUser.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Hanya Administrator yang diizinkan.' });
    return;
  }
  next();
}

function requireStaff(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (
    !req.sessionUser ||
    (req.sessionUser.role !== 'admin' && req.sessionUser.role !== 'guru_bk')
  ) {
    res.status(403).json({ error: 'Akses ditolak. Hanya Admin atau Guru BK yang diizinkan.' });
    return;
  }
  next();
}

function getEnvAdminConfig(): {
  enabled: boolean;
  username: string;
  password: string;
  email: string;
  name: string;
} {
  const envPass = process.env.ADMIN_PASSWORD?.trim() || '';
  const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
  const envEmail = process.env.ADMIN_EMAIL?.trim() || `${envUser}@sekolah.id`;
  const envName = process.env.ADMIN_NAME?.trim() || 'Administrator Sapa BK';
  return {
    enabled: Boolean(envPass),
    username: envUser,
    password: envPass,
    email: envEmail,
    name: envName,
  };
}

function loadAuthStore(): ServerAuthStore {
  const store = readJsonStore<ServerAuthStore>(AUTH_STORE_PATH, {
    admin: null,
    users: [],
    dummyPurged: false,
    officialCounselorsSeeded: false,
  });

  if (!store.officialCounselorsSeeded) {
    const now = new Date().toISOString();
    let changed = false;
    for (const c of OFFICIAL_GURU_BK_ACCOUNTS) {
      const counselorId = `bk-${c.nip}`;
      const userId = `usr-${counselorId}`;
      const alreadyExists = store.users.some(
        (u) =>
          u.id === userId ||
          u.nipOrNis === c.nip ||
          u.username.toLowerCase() === c.nip.toLowerCase()
      );
      if (!alreadyExists) {
        store.users.push({
          id: userId,
          username: c.nip,
          name: c.nama,
          role: 'guru_bk',
          email: '',
          nipOrNis: c.nip,
          status: 'Aktif',
          linkedId: counselorId,
          assignedClasses: [],
          passwordHash: hashPassword(`bk${c.nip.slice(-4)}`),
          updatedAt: now,
        });
        changed = true;
      }
    }
    store.officialCounselorsSeeded = true;
    if (changed || fs.existsSync(AUTH_STORE_PATH)) {
      saveAuthStore(store);
    } else {
      saveAuthStore(store);
    }
  }

  return store;
}

function saveAuthStore(store: ServerAuthStore): void {
  writeJsonStore(AUTH_STORE_PATH, store);
}

interface ServerDatabaseEnvelope {
  payload: Record<string, unknown> | null;
  updatedAt: string | null;
}

function loadServerDb(): ServerDatabaseEnvelope {
  return readJsonStore<ServerDatabaseEnvelope>(DB_STORE_PATH, {
    payload: null,
    updatedAt: null,
  });
}

function saveServerDb(payload: Record<string, unknown>): ServerDatabaseEnvelope {
  const env: ServerDatabaseEnvelope = {
    payload,
    updatedAt: new Date().toISOString(),
  };
  writeJsonStore(DB_STORE_PATH, env);
  return env;
}

interface StudentAuthSource {
  id: string;
  nis: string;
  nisn: string;
  nama: string;
  email: string;
  kelas: string;
  status: string;
  isSekretaris: boolean;
}

function sanitizeServerId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || `doc_${Date.now()}`).slice(0, 128);
}

function normalizeStudentAuthSource(raw: unknown): StudentAuthSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = String(rec.id || '').trim();
  const nis = String(rec.nis || '').trim();
  const nisn = String(rec.nisn || '').trim();
  const nama = String(rec.nama || '').trim();
  if (!id || !nis) return null;
  return {
    id,
    nis,
    nisn,
    nama: nama || `Siswa ${nis}`,
    email: String(rec.email || '').trim(),
    kelas: String(rec.kelas || '').trim(),
    status: String(rec.status || 'Aktif').trim(),
    isSekretaris: Boolean(rec.isSekretaris),
  };
}

function extractFirestoreFieldValue(field: unknown): unknown {
  if (!field || typeof field !== 'object') return undefined;
  const f = field as Record<string, unknown>;
  if ('stringValue' in f) return String(f.stringValue ?? '');
  if ('integerValue' in f) return Number(f.integerValue);
  if ('doubleValue' in f) return Number(f.doubleValue);
  if ('booleanValue' in f) return Boolean(f.booleanValue);
  return undefined;
}

async function lookupStudentFromServerOrFirestore(
  rawIdentifier: string
): Promise<StudentAuthSource | null> {
  const cleanRaw = rawIdentifier.trim();
  const cleanLower = cleanRaw.toLowerCase();
  if (!cleanLower || cleanRaw.length > 160) return null;

  const env = loadServerDb();
  const serverStudents = Array.isArray(env.payload?.students)
    ? env.payload.students
    : [];
  for (const item of serverStudents) {
    const stu = normalizeStudentAuthSource(item);
    if (!stu) continue;
    if (
      stu.nis.toLowerCase() === cleanLower ||
      (stu.email && stu.email.toLowerCase() === cleanLower)
    ) {
      return stu;
    }
  }

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
    const projectId = cfg.projectId?.trim();
    const apiKey = cfg.apiKey?.trim();
    const databaseId = cfg.firestoreDatabaseId?.trim() || '(default)';
    if (!projectId || !apiKey) return null;

    const fieldPath = cleanRaw.includes('@') ? 'email' : 'nis';
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery?key=${encodeURIComponent(
      apiKey
    )}`;
    const resp = await fetch(queryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'students' }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: cleanRaw },
            },
          },
          limit: 5,
        },
      }),
    });
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown> };
    }>;
    for (const row of rows) {
      const fields = row.document?.fields;
      if (!fields) continue;
      const docName = row.document?.name || '';
      const docIdFromPath = docName.split('/').pop() || '';
      const parsed = normalizeStudentAuthSource({
        id: extractFirestoreFieldValue(fields.id) || docIdFromPath,
        nis: extractFirestoreFieldValue(fields.nis),
        nisn: extractFirestoreFieldValue(fields.nisn),
        nama: extractFirestoreFieldValue(fields.nama),
        email: extractFirestoreFieldValue(fields.email),
        kelas: extractFirestoreFieldValue(fields.kelas),
        status: extractFirestoreFieldValue(fields.status) || 'Aktif',
        isSekretaris: Boolean(extractFirestoreFieldValue(fields.isSekretaris)),
      });
      if (parsed) return parsed;
    }
  } catch {
    return null;
  }

  return null;
}

interface GuruBkAuthSource {
  id: string;
  username: string;
  name: string;
  email: string;
  nip: string;
  status: 'Aktif' | 'Nonaktif';
  linkedId: string;
  assignedClasses: string[];
}

function extractFirestoreStringArray(field: unknown): string[] {
  if (!field || typeof field !== 'object') return [];
  const f = field as { arrayValue?: { values?: Array<{ stringValue?: unknown }> } };
  const vals = f.arrayValue?.values;
  if (!Array.isArray(vals)) return [];
  return vals
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue.trim() : ''))
    .filter(Boolean);
}

async function lookupGuruBkFromServerOrFirestore(
  rawIdentifier: string
): Promise<GuruBkAuthSource | null> {
  const cleanRaw = rawIdentifier.trim();
  const cleanLower = cleanRaw.toLowerCase();
  if (!cleanLower || cleanRaw.length > 160) return null;

  const env = loadServerDb();
  const serverCounselors = Array.isArray(env.payload?.counselors)
    ? (env.payload.counselors as Array<Record<string, unknown>>)
    : [];
  for (const c of serverCounselors) {
    const nip = String(c.nip || '').trim();
    const email = String(c.email || '').trim();
    const id = String(c.id || '').trim();
    if (!id || !nip) continue;
    if (nip.toLowerCase() === cleanLower || (email && email.toLowerCase() === cleanLower)) {
      return {
        id: sanitizeServerId(`usr-${id}`),
        username: nip,
        name: String(c.nama || `Guru BK ${nip}`).trim(),
        email,
        nip,
        status: String(c.status || 'Aktif') === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
        linkedId: id,
        assignedClasses: Array.isArray(c.kelasAmpuan) ? c.kelasAmpuan.map(String) : [],
      };
    }
  }

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
    const projectId = cfg.projectId?.trim();
    const apiKey = cfg.apiKey?.trim();
    const databaseId = cfg.firestoreDatabaseId?.trim() || '(default)';
    if (!projectId || !apiKey) return null;

    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery?key=${encodeURIComponent(
      apiKey
    )}`;

    const fieldPath = cleanRaw.includes('@') ? 'email' : 'nip';
    const resp = await fetch(queryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'counselors' }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: cleanRaw },
            },
          },
          limit: 5,
        },
      }),
    });
    if (resp.ok) {
      const rows = (await resp.json()) as Array<{
        document?: { name?: string; fields?: Record<string, unknown> };
      }>;
      for (const row of rows) {
        const fields = row.document?.fields;
        if (!fields) continue;
        const docName = row.document?.name || '';
        const docIdFromPath = docName.split('/').pop() || '';
        const id = String(extractFirestoreFieldValue(fields.id) || docIdFromPath).trim();
        const nip = String(extractFirestoreFieldValue(fields.nip) || '').trim();
        if (!id || !nip) continue;
        return {
          id: sanitizeServerId(`usr-${id}`),
          username: nip,
          name: String(extractFirestoreFieldValue(fields.nama) || `Guru BK ${nip}`).trim(),
          email: String(extractFirestoreFieldValue(fields.email) || '').trim(),
          nip,
          status:
            String(extractFirestoreFieldValue(fields.status) || 'Aktif') === 'Nonaktif'
              ? 'Nonaktif'
              : 'Aktif',
          linkedId: id,
          assignedClasses: extractFirestoreStringArray(fields.kelasAmpuan),
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

function sanitizeDbForStorage(raw: Record<string, unknown>): Record<string, unknown> {
  const users = Array.isArray(raw.users) ? raw.users : [];
  const sanitizedUsers = users
    .filter((u) => {
      const rec = u as Record<string, unknown>;
      return rec && rec.role !== 'admin';
    })
    .map((u) => {
      const rec = u as Record<string, unknown>;
      return {
        ...rec,
        password: '[PROTECTED]',
      };
    });
  return {
    ...raw,
    users: sanitizedUsers,
  };
}

function isPrivateOrRestrictedIp(ip: string): boolean {
  const cleanIp = ip.toLowerCase().trim();
  if (cleanIp.startsWith('::ffff:')) {
    return isPrivateOrRestrictedIp(cleanIp.slice(7));
  }
  const version = net.isIP(cleanIp);
  if (version === 4) {
    const parts = cleanIp.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    if (cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(cleanIp)) return true;
    if (cleanIp.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL gambar tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Hanya URL dengan protokol HTTPS yang diizinkan.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Host internal atau localhost tidak diizinkan.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrRestrictedIp(host)) {
      throw new Error('Alamat IP privat tidak diizinkan.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Host gambar tidak dapat diresolve.');
  }
  for (const rec of records) {
    if (isPrivateOrRestrictedIp(rec.address)) {
      throw new Error('Host mengarah ke jaringan privat yang tidak diizinkan.');
    }
  }
  return parsed;
}

async function fetchPublicImageWithRedirects(
  initialUrl: string,
  maxRedirects = 4
): Promise<{ contentType: string; buffer: Buffer }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeUrl = await assertSafePublicHttpsUrl(currentUrl);
    const upstream = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.8',
        'User-Agent': 'SapaBK-ImageFetcher/1.0',
      },
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location) {
        throw new Error('Redirect gambar tidak memiliki lokasi tujuan.');
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!upstream.ok) {
      throw new Error(`Gagal memuat gambar (${upstream.status}).`);
    }

    const rawType = (upstream.headers.get('content-type') || '').toLowerCase();
    const contentType = rawType.split(';')[0].trim();
    if (!contentType.startsWith('image/')) {
      throw new Error('Tautan bukan berkas gambar langsung atau belum dibuka akses publiknya.');
    }

    const declaredLength = Number(upstream.headers.get('content-length') || '0');
    if (declaredLength > MAX_IMAGE_BYTES) {
      throw new Error('Ukuran gambar melebihi batas maksimum 5 MB.');
    }

    const reader = upstream.body?.getReader();
    if (!reader) {
      const arr = Buffer.from(await upstream.arrayBuffer());
      if (arr.byteLength > MAX_IMAGE_BYTES) {
        throw new Error('Ukuran gambar melebihi batas maksimum 5 MB.');
      }
      return { contentType, buffer: arr };
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_IMAGE_BYTES) {
          void reader.cancel();
          throw new Error('Ukuran gambar melebihi batas maksimum 5 MB.');
        }
        chunks.push(Buffer.from(value));
      }
    }
    return { contentType, buffer: Buffer.concat(chunks) };
  }

  throw new Error('Terlalu banyak pengalihan (redirect) saat mengambil gambar.');
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Akses Gemini API ditolak atau API key belum valid. Periksa GEMINI_API_KEY di Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Kuota permintaan AI sementara penuh. Silakan coba beberapa saat lagi.',
    };
  }
  return {
    status: 500,
    message: `Gagal menghasilkan teks dengan AI: ${msg}`,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const envAdmin = getEnvAdminConfig();
    const store = loadAuthStore();
    res.json({
      ok: true,
      fullstack: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      adminConfigured: envAdmin.enabled || Boolean(store.admin),
    });
  });

  // 1. Auth Status & Current Session
  app.get('/api/auth/status', (req: Request, res: Response) => {
    const envAdmin = getEnvAdminConfig();
    const store = loadAuthStore();
    const token = extractBearerToken(req);
    const verified = token ? verifySessionToken(token) : null;

    res.json({
      adminConfigured: envAdmin.enabled || Boolean(store.admin),
      usingEnvAdmin: envAdmin.enabled,
      adminUsername: envAdmin.enabled
        ? envAdmin.username
        : store.admin?.username || null,
      dummyPurged: Boolean(store.dummyPurged),
      userCount: store.users.length,
      sessionUser: verified?.user || null,
    });
  });

  // 2. One-Time First-Run Dedicated Admin Claim Route
  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const envAdmin = getEnvAdminConfig();
    if (envAdmin.enabled) {
      res.status(409).json({
        error:
          'Akun admin sudah dikelola melalui variabel lingkungan server (ADMIN_USERNAME / ADMIN_PASSWORD).',
      });
      return;
    }

    const store = loadAuthStore();
    if (store.admin) {
      res.status(409).json({
        error:
          'Akun Administrator khusus sudah diaktivasi sebelumnya. Silakan masuk menggunakan username dan kata sandi Admin Anda.',
      });
      return;
    }

    const body = (req.body || {}) as {
      username?: unknown;
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };
    const username = String(body.username || '').trim();
    const name = String(body.name || '').trim() || 'Administrator Sapa BK';
    const email = String(body.email || '').trim() || `${username}@sekolah.id`;
    const password = String(body.password || '');

    if (username.length < 3 || username.length > 64 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
      res.status(400).json({
        error:
          'Username Admin minimal 3 karakter dan hanya boleh menggunakan huruf, angka, titik, garis bawah, atau tanda hubung.',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'Kata sandi Admin khusus minimal 8 karakter.',
      });
      return;
    }

    const adminRecord: StoredAdminRecord = {
      id: 'usr-admin-primary',
      username,
      name,
      email,
      nipOrNis: 'ADM-001',
      passwordHash: hashPassword(password),
      updatedAt: new Date().toISOString(),
    };

    store.admin = adminRecord;
    saveAuthStore(store);

    const sessionUser: SessionUser = {
      id: adminRecord.id,
      username: adminRecord.username,
      name: adminRecord.name,
      role: 'admin',
      email: adminRecord.email,
      nipOrNis: adminRecord.nipOrNis,
      status: 'Aktif',
    };
    const token = signSessionToken(sessionUser);
    res.status(201).json({ token, user: sessionUser });
  });

  // 3. Server-Verified Login (Admin + Registered Guru BK / Sekretaris / Siswa)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      identifier?: unknown;
      password?: unknown;
    };
    const rawIdentifier = String(body.identifier || '').trim();
    const identifier = rawIdentifier.toLowerCase();
    const password = String(body.password || '').trim();

    if (!identifier || !password) {
      res.status(400).json({ error: 'ID login dan kata sandi wajib diisi.' });
      return;
    }

    const envAdmin = getEnvAdminConfig();
    const store = loadAuthStore();

    // Check dedicated Admin account first (env takes strict precedence)
    if (envAdmin.enabled) {
      const matchesEnvId =
        identifier === envAdmin.username.toLowerCase() ||
        identifier === envAdmin.email.toLowerCase();
      if (matchesEnvId) {
        if (!safeTimingEqualStrings(String(body.password || ''), envAdmin.password)) {
          res.status(401).json({ error: 'Kata sandi Administrator tidak sesuai.' });
          return;
        }
        const sessionUser: SessionUser = {
          id: 'usr-admin-primary',
          username: envAdmin.username,
          name: envAdmin.name,
          role: 'admin',
          email: envAdmin.email,
          nipOrNis: 'ADM-001',
          status: 'Aktif',
        };
        res.json({ token: signSessionToken(sessionUser), user: sessionUser });
        return;
      }
    } else if (store.admin) {
      const matchesStoredAdminId =
        identifier === store.admin.username.toLowerCase() ||
        identifier === store.admin.email.toLowerCase() ||
        identifier === store.admin.nipOrNis.toLowerCase();
      if (matchesStoredAdminId) {
        if (!(await verifyPasswordHashAsync(String(body.password || ''), store.admin.passwordHash))) {
          res.status(401).json({ error: 'Kata sandi Administrator tidak sesuai.' });
          return;
        }
        const sessionUser: SessionUser = {
          id: store.admin.id,
          username: store.admin.username,
          name: store.admin.name,
          role: 'admin',
          email: store.admin.email,
          nipOrNis: store.admin.nipOrNis,
          status: 'Aktif',
        };
        res.json({ token: signSessionToken(sessionUser), user: sessionUser });
        return;
      }
    }

    // Check registered non-admin accounts stored as scrypt hashes on server
    let matchedUser = store.users.find(
      (u) =>
        u.username.toLowerCase() === identifier ||
        u.email.toLowerCase() === identifier ||
        u.nipOrNis.toLowerCase() === identifier
    );

    if (matchedUser) {
      if (matchedUser.status !== 'Aktif') {
        res.status(403).json({
          error: 'Akun Anda saat ini dinonaktifkan. Hubungi Administrator Sapa BK.',
        });
        return;
      }
      const verified = await verifyPasswordHashAsync(password, matchedUser.passwordHash);
      if (!verified) {
        // For student accounts, heal/sync against authoritative student NISN if student is active
        if (matchedUser.role === 'siswa' || matchedUser.role === 'sekretaris') {
          const authoritativeStudent = await lookupStudentFromServerOrFirestore(rawIdentifier);
          if (
            authoritativeStudent &&
            authoritativeStudent.status === 'Aktif' &&
            authoritativeStudent.nisn &&
            safeTimingEqualStrings(password, authoritativeStudent.nisn)
          ) {
            matchedUser.username = authoritativeStudent.nis;
            matchedUser.nipOrNis = authoritativeStudent.nis;
            matchedUser.name = authoritativeStudent.nama;
            matchedUser.email = authoritativeStudent.email || matchedUser.email;
            matchedUser.kelas = authoritativeStudent.kelas || matchedUser.kelas;
            matchedUser.role = authoritativeStudent.isSekretaris ? 'sekretaris' : 'siswa';
            matchedUser.linkedId = authoritativeStudent.id;
            matchedUser.passwordHash = await hashPasswordAsync(authoritativeStudent.nisn);
            matchedUser.updatedAt = new Date().toISOString();
            saveAuthStore(store);
          } else {
            res.status(401).json({ error: 'Kata sandi / NISN tidak sesuai.' });
            return;
          }
        } else {
          res.status(401).json({ error: 'Kata sandi tidak sesuai.' });
          return;
        }
      }
    } else {
      // Auto-activate / verify student account by NIS + NISN, or Guru BK from server DB / Firestore
      const stu = await lookupStudentFromServerOrFirestore(rawIdentifier);
      if (stu) {
        if (stu.status !== 'Aktif') {
          res.status(403).json({
            error: `Akun siswa berstatus ${stu.status}. Hubungi Administrator Sapa BK.`,
          });
          return;
        }
        if (!stu.nisn || !safeTimingEqualStrings(password, stu.nisn)) {
          res.status(401).json({ error: 'Kata sandi / NISN tidak sesuai.' });
          return;
        }

        const newCredential: StoredUserCredential = {
          id: sanitizeServerId(`usr-${stu.id}`),
          username: stu.nis,
          name: stu.nama,
          role: stu.isSekretaris ? 'sekretaris' : 'siswa',
          email: stu.email,
          nipOrNis: stu.nis,
          status: 'Aktif',
          linkedId: stu.id,
          kelas: stu.kelas,
          passwordHash: await hashPasswordAsync(stu.nisn),
          updatedAt: new Date().toISOString(),
        };
        store.users.push(newCredential);
        saveAuthStore(store);
        matchedUser = newCredential;
      } else {
        const bk = await lookupGuruBkFromServerOrFirestore(rawIdentifier);
        if (!bk) {
          res.status(401).json({
            error:
              'Akun tidak ditemukan atau kata sandi tidak sesuai. Pastikan akun telah terdaftar di sistem.',
          });
          return;
        }
        if (bk.status !== 'Aktif') {
          res.status(403).json({
            error: 'Akun Guru BK saat ini dinonaktifkan. Hubungi Administrator Sapa BK.',
          });
          return;
        }
        const expectedDefaultPass = `bk${bk.nip.slice(-4) || '1234'}`;
        if (!safeTimingEqualStrings(password, expectedDefaultPass)) {
          res.status(401).json({ error: 'Kata sandi tidak sesuai.' });
          return;
        }
        const newBkCred: StoredUserCredential = {
          id: bk.id,
          username: bk.username,
          name: bk.name,
          role: 'guru_bk',
          email: bk.email,
          nipOrNis: bk.nip,
          status: 'Aktif',
          linkedId: bk.linkedId,
          assignedClasses: bk.assignedClasses,
          passwordHash: await hashPasswordAsync(expectedDefaultPass),
          updatedAt: new Date().toISOString(),
        };
        store.users.push(newBkCred);
        saveAuthStore(store);
        matchedUser = newBkCred;
      }
    }

    const sessionUser: SessionUser = {
      id: matchedUser.id,
      username: matchedUser.username,
      name: matchedUser.name,
      role: matchedUser.role,
      email: matchedUser.email,
      nipOrNis: matchedUser.nipOrNis,
      status: matchedUser.status,
      linkedId: matchedUser.linkedId,
      kelas: matchedUser.kelas,
      assignedClasses: matchedUser.assignedClasses,
    };
    res.json({ token: signSessionToken(sessionUser), user: sessionUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.sessionUser });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified?.jti) {
        revokedTokenIds.add(verified.jti);
      }
    }
    res.json({ ok: true });
  });

  // Update Admin Username / Password on server
  app.post(
    '/api/auth/change-admin-password',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const envAdmin = getEnvAdminConfig();
      if (envAdmin.enabled) {
        res.status(400).json({
          error:
            'Kredensial Admin sedang dikelola lewat Environment Secrets (ADMIN_PASSWORD). Ubah langsung melalui pengaturan Secrets.',
        });
        return;
      }

      const body = (req.body || {}) as {
        currentPassword?: unknown;
        newUsername?: unknown;
        newName?: unknown;
        newEmail?: unknown;
        newPassword?: unknown;
      };
      const store = loadAuthStore();
      if (!store.admin) {
        res.status(404).json({ error: 'Akun admin belum ditemukan.' });
        return;
      }

      const currentPassword = String(body.currentPassword || '');
      if (!verifyPasswordHash(currentPassword, store.admin.passwordHash)) {
        res.status(401).json({ error: 'Kata sandi Admin saat ini tidak sesuai.' });
        return;
      }

      const nextUsername = String(body.newUsername || store.admin.username).trim();
      const nextName = String(body.newName || store.admin.name).trim();
      const nextEmail = String(body.newEmail || store.admin.email).trim();
      const nextPassword = String(body.newPassword || '');

      if (nextUsername.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(nextUsername)) {
        res.status(400).json({ error: 'Format username baru tidak valid.' });
        return;
      }
      if (nextPassword && nextPassword.length < 8) {
        res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
        return;
      }

      store.admin = {
        ...store.admin,
        username: nextUsername,
        name: nextName || store.admin.name,
        email: nextEmail || store.admin.email,
        passwordHash: nextPassword
          ? hashPassword(nextPassword)
          : store.admin.passwordHash,
        updatedAt: new Date().toISOString(),
      };
      saveAuthStore(store);

      const updatedSessionUser: SessionUser = {
        id: store.admin.id,
        username: store.admin.username,
        name: store.admin.name,
        role: 'admin',
        email: store.admin.email,
        nipOrNis: store.admin.nipOrNis,
        status: 'Aktif',
      };
      res.json({
        ok: true,
        token: signSessionToken(updatedSessionUser),
        user: updatedSessionUser,
      });
    }
  );

  // Sync non-admin user credentials & metadata to server (Admin only)
  app.post(
    '/api/users/sync',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as {
        users?: Array<{
          id: string;
          username: string;
          password?: string;
          name: string;
          role: Role;
          email: string;
          nipOrNis: string;
          status: 'Aktif' | 'Nonaktif';
          linkedId?: string;
          kelas?: string;
          assignedClasses?: string[];
        }>;
        students?: unknown[];
        markDummyPurged?: boolean;
      };

      const incomingUsers = Array.isArray(body.users) ? body.users : [];
      const store = loadAuthStore();
      const existingById = new Map(store.users.map((u) => [u.id, u]));
      const now = new Date().toISOString();

      const studentById = new Map<string, StudentAuthSource>();
      const studentByNis = new Map<string, StudentAuthSource>();
      const serverStudents = Array.isArray(body.students)
        ? body.students
        : Array.isArray(loadServerDb().payload?.students)
        ? (loadServerDb().payload!.students as unknown[])
        : [];
      for (const rawStu of serverStudents) {
        const stu = normalizeStudentAuthSource(rawStu);
        if (!stu) continue;
        studentById.set(stu.id, stu);
        studentByNis.set(stu.nis.toLowerCase(), stu);
      }

      const nextStoredUsers: StoredUserCredential[] = [];
      for (const u of incomingUsers) {
        if (!u || !u.id || u.role === 'admin') continue;
        const prev = existingById.get(u.id);
        const rawPass = typeof u.password === 'string' ? u.password.trim() : '';
        const hasRealNewPassword =
          rawPass.length > 0 &&
          rawPass !== '[PROTECTED]' &&
          rawPass !== '[HASHED_ON_SERVER]';

        const matchedStu =
          (u.linkedId ? studentById.get(u.linkedId) : undefined) ||
          (u.nipOrNis ? studentByNis.get(u.nipOrNis.toLowerCase()) : undefined);

        let passwordHash: string;
        if (hasRealNewPassword) {
          passwordHash = await hashPasswordAsync(rawPass);
        } else if (prev?.passwordHash) {
          passwordHash = prev.passwordHash;
        } else if (
          (u.role === 'siswa' || u.role === 'sekretaris') &&
          matchedStu?.nisn
        ) {
          passwordHash = await hashPasswordAsync(matchedStu.nisn);
        } else if (u.role === 'guru_bk' && u.nipOrNis) {
          passwordHash = await hashPasswordAsync(`bk${u.nipOrNis.slice(-4)}`);
        } else {
          passwordHash = await hashPasswordAsync(u.nipOrNis || crypto.randomUUID());
        }

        nextStoredUsers.push({
          id: String(u.id),
          username: String(u.username || u.nipOrNis || u.id),
          name: String(u.name || 'Pengguna'),
          role: u.role as Exclude<Role, 'admin'>,
          email: String(u.email || ''),
          nipOrNis: String(u.nipOrNis || ''),
          status: u.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
          ...(u.linkedId ? { linkedId: String(u.linkedId) } : {}),
          ...(u.kelas ? { kelas: String(u.kelas) } : {}),
          ...(Array.isArray(u.assignedClasses)
            ? { assignedClasses: u.assignedClasses.map(String) }
            : {}),
          passwordHash,
          updatedAt: now,
        });
      }

      store.users = nextStoredUsers;
      if (body.markDummyPurged) {
        store.dummyPurged = true;
      }
      saveAuthStore(store);
      res.json({ ok: true, count: nextStoredUsers.length });
    }
  );

  // Activate / Sync Student Accounts with Username = NIS and Password = NISN (Admin only)
  app.post(
    '/api/users/activate-students',
    requireAuth,
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as { students?: unknown[] };
      const rawStudents = Array.isArray(body.students)
        ? body.students
        : Array.isArray(loadServerDb().payload?.students)
        ? (loadServerDb().payload!.students as unknown[])
        : [];

      const store = loadAuthStore();
      const now = new Date().toISOString();
      let activatedCount = 0;

      for (const raw of rawStudents) {
        const stu = normalizeStudentAuthSource(raw);
        if (!stu || !stu.nis || !stu.nisn || stu.status !== 'Aktif') continue;

        const targetUserId = sanitizeServerId(`usr-${stu.id}`);
        const existingIdx = store.users.findIndex(
          (u) =>
            u.linkedId === stu.id ||
            u.id === targetUserId ||
            u.nipOrNis.toLowerCase() === stu.nis.toLowerCase() ||
            u.username.toLowerCase() === stu.nis.toLowerCase()
        );

        const prev = existingIdx >= 0 ? store.users[existingIdx] : undefined;
        const alreadyMatches =
          prev && (await verifyPasswordHashAsync(stu.nisn, prev.passwordHash));
        const passwordHash = alreadyMatches
          ? prev.passwordHash
          : await hashPasswordAsync(stu.nisn);

        const nextCred: StoredUserCredential = {
          id: prev?.id || targetUserId,
          username: stu.nis,
          name: stu.nama,
          role: stu.isSekretaris ? 'sekretaris' : 'siswa',
          email: stu.email,
          nipOrNis: stu.nis,
          status: 'Aktif',
          linkedId: stu.id,
          kelas: stu.kelas,
          passwordHash,
          updatedAt: now,
        };

        if (existingIdx >= 0) {
          store.users[existingIdx] = nextCred;
        } else {
          store.users.push(nextCred);
        }
        activatedCount++;
      }

      saveAuthStore(store);
      res.json({ ok: true, activatedCount, totalUsers: store.users.length });
    }
  );

  // Fullstack Database Persistence Endpoints
  app.get('/api/db/state', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    let env = loadServerDb();
    const store = loadAuthStore();

    if (env.payload && !store.officialCounselorsDbSeeded) {
      const counselors = Array.isArray(env.payload.counselors)
        ? ([...env.payload.counselors] as Array<Record<string, unknown>>)
        : [];
      const users = Array.isArray(env.payload.users)
        ? ([...env.payload.users] as Array<Record<string, unknown>>)
        : [];
      let changed = false;

      const counselorByNip = new Map<string, Record<string, unknown>>();
      for (const c of counselors) {
        if (typeof c.nip === 'string' && c.nip) {
          counselorByNip.set(c.nip, c);
        }
      }

      for (const oc of OFFICIAL_GURU_BK_ACCOUNTS) {
        let matched = counselorByNip.get(oc.nip);
        if (!matched) {
          matched = {
            id: `bk-${oc.nip}`,
            nip: oc.nip,
            nama: oc.nama,
            email: '',
            noHp: '',
            jabatan: 'Guru Bimbingan & Konseling',
            pendidikan: oc.pendidikan,
            foto: makeServerInitialsAvatar(oc.nama),
            kelasAmpuan: [],
            status: 'Aktif',
          };
          counselors.push(matched);
          counselorByNip.set(oc.nip, matched);
          changed = true;
        }

        const linkedId = String(matched.id || `bk-${oc.nip}`);
        const userId = `usr-${linkedId}`;
        const hasUser = users.some(
          (u) =>
            u.id === userId ||
            u.linkedId === linkedId ||
            u.nipOrNis === oc.nip ||
            String(u.username || '').toLowerCase() === oc.nip.toLowerCase()
        );
        if (!hasUser) {
          users.push({
            id: userId,
            username: oc.nip,
            password: '[PROTECTED]',
            name: String(matched.nama || oc.nama),
            role: 'guru_bk',
            email: String(matched.email || ''),
            nipOrNis: oc.nip,
            status: matched.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
            linkedId,
            assignedClasses: Array.isArray(matched.kelasAmpuan) ? matched.kelasAmpuan : [],
          });
          changed = true;
        }
      }

      if (changed) {
        env = saveServerDb({
          ...env.payload,
          counselors,
          users,
          lastUpdatedAt: new Date().toISOString(),
        });
      }
      store.officialCounselorsDbSeeded = true;
      saveAuthStore(store);
    }

    res.json({ payload: env.payload, updatedAt: env.updatedAt });
  });

  app.put('/api/db/state', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { payload?: Record<string, unknown> };
    if (!body.payload || typeof body.payload !== 'object') {
      res.status(400).json({ error: 'Payload database tidak valid.' });
      return;
    }

    const sanitized = sanitizeDbForStorage(body.payload);

    // Non-admin accounts cannot silently delete chat threads or wipe messages on server
    if (req.sessionUser?.role !== 'admin') {
      const existing = loadServerDb().payload as
        | { chats?: Array<{ id: string; messages?: unknown[] }> }
        | null;
      const nextChats = Array.isArray(sanitized.chats)
        ? (sanitized.chats as Array<{ id: string; messages?: unknown[] }>)
        : [];
      if (existing?.chats && existing.chats.length > nextChats.length) {
        res.status(403).json({
          error: 'Hanya Administrator yang dapat menghapus riwayat chat konseling.',
        });
        return;
      }
    }

    const saved = saveServerDb(sanitized);
    res.json({ ok: true, updatedAt: saved.updatedAt });
  });

  // Admin-only Chat & Message Deletion Endpoints
  app.delete(
    '/api/chats/:threadId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const threadId = String(req.params.threadId || '');
      const env = loadServerDb();
      if (env.payload && Array.isArray(env.payload.chats)) {
        const chats = env.payload.chats as Array<{ id: string }>;
        env.payload.chats = chats.filter((t) => t.id !== threadId);
        saveServerDb(env.payload);
      }
      res.json({ ok: true, deletedThreadId: threadId });
    }
  );

  app.delete(
    '/api/chats/:threadId/messages/:messageId',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const threadId = String(req.params.threadId || '');
      const messageId = String(req.params.messageId || '');
      const env = loadServerDb();
      if (env.payload && Array.isArray(env.payload.chats)) {
        const chats = env.payload.chats as Array<{
          id: string;
          messages?: Array<{ id: string }>;
          updatedAt?: string;
        }>;
        env.payload.chats = chats.map((t) =>
          t.id === threadId
            ? {
                ...t,
                updatedAt: new Date().toISOString(),
                messages: Array.isArray(t.messages)
                  ? t.messages.filter((m) => m.id !== messageId)
                  : [],
              }
            : t
        );
        saveServerDb(env.payload);
      }
      res.json({ ok: true, threadId, deletedMessageId: messageId });
    }
  );

  app.post(
    '/api/chats/:threadId/clear',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const threadId = String(req.params.threadId || '');
      const env = loadServerDb();
      if (env.payload && Array.isArray(env.payload.chats)) {
        const chats = env.payload.chats as Array<{
          id: string;
          messages?: unknown[];
          updatedAt?: string;
        }>;
        env.payload.chats = chats.map((t) =>
          t.id === threadId
            ? {
                ...t,
                updatedAt: new Date().toISOString(),
                messages: [],
              }
            : t
        );
        saveServerDb(env.payload);
      }
      res.json({ ok: true, clearedThreadId: threadId });
    }
  );

  // Public Guestbook endpoint (validated input only)
  app.post('/api/guestbook', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const namaPengunjung = String(body.namaPengunjung || '').trim().slice(0, 160);
    const kategori = String(body.kategori || 'Umum').slice(0, 60);
    const noWhatsapp = String(body.noWhatsapp || '').trim().slice(0, 40);
    const pihakDitemui = String(body.pihakDitemui || '').trim().slice(0, 160);
    const uraianKepentingan = String(body.uraianKepentingan || '').trim().slice(0, 2000);
    if (!namaPengunjung || !uraianKepentingan) {
      res.status(400).json({ error: 'Nama pengunjung dan kepentingan wajib diisi.' });
      return;
    }
    const entry = {
      id: `gb-${Date.now()}`,
      timestamp: new Date().toISOString(),
      namaPengunjung,
      kategori,
      namaSiswaTerkait: body.namaSiswaTerkait
        ? String(body.namaSiswaTerkait).slice(0, 160)
        : undefined,
      noWhatsapp,
      pihakDitemui,
      uraianKepentingan,
      metodeCheckIn:
        body.metodeCheckIn === 'QR Check-In' ? 'QR Check-In' : 'Formulir Web',
    };
    const env = loadServerDb();
    if (env.payload) {
      const prevGuestbook = Array.isArray(env.payload.guestbook)
        ? env.payload.guestbook
        : [];
      env.payload.guestbook = [entry, ...prevGuestbook];
      saveServerDb(env.payload);
    }
    res.status(201).json({ ok: true, entry });
  });

  // Public anonymized statistics endpoint (no PII exposed)
  app.get('/api/public/stats', (_req: Request, res: Response) => {
    const env = loadServerDb();
    if (!env.payload) {
      res.json({ stats: null, updatedAt: null });
      return;
    }
    const stats = buildPublicDisplayStats(
      env.payload as unknown as Partial<SapaBkDatabase>
    );
    res.json({ stats, updatedAt: env.updatedAt });
  });

  const geocodeCache = new Map<
    string,
    { lat: number; lng: number; label: string; cachedAt: number }
  >();
  const GEOCODE_CACHE_TTL_MS = 1000 * 60 * 60 * 6;

  async function geocodeNominatimCandidates(
    queries: string[],
    cityHint?: string
  ): Promise<{ lat: number; lng: number; label: string } | null> {
    const cleanCity = (cityHint || '').trim().toLowerCase();
    const cleanQueries = queries
      .map((q) => String(q || '').trim().slice(0, 180))
      .filter((q) => q.length >= 3)
      .slice(0, 6);

    for (const q of cleanQueries) {
      const cacheKey = `${cleanCity}::${q.toLowerCase()}`;
      const cached = geocodeCache.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < GEOCODE_CACHE_TTL_MS) {
        return { lat: cached.lat, lng: cached.lng, label: cached.label };
      }

      try {
        const searchUrl = new URL('https://nominatim.openstreetmap.org/search');
        searchUrl.searchParams.set('q', q);
        searchUrl.searchParams.set('format', 'json');
        searchUrl.searchParams.set('limit', '5');
        searchUrl.searchParams.set('countrycodes', 'id');

        const resp = await fetch(searchUrl.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'SapaBK-CommuteResolver/1.0',
          },
          signal: AbortSignal.timeout(5500),
        });
        if (!resp.ok) continue;

        const rows = (await resp.json()) as Array<{
          lat?: string;
          lon?: string;
          name?: string;
          display_name?: string;
          type?: string;
          class?: string;
        }>;
        if (!Array.isArray(rows) || rows.length === 0) continue;

        const scored = rows
          .map((row) => {
            const coords = parseLatLngPair(row.lat, row.lon);
            if (!coords) return null;
            const displayLower = String(row.display_name || '').toLowerCase();
            const nameLower = String(row.name || '').toLowerCase();
            if (cleanCity && !displayLower.includes(cleanCity)) {
              return null;
            }
            let score = 0;
            if (row.type === 'school' || row.class === 'amenity') score += 5;
            if (displayLower.includes('pramuka')) score += 4;
            if (nameLower.includes('sma 1') || nameLower.includes('sma negeri 1')) score += 4;
            if (nameLower.includes('gebog') && !q.toLowerCase().includes('gebog')) score -= 6;
            return {
              ...coords,
              label: String(row.display_name || row.name || q),
              score,
            };
          })
          .filter((item): item is { lat: number; lng: number; label: string; score: number } =>
            Boolean(item)
          )
          .sort((a, b) => b.score - a.score);

        if (scored.length > 0 && scored[0].score >= 0) {
          const best = {
            lat: scored[0].lat,
            lng: scored[0].lng,
            label: scored[0].label,
          };
          geocodeCache.set(cacheKey, { ...best, cachedAt: Date.now() });
          return best;
        }
      } catch {
        continue;
      }
    }

    return null;
  }

  async function resolveActiveSchoolLocation(customQueries?: string[]): Promise<{
    lat: number;
    lng: number;
    label: string;
    source: 'admin-settings' | 'nominatim';
  } | null> {
    const env = loadServerDb();
    const serverSettings =
      (env.payload?.settings as Partial<SapaBkDatabase['settings']> | undefined) || undefined;

    const adminCoords = parseLatLngPair(
      serverSettings?.schoolLat,
      serverSettings?.schoolLng
    );
    if (adminCoords) {
      return {
        ...adminCoords,
        label: 'Titik Lokasi Sekolah (Pengaturan Admin)',
        source: 'admin-settings',
      };
    }

    const queries = Array.isArray(customQueries) && customQueries.length > 0
      ? customQueries
      : buildSchoolSearchQueries(serverSettings);
    const cityHint = (serverSettings?.signCity || 'Kudus').trim() || 'Kudus';
    const geocoded = await geocodeNominatimCandidates(
      queries.length > 0 ? queries : ['SMA 1 Kudus, Kudus', 'Jalan Pramuka 41, Kudus'],
      cityHint
    );
    if (geocoded) {
      return { ...geocoded, source: 'nominatim' };
    }
    return null;
  }

  app.post(
    '/api/commute/resolve-school',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as { queries?: unknown; ignoreSaved?: unknown };
      const queries = Array.isArray(body.queries)
        ? body.queries.map((q) => String(q || '').trim()).filter(Boolean).slice(0, 6)
        : undefined;

      if (body.ignoreSaved === true) {
        const env = loadServerDb();
        const serverSettings =
          (env.payload?.settings as Partial<SapaBkDatabase['settings']> | undefined) || undefined;
        const cityHint = (serverSettings?.signCity || 'Kudus').trim() || 'Kudus';
        const resolved = await geocodeNominatimCandidates(
          queries && queries.length > 0
            ? queries
            : buildSchoolSearchQueries(serverSettings),
          cityHint
        );
        if (!resolved) {
          res.status(404).json({
            error: 'Titik lokasi sekolah belum ditemukan secara otomatis. Silakan pilih langsung di peta atau masukkan Latitude & Longitude.',
          });
          return;
        }
        res.json({ ...resolved, source: 'nominatim' });
        return;
      }

      const resolved = await resolveActiveSchoolLocation(queries);
      if (!resolved) {
        res.status(404).json({
          error: 'Titik lokasi sekolah belum diatur dan pencarian otomatis belum menemukan lokasi.',
        });
        return;
      }
      res.json(resolved);
    }
  );

  app.post(
    '/api/commute/estimate',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as {
        homeLat?: unknown;
        homeLng?: unknown;
        homeAddress?: unknown;
        schoolLat?: unknown;
        schoolLng?: unknown;
        schoolQueries?: unknown;
        mode?: unknown;
      };

      const mode = String(body.mode || '').trim();
      const profile = getModeProfile(mode);

      let origin = parseLatLngPair(
        typeof body.homeLat === 'number' || typeof body.homeLat === 'string'
          ? String(body.homeLat)
          : '',
        typeof body.homeLng === 'number' || typeof body.homeLng === 'string'
          ? String(body.homeLng)
          : ''
      );

      if (!origin) {
        const homeAddr = String(body.homeAddress || '').trim().slice(0, 200);
        if (homeAddr.length >= 4) {
          const homeGeo = await geocodeNominatimCandidates([homeAddr]);
          if (homeGeo) {
            origin = { lat: homeGeo.lat, lng: homeGeo.lng };
          }
        }
      }

      const explicitSchool = parseLatLngPair(
        typeof body.schoolLat === 'number' || typeof body.schoolLat === 'string'
          ? String(body.schoolLat)
          : '',
        typeof body.schoolLng === 'number' || typeof body.schoolLng === 'string'
          ? String(body.schoolLng)
          : ''
      );

      const schoolQueries = Array.isArray(body.schoolQueries)
        ? body.schoolQueries.map((q) => String(q || '').trim()).filter(Boolean).slice(0, 6)
        : undefined;

      const resolvedSchool = explicitSchool
        ? { ...explicitSchool, label: 'Titik Sekolah', source: 'admin-settings' as const }
        : await resolveActiveSchoolLocation(schoolQueries);

      if (!origin || !resolvedSchool) {
        res.status(422).json({
          error: !origin
            ? 'Koordinat atau alamat rumah siswa belum lengkap untuk dihitung.'
            : 'Titik koordinat sekolah belum diatur.',
          origin,
          destination: resolvedSchool,
        });
        return;
      }

      // Compute real road route distance via OSRM public routing engine
      let osrmDistanceMeters: number | null = null;
      let osrmDurationSeconds: number | null = null;
      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/${encodeURIComponent(
          profile.osrmProfile
        )}/${origin.lng.toFixed(6)},${origin.lat.toFixed(6)};${resolvedSchool.lng.toFixed(
          6
        )},${resolvedSchool.lat.toFixed(6)}?overview=false`;
        const routeRes = await fetch(osrmUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5500),
        });
        if (routeRes.ok) {
          const routeJson = (await routeRes.json()) as {
            code?: string;
            routes?: Array<{ distance?: number; duration?: number }>;
          };
          const bestRoute = routeJson.routes?.[0];
          if (
            routeJson.code === 'Ok' &&
            bestRoute &&
            typeof bestRoute.distance === 'number' &&
            bestRoute.distance > 0
          ) {
            osrmDistanceMeters = bestRoute.distance;
            if (typeof bestRoute.duration === 'number' && bestRoute.duration > 0) {
              osrmDurationSeconds = bestRoute.duration;
            }
          }
        }
      } catch {
        // Fallback smoothly to Haversine road-factor calculation below
      }

      if (osrmDistanceMeters !== null) {
        const distanceKmNumber = osrmDistanceMeters / 1000;
        const durationMinutes = mode
          ? String(
              estimateModeMinutesWithOsrmDriving(
                distanceKmNumber,
                osrmDurationSeconds,
                mode
              )
            )
          : '';

        res.json({
          distanceKm: formatDistanceKm(distanceKmNumber),
          durationMinutes,
          origin,
          destination: { lat: resolvedSchool.lat, lng: resolvedSchool.lng },
          schoolLabel: resolvedSchool.label,
          schoolSource: resolvedSchool.source,
          routeSource: 'osrm-route',
        });
        return;
      }

      const straightKm = haversineDistanceKm(origin, resolvedSchool);
      const roadKm = Math.max(0.1, straightKm * profile.roadFactor);
      const mins = mode ? String(estimateMinutesFromDistance(roadKm, mode)) : '';

      res.json({
        distanceKm: formatDistanceKm(roadKm),
        durationMinutes: mins,
        origin,
        destination: { lat: resolvedSchool.lat, lng: resolvedSchool.lng },
        schoolLabel: resolvedSchool.label,
        schoolSource: resolvedSchool.source,
        routeSource: 'coords',
      });
    }
  );

  app.get('/api/image-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Parameter url wajib diisi.' });
      return;
    }

    try {
      const { contentType, buffer } = await fetchPublicImageWithRedirects(rawUrl);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat gambar eksternal.';
      res.status(422).json({ error: message });
    }
  });

  app.post(
    '/api/ai/report',
    requireAuth,
    requireStaff,
    async (req: AuthenticatedRequest, res: Response) => {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Layanan asisten penulisan AI belum aktif karena GEMINI_API_KEY belum diatur pada server.',
        });
        return;
      }

      const body = (req.body || {}) as {
        mode?: string;
        context?: Record<string, unknown>;
      };
      const mode = body.mode;
      const context = body.context || {};

      try {
        if (mode === 'official_report') {
          const reportTitle = String(
            context.reportTitle || 'Laporan Layanan Bimbingan & Konseling'
          ).slice(0, 200);
          const reportSubtitle = String(context.reportSubtitle || '').slice(0, 300);
          const schoolName = String(context.schoolName || 'Sekolah').slice(0, 200);
          const style = String(context.style || 'formal').slice(0, 40);
          const instruction = String(context.instruction || '').slice(0, 600);
          const sections = Array.isArray(context.sections) ? context.sections : [];

          const summarizedSections = sections.slice(0, 10).map((sec) => {
            const s = sec as { title?: string; headers?: string[]; rows?: unknown[][] };
            const rows = Array.isArray(s.rows) ? s.rows : [];
            return {
              judul: String(s.title || ''),
              jumlahBaris: rows.length,
              kolom: Array.isArray(s.headers) ? s.headers.slice(0, 12) : [],
              contohData: rows
                .slice(0, 15)
                .map((r) => (Array.isArray(r) ? r.slice(0, 12) : [])),
            };
          });

          const toneInstruction =
            style === 'ringkas'
              ? 'Tulis sangat ringkas dalam 2 paragraf padat (Ringkasan Capaian dan Rekomendasi Utama), maksimal 180 kata.'
              : style === 'evaluatif'
              ? 'Tulis dengan fokus evaluasi ketidakhadiran/kasus prioritas serta langkah tindak lanjut konkret dalam 3 subbagian singkat (Maksimal 280 kata).'
              : 'Tulis dalam gaya laporan kedinasan resmi sekolah Indonesia dengan struktur jelas: Pendahuluan, Analisis Rekap Data, dan Kesimpulan & Rekomendasi Tindak Lanjut (sekitar 220-320 kata).';

          const prompt = [
            `Susun narasi resmi laporan Bimbingan & Konseling (BK) untuk ${schoolName}.`,
            `Judul Laporan: ${reportTitle}`,
            `Subjudul / Periode: ${reportSubtitle}`,
            `Gaya Penulisan: ${toneInstruction}`,
            instruction ? `Catatan Tambahan Penyusun: ${instruction}` : '',
            `Ringkasan Data Aktual:\n${JSON.stringify(summarizedSections, null, 2)}`,
            `Aturan: Gunakan Bahasa Indonesia baku yang sopan dan profesional, sebutkan angka yang memang ada di data aktual (jangan mengarang data fiktif), hindari markdown berlebihan atau simbol bintang (**). Gunakan format paragraf atau nomor yang rapi untuk langsung dicetak pada dokumen PDF/Word.`,
          ]
            .filter(Boolean)
            .join('\n\n');

          const response = await ai.models.generateContent({
            model: ALLOWED_AI_MODEL,
            contents: prompt,
            config: {
              systemInstruction:
                'Anda adalah Koordinator Bimbingan dan Konseling senior di sekolah Indonesia yang mahir menyusun laporan resmi, objektif, empatik, dan akurat berdasarkan data.',
            },
          });

          res.json({ narrative: (response.text || '').trim() });
          return;
        }

        if (mode === 'bk_service') {
          const jenisLayanan = String(context.jenisLayanan || 'Layanan Informasi').slice(0, 120);
          const bidangLayanan = String(context.bidangLayanan || 'Pribadi').slice(0, 60);
          const topik = String(context.topik || '').slice(0, 500);
          const scopeMode = String(context.scopeMode || 'menyeluruh').slice(0, 30);
          const sasaran = String(context.sasaran || '').slice(0, 300);

          if (!topik.trim()) {
            res
              .status(400)
              .json({ error: 'Isi topik layanan terlebih dahulu sebelum meminta bantuan AI.' });
            return;
          }

          const prompt = `Buat rancangan dokumentasi layanan Bimbingan dan Konseling sekolah dalam Bahasa Indonesia yang formal dan praktis.\nJenis Layanan: ${jenisLayanan}\nBidang Layanan: ${bidangLayanan}\nMode Sasaran: ${scopeMode}\nSasaran Peserta Didik: ${sasaran || 'Peserta didik'}\nTopik/Agenda: ${topik}`;

          const response = await ai.models.generateContent({
            model: ALLOWED_AI_MODEL,
            contents: prompt,
            config: {
              systemInstruction:
                'Anda membantu Guru BK menulis uraian permasalahan/kebutuhan, tindakan/hasil layanan, dan rencana tindak lanjut yang konkret, etis, dan siap dicetak.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  uraianPermasalahan: {
                    type: Type.STRING,
                    description:
                      'Uraian singkat latar belakang kebutuhan atau permasalahan siswa (2-3 kalimat).',
                  },
                  tindakanHasil: {
                    type: Type.STRING,
                    description:
                      'Tindakan layanan BK yang diberikan beserta hasil/respons siswa (2-3 kalimat).',
                  },
                  tindakLanjut: {
                    type: Type.STRING,
                    description:
                      'Rencana tindak lanjut atau monitoring lanjutan (1-2 kalimat).',
                  },
                },
              },
            },
          });

          const parsed = JSON.parse((response.text || '{}').trim()) as {
            uraianPermasalahan?: string;
            tindakanHasil?: string;
            tindakLanjut?: string;
          };
          res.json({
            uraianPermasalahan: String(parsed.uraianPermasalahan || '').trim(),
            tindakanHasil: String(parsed.tindakanHasil || '').trim(),
            tindakLanjut: String(parsed.tindakLanjut || '').trim(),
          });
          return;
        }

        if (mode === 'bk_journal') {
          const kelas = String(context.kelas || '').slice(0, 40);
          const mapel = String(context.mapel || 'BK').slice(0, 80);
          const jamKe = String(context.jamKe || '').slice(0, 40);
          const materiPokok = String(context.materiPokok || '').slice(0, 500);

          if (!materiPokok.trim()) {
            res
              .status(400)
              .json({ error: 'Isi Materi Pokok terlebih dahulu sebelum meminta bantuan AI.' });
            return;
          }

          const prompt = `Tuliskan ringkasan "Kegiatan Kelas / Proses Layanan" untuk Jurnal Harian Guru BK.\nMata Pelajaran: ${mapel}\nKelas: ${kelas || '-'}\nJam Ke: ${jamKe || '-'}\nMateri Pokok: ${materiPokok}\nFormat: 1 paragraf atau 3 poin singkat (Pembukaan, Kegiatan Inti, Refleksi/Penutup) maksimal 90 kata dalam Bahasa Indonesia resmi.`;

          const response = await ai.models.generateContent({
            model: ALLOWED_AI_MODEL,
            contents: prompt,
            config: {
              systemInstruction:
                'Anda adalah Guru BK sekolah yang menyusun catatan kegiatan kelas yang ringkas, jelas, dan siap masuk jurnal mengajar.',
            },
          });

          res.json({ kegiatanKelas: (response.text || '').trim() });
          return;
        }

        res.status(400).json({ error: 'Mode asisten AI tidak dikenali.' });
      } catch (err) {
        const formatted = formatAiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  const isProd =
    process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sapa BK fullstack server running on http://0.0.0.0:${PORT}`);
  });
}

void createApp();
