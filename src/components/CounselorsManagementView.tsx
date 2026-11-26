import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  PenTool,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BioTarget, Counselor, SapaBkDatabase, UserAccount } from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
  parseSpreadsheetFile,
} from '../utils/exportUtils';
import {
  compressImageFileToDataUrl,
  makeInitialsAvatarDataUri,
} from '../utils/imageUrlUtils';
import { applyActiveUserToSettings } from '../utils/signatureUtils';
import { ResilientImage } from './ResilientImage';
import { SignaturePadInput } from './SignaturePadInput';

interface CounselorsManagementViewProps {
  db: SapaBkDatabase;
  currentUser?: UserAccount;
  onAddCounselor: (counselor: Omit<Counselor, 'id'>) => void;
  onUpdateCounselor: (counselor: Counselor) => void;
  onDeleteCounselor: (id: string) => void;
  onImportCounselors: (counselors: Omit<Counselor, 'id'>[]) => void;
  onAssignClassCounselor?: (kelas: string, counselorId: string) => void;
  onOpenBio: (target: BioTarget) => void;
}

const EMPTY_COUNSELOR: Omit<Counselor, 'id'> = {
  nip: '',
  nama: '',
  email: '',
  noHp: '',
  jabatan: 'Guru Bimbingan & Konseling',
  pendidikan: 'S1 Bimbingan dan Konseling',
  foto: '',
  ttdUrl: '',
  kelasAmpuan: [],
  status: 'Aktif',
};

export const CounselorsManagementView: React.FC<CounselorsManagementViewProps> = ({
  db,
  currentUser,
  onAddCounselor,
  onUpdateCounselor,
  onDeleteCounselor,
  onImportCounselors,
  onAssignClassCounselor,
  onOpenBio,
}) => {
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Counselor | null>(null);
  const [form, setForm] = useState<Omit<Counselor, 'id'>>(EMPTY_COUNSELOR);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [matrixCollapsed, setMatrixCollapsed] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_COUNSELOR);
    setShowModal(true);
  };

  const openEdit = (c: Counselor) => {
    setEditing(c);
    const { id: _ignored, ...rest } = c;
    setForm({ ...rest, ttdUrl: rest.ttdUrl || '' });
    setShowModal(true);
  };

  const toggleClassAssignment = (kelas: string) => {
    setForm((prev) => ({
      ...prev,
      kelasAmpuan: prev.kelasAmpuan.includes(kelas)
        ? prev.kelasAmpuan.filter((k) => k !== kelas)
        : [...prev.kelasAmpuan, kelas],
    }));
  };

  const handleCounselorPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void compressImageFileToDataUrl(file, {
      maxSide: 420,
      maxChars: 195000,
    })
      .then((optimized) => {
        setForm((p) => ({ ...p, foto: optimized }));
      })
      .catch(() => undefined);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackSvg = makeInitialsAvatarDataUri(form.nama || 'Guru BK', '#0f766e');
    const prepared: Omit<Counselor, 'id'> = {
      ...form,
      foto: form.foto.trim() || fallbackSvg,
      ttdUrl: (form.ttdUrl || '').trim(),
    };
    if (editing) {
      onUpdateCounselor({ ...prepared, id: editing.id });
    } else {
      onAddCounselor(prepared);
    }
    setShowModal(false);
  };

  const headers = ['NIP', 'Nama', 'Email', 'No HP', 'Jabatan', 'Pendidikan', 'Kelas Ampuan', 'TTD Digital', 'Status'];
  const rows = db.counselors.map((c) => [
    c.nip,
    c.nama,
    c.email,
    c.noHp,
    c.jabatan,
    c.pendidikan,
    c.kelasAmpuan.join('; '),
    c.ttdUrl ? 'Tersedia' : 'Belum Diunggah',
    c.status,
  ]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rows: parsed } = await parseSpreadsheetFile(file);
      const mapped: Omit<Counselor, 'id'>[] = parsed
        .filter((r) => r['Nama'] || r['NIP'])
        .map((r, i) => {
          const nama = r['Nama'] || `Guru BK ${i + 1}`;
          return {
            nip: r['NIP'] || `19900101202501${String(i + 1).padStart(4, '0')}`,
            nama,
            email: r['Email'] || '',
            noHp: r['No HP'] || '',
            jabatan: r['Jabatan'] || 'Guru Bimbingan & Konseling',
            pendidikan: r['Pendidikan'] || 'S1 Bimbingan dan Konseling',
            foto: `data:image/svg+xml;utf8,${encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="64" fill="#0f766e"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="Arial" font-size="44" font-weight="600">${(
                nama[0] || 'G'
              ).toUpperCase()}</text></svg>`
            )}`,
            kelasAmpuan: (r['Kelas Ampuan'] || '')
              .split(/[;,]/)
              .map((s) => s.trim())
              .filter(Boolean),
            status: 'Aktif',
          };
        });
      onImportCounselors(mapped);
      setImportNotice(`Berhasil mengimpor ${mapped.length} data Guru BK.`);
      setTimeout(() => setImportNotice(null), 3000);
    } catch {
      setImportNotice('Gagal membaca berkas impor Guru BK.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Guru BK & Pembagian Kelas Ampuan ({db.counselors.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Atur daftar konselor sekolah dan distribusi kelas ampuan masing-masing Guru BK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRowsToCsv('data-guru-bk-sapa-bk', headers, rows)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportSectionsToExcel('data-guru-bk-sapa-bk', [
                { title: 'Data Guru BK', headers, rows },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> XLS
          </button>
          <button
            type="button"
            onClick={() =>
              void exportSectionsToPdf(
                'data-guru-bk-sapa-bk',
                'Daftar Guru BK & Kelas Ampuan',
                `Jumlah Konselor: ${db.counselors.length}`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [{ title: 'Data Guru BK', headers, rows }]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-rose-700" /> PDF
          </button>
          <button
            type="button"
            onClick={() =>
              void exportSectionsToWord(
                'data-guru-bk-sapa-bk',
                'Daftar Guru BK & Kelas Ampuan',
                `Jumlah Konselor: ${db.counselors.length}`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [{ title: 'Data Guru BK', headers, rows }]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-blue-700" /> Word
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100">
            <Upload className="h-3.5 w-3.5" /> Impor CSV/XLS
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Guru BK
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {importNotice}
        </div>
      )}

      {/* Matriks Pembagian Kelas untuk Guru BK */}
      {onAssignClassCounselor && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              matrixCollapsed ? '' : 'mb-3'
            }`}
          >
            <div>
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Layers className="h-4 w-4 text-teal-700" />
                Matriks Pembagian Kelas untuk Guru BK
              </h3>
              {!matrixCollapsed && (
                <p className="mt-0.5 text-xs text-slate-500">
                  Pilih Guru BK pengampu untuk setiap kelas. Perubahan otomatis menyinkronkan kelas ampuan Guru BK, hak akses akun, dan pembimbing pada data siswa.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 tabular-nums">
                {
                  schoolClasses.filter((k) =>
                    db.counselors.some((c) => c.kelasAmpuan.includes(k))
                  ).length
                }{' '}
                / {schoolClasses.length} Kelas Terbagi
              </span>
              <button
                type="button"
                onClick={() => setMatrixCollapsed((prev) => !prev)}
                aria-expanded={!matrixCollapsed}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                {matrixCollapsed ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Bentangkan
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Ciutkan
                  </>
                )}
              </button>
            </div>
          </div>

          {!matrixCollapsed && (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {schoolClasses.map((kelas) => {
                const assignedCounselor = db.counselors.find((c) =>
                  c.kelasAmpuan.includes(kelas)
                );
                const studentCount = db.students.filter(
                  (s) => s.kelas === kelas && s.status === 'Aktif'
                ).length;

                return (
                  <div
                    key={kelas}
                    className={`rounded-lg border p-3 ${
                      assignedCounselor
                        ? 'border-slate-200 bg-slate-50/70'
                        : 'border-amber-300 bg-amber-50/60'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {kelas}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {studentCount} siswa
                      </span>
                    </div>
                    <select
                      value={assignedCounselor?.id || ''}
                      onChange={(e) =>
                        onAssignClassCounselor(kelas, e.target.value)
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800"
                    >
                      <option value="">-- Belum dibagi --</option>
                      {db.counselors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {db.counselors.map((c) => (
          <div
            key={c.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-start gap-4">
              <ResilientImage
                src={c.foto}
                alt={c.nama}
                fallbackName={c.nama}
                className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onOpenBio({ kind: 'counselor', id: c.id })}
                  className="text-left text-sm font-bold text-slate-900 hover:text-teal-700 hover:underline"
                >
                  {c.nama}
                </button>
                <p className="text-xs text-slate-500">{c.jabatan}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                  NIP: {c.nip} · {c.noHp}
                </p>
              </div>
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">Kelas Ampuan:</p>
                {c.ttdUrl ? (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> TTD Tersedia
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                    <PenTool className="h-3 w-3" /> Belum Unggah TTD
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {c.kelasAmpuan.length === 0 ? (
                  <span className="text-xs text-slate-500">
                    Konselor Umum (Lintas Kelas)
                  </span>
                ) : (
                  c.kelasAmpuan.map((k) => (
                    <span
                      key={k}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800"
                    >
                      {k}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-3 border-t border-slate-100 pt-3 text-xs">
              <button
                type="button"
                onClick={() => openEdit(c)}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit, TTD & Kelas Ampuan
              </button>
              <button
                type="button"
                onClick={() => onDeleteCounselor(c.id)}
                className="inline-flex items-center gap-1 font-medium text-rose-600 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Guru BK & Kelas Ampuan' : 'Tambah Guru BK Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">NIP *</label>
                  <input
                    required
                    value={form.nip}
                    onChange={(e) => setForm((p) => ({ ...p, nip: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Lengkap & Gelar *</label>
                  <input
                    required
                    value={form.nama}
                    onChange={(e) => setForm((p) => ({ ...p, nama: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">No. HP</label>
                  <input
                    value={form.noHp}
                    onChange={(e) => setForm((p) => ({ ...p, noHp: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Jabatan</label>
                  <input
                    value={form.jabatan}
                    onChange={(e) => setForm((p) => ({ ...p, jabatan: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Pendidikan</label>
                  <input
                    value={form.pendidikan}
                    onChange={(e) => setForm((p) => ({ ...p, pendidikan: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Foto Profil (Unggah File / URL / Link Google Drive)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <ResilientImage
                    src={form.foto}
                    alt={form.nama || 'Foto Guru BK'}
                    fallbackName={form.nama || 'Guru BK'}
                    className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover"
                  />
                  <input
                    type="text"
                    value={form.foto}
                    onChange={(e) => setForm((p) => ({ ...p, foto: e.target.value }))}
                    placeholder="https://... atau link berbagi Google Drive"
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5" />
                    Unggah Foto
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCounselorPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tanda Tangan Digital Guru BK (Otomatis untuk Laporan Cetak, PDF & Word)
                </label>
                <SignaturePadInput
                  value={form.ttdUrl || ''}
                  onChange={(nextUrl) => setForm((p) => ({ ...p, ttdUrl: nextUrl }))}
                  signerName={form.nama || 'Guru BK'}
                  compact
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Pembagian Kelas Ampuan
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {schoolClasses.map((k) => {
                    const active = form.kelasAmpuan.includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => toggleClassAssignment(k)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan Guru BK
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
