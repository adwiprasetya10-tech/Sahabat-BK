import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Database,
  DownloadCloud,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { FIREBASE_FIRESTORE_RULES, SUPABASE_SQL_SCHEMA } from '../data/schemaGuides';
import { testCloudConnection } from '../services/cloudSync';
import {
  getProvisionedFirebaseConfig,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuthState,
} from '../services/firebaseClient';
import { CloudConfig, CloudProvider } from '../types';

interface DatabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: CloudConfig;
  onSaveConfig: (next: CloudConfig) => Promise<void>;
  onPushCurrentData: () => Promise<{ ok: boolean; error?: string }>;
  onPullLatestData?: () => Promise<{ ok: boolean; error?: string }>;
}

export const DatabaseConfigModal: React.FC<DatabaseConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  onPushCurrentData,
  onPullLatestData,
}) => {
  const [draft, setDraft] = useState<CloudConfig>(config);
  const [guideTab, setGuideTab] = useState<'supabase' | 'firebase'>(
    config.provider === 'supabase' ? 'supabase' : 'firebase'
  );
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [googleEmail, setGoogleEmail] = useState<string | null>(null);

  const provisioned = getProvisionedFirebaseConfig();

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setGuideTab(config.provider === 'supabase' ? 'supabase' : 'firebase');
      setFeedback(null);
    }
  }, [isOpen, config]);

  useEffect(() => {
    const unsub = subscribeFirebaseAuthState(
      (user) => setGoogleEmail(user?.email || null),
      draft.firebaseConfigJson
    );
    return unsub;
  }, [draft.firebaseConfigJson]);

  if (!isOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    const res = await testCloudConnection(draft);
    setFeedback({ ok: res.ok, text: res.message });
    setTesting(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await onSaveConfig(draft);
      setFeedback({
        ok: true,
        text: `Konfigurasi disimpan (${
          draft.provider === 'local'
            ? 'Mode Lokal Real-Time'
            : draft.provider === 'supabase'
            ? 'Supabase Cloud'
            : 'Firebase Firestore (Real-Time Multi-Akun)'
        }).`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePush = async () => {
    setPushing(true);
    setFeedback(null);
    const res = await onPushCurrentData();
    if (res.ok) {
      setFeedback({
        ok: true,
        text: 'Seluruh data Sapa BK berhasil disinkronkan ke cloud aktif.',
      });
    } else {
      setFeedback({
        ok: false,
        text: res.error || 'Gagal mengunggah data ke cloud.',
      });
    }
    setPushing(false);
  };

  const handlePull = async () => {
    if (!onPullLatestData) return;
    setPulling(true);
    setFeedback(null);
    const res = await onPullLatestData();
    if (res.ok) {
      setFeedback({
        ok: true,
        text: 'Data terbaru berhasil ditarik dan disinkronkan dari Firebase/Cloud.',
      });
    } else {
      setFeedback({
        ok: false,
        text: res.error || 'Gagal menarik data dari cloud.',
      });
    }
    setPulling(false);
  };

  const handleUseProvisionedFirebase = () => {
    if (!provisioned) return;
    setDraft((prev) => ({
      ...prev,
      provider: 'firebase',
      firebaseConfigJson: JSON.stringify(provisioned, null, 2),
    }));
    setGuideTab('firebase');
    setFeedback({
      ok: true,
      text: `Konfigurasi Firebase terpasang (${provisioned.projectId}) dimuat. Klik "Simpan & Aktifkan" jika ingin menerapkan.`,
    });
  };

  const handleGoogleSignIn = async () => {
    setFeedback(null);
    try {
      const user = await signInWithGooglePopup(draft.firebaseConfigJson);
      if (user?.email) {
        setFeedback({
          ok: true,
          text: `Sesi Google Firebase terverifikasi: ${user.email}`,
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal login Google Firebase.',
      });
    }
  };

  const handleCopySchema = async () => {
    const content = guideTab === 'supabase' ? SUPABASE_SQL_SCHEMA : FIREBASE_FIRESTORE_RULES;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ ok: false, text: 'Tidak dapat menyalin otomatis; pilih teks secara manual.' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="db-config-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 id="db-config-title" className="text-lg font-semibold text-slate-900">
                Konfigurasi Database Cloud & Sinkronisasi Real-Time
              </h2>
              <p className="text-xs text-slate-500">
                Firebase Firestore aktif otomatis dengan penyimpanan multi-koleksi agar seluruh akun selalu terhubung & sinkron.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Tutup panel konfigurasi"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 overflow-y-auto p-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Mode Backend Sinkronisasi
              </label>
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'firebase', label: 'Firebase (Aktif)' },
                    { id: 'supabase', label: 'Supabase' },
                    { id: 'local', label: 'Lokal Fallback' },
                  ] as { id: CloudProvider; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, provider: item.id }))}
                    className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      draft.provider === item.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {draft.provider === 'local' && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                <p className="font-semibold text-slate-800">Mode Lokal Real-Time</p>
                <p className="mt-1">
                  Data tersimpan di penyimpanan peramban dan tersinkronisasi antar tab melalui BroadcastChannel. Gunakan Firebase atau Supabase untuk sinkronisasi lintas perangkat.
                </p>
              </div>
            )}

            {draft.provider === 'supabase' && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    SUPABASE_URL
                  </label>
                  <input
                    type="url"
                    value={draft.supabaseUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, supabaseUrl: e.target.value }))
                    }
                    placeholder="https://xyzcompany.supabase.co"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    SUPABASE_ANON_KEY
                  </label>
                  <textarea
                    rows={3}
                    value={draft.supabaseAnonKey}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, supabaseAnonKey: e.target.value }))
                    }
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {draft.provider === 'firebase' && (
              <div className="space-y-3">
                {provisioned && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          Database Firebase Terprovision Otomatis
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-emerald-800">
                          Project: {provisioned.projectId}
                        </p>
                        {provisioned.firestoreDatabaseId && (
                          <p className="font-mono text-[11px] text-emerald-700">
                            DB: {provisioned.firestoreDatabaseId}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleUseProvisionedFirebase}
                        className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Muat Config Bawaan
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/70 pt-2">
                      {googleEmail ? (
                        <>
                          <span className="text-[11px] font-medium text-emerald-800">
                            Google Auth: <strong>{googleEmail}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => void signOutFirebaseAuth(draft.firebaseConfigJson)}
                            className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <LogOut className="h-3 w-3" /> Keluar Google
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="text-[11px] text-emerald-800">
                            Sinkronisasi multi-koleksi real-time aktif untuk semua peran.
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleGoogleSignIn()}
                            className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <LogIn className="h-3 w-3" /> Tautkan Google (Opsional)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    FIREBASE_CONFIG (JSON Object)
                  </label>
                  <textarea
                    rows={5}
                    value={draft.firebaseConfigJson}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, firebaseConfigJson: e.target.value }))
                    }
                    placeholder={`{\n  "apiKey": "...",\n  "projectId": "...",\n  "firestoreDatabaseId": "..."\n}`}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-[11px] text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {feedback && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  feedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
                Uji Koneksi
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan & Aktifkan'}
              </button>
              {draft.provider !== 'local' && (
                <>
                  <button
                    type="button"
                    onClick={handlePush}
                    disabled={pushing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-60"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    {pushing ? 'Mengunggah...' : 'Push ke Cloud'}
                  </button>
                  {onPullLatestData && (
                    <button
                      type="button"
                      onClick={handlePull}
                      disabled={pulling}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 disabled:opacity-60"
                    >
                      <DownloadCloud className="h-3.5 w-3.5" />
                      {pulling ? 'Menarik...' : 'Tarik dari Cloud'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-900 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-teal-400" />
                <div className="flex gap-1 rounded-md bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setGuideTab('firebase')}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      guideTab === 'firebase'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Firestore Rules
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuideTab('supabase')}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      guideTab === 'supabase'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    SQL & RLS Supabase
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopySchema}
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Tersalin' : 'Salin Skrip'}
              </button>
            </div>
            <pre className="max-h-72 flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-slate-200">
              {guideTab === 'supabase' ? SUPABASE_SQL_SCHEMA : FIREBASE_FIRESTORE_RULES}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
