import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface ProvisionedFirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
}

export function getProvisionedFirebaseConfig(): ProvisionedFirebaseConfig | null {
  const cfg = firebaseAppletConfig as ProvisionedFirebaseConfig | undefined;
  if (
    cfg &&
    cfg.projectId &&
    cfg.projectId !== 'remixed-project-id' &&
    cfg.apiKey
  ) {
    return cfg;
  }
  return null;
}

const appCache = new Map<string, { app: FirebaseApp; firestore: Firestore; auth: Auth }>();

export function getFirebaseServices(configJsonOverride?: string): {
  app: FirebaseApp;
  firestore: Firestore;
  auth: Auth;
  config: ProvisionedFirebaseConfig;
} | null {
  let parsed: ProvisionedFirebaseConfig | null = null;
  const trimmed = (configJsonOverride || '').trim();

  if (trimmed) {
    try {
      const raw = JSON.parse(trimmed) as ProvisionedFirebaseConfig;
      if (raw && raw.apiKey && raw.projectId) {
        parsed = raw;
      }
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    parsed = getProvisionedFirebaseConfig();
  }

  if (!parsed || !parsed.apiKey || !parsed.projectId) {
    return null;
  }

  const cacheKey = `${parsed.projectId}::${parsed.firestoreDatabaseId || '(default)'}::${parsed.apiKey}`;
  const cached = appCache.get(cacheKey);
  if (cached) {
    return { ...cached, config: parsed };
  }

  const appName = `sapa-bk-${parsed.projectId}`;
  const existingApp = getApps().find((a) => a.name === appName);
  const app = existingApp || initializeApp(parsed, appName);

  const firestore = parsed.firestoreDatabaseId
    ? getFirestore(app, parsed.firestoreDatabaseId)
    : getFirestore(app);
  const auth = getAuth(app);

  appCache.set(cacheKey, { app, firestore, auth });
  return { app, firestore, auth, config: parsed };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  configJsonOverride?: string
): never {
  const services = getFirebaseServices(configJsonOverride);
  const currentUser = services?.auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirebaseConnection(
  configJsonOverride?: string
): Promise<{ ok: boolean; message: string }> {
  const services = getFirebaseServices(configJsonOverride);
  if (!services) {
    return {
      ok: false,
      message: 'Konfigurasi Firebase belum tersedia.',
    };
  }

  try {
    await getDocFromServer(doc(services.firestore, 'test', 'connection'));
    return {
      ok: true,
      message: `Terhubung ke Firebase Firestore (${services.config.projectId}${
        services.config.firestoreDatabaseId
          ? ` · DB ${services.config.firestoreDatabaseId}`
          : ''
      }).`,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      return {
        ok: false,
        message: 'Klien sedang offline atau konfigurasi Firestore belum terjangkau.',
      };
    }
    return {
      ok: false,
      message: `Gagal verifikasi Firestore: ${msg}`,
    };
  }
}

export async function signInWithGooglePopup(
  configJsonOverride?: string
): Promise<User | null> {
  const services = getFirebaseServices(configJsonOverride);
  if (!services) return null;
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(services.auth, provider);
  return result.user;
}

export async function signOutFirebaseAuth(configJsonOverride?: string): Promise<void> {
  const services = getFirebaseServices(configJsonOverride);
  if (!services) return;
  await signOut(services.auth);
}

export function subscribeFirebaseAuthState(
  cb: (user: User | null) => void,
  configJsonOverride?: string
): () => void {
  const services = getFirebaseServices(configJsonOverride);
  if (!services) return () => {};
  return onAuthStateChanged(services.auth, cb);
}
