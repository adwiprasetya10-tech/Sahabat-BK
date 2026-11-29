import React, { useEffect, useState } from 'react';
import { CheckCircle2, PenTool, Save, Upload } from 'lucide-react';
import { Counselor, SapaBkDatabase, Student, UserAccount } from '../types';
import { getClassColor } from '../utils/classUtils';
import {
  compressImageFileToDataUrl,
  makeInitialsAvatarDataUri,
  pickAvatarColor,
} from '../utils/imageUrlUtils';
import { ResilientImage } from './ResilientImage';
import { SignaturePadInput } from './SignaturePadInput';
import { StudentPerwalianSections } from './StudentPerwalianSections';
import {
  parseAnyDateToIso,
  splitTempatTanggalLahir,
} from '../utils/birthDateUtils';

interface ProfileViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onUpdateStudentProfile: (updated: Student) => void;
  onUpdateCounselorProfile?: (updated: Counselor) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  db,
  currentUser,
  onUpdateStudentProfile,
  onUpdateCounselorProfile,
}) => {
  const student = db.students.find((s) => s.id === currentUser.linkedId);
  const counselor = db.counselors.find(
    (c) =>
      c.id === currentUser.linkedId ||
      (currentUser.nipOrNis && c.nip === currentUser.nipOrNis)
  );

  const [form, setForm] = useState<Student | null>(student || null);
  const [isDirty, setIsDirty] = useState(false);
  const [saved, setSaved] = useState(false);

  const [counselorForm, setCounselorForm] = useState<Counselor | null>(
    counselor || null
  );
  const [counselorDirty, setCounselorDirty] = useState(false);
  const [counselorSaved, setCounselorSaved] = useState(false);

  useEffect(() => {
    if (student && !isDirty) {
      setForm(student);
    }
  }, [student, isDirty]);

  useEffect(() => {
    if (counselor && !counselorDirty) {
      setCounselorForm(counselor);
    }
  }, [counselor, counselorDirty]);

  if (currentUser.role === 'guru_bk' && counselor && counselorForm) {
    const handleCounselorPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      void compressImageFileToDataUrl(file, {
        maxSide: 420,
        maxChars: 195000,
      })
        .then((optimized) => {
          setCounselorDirty(true);
          setCounselorForm((prev) => (prev ? { ...prev, foto: optimized } : prev));
        })
        .catch(() => undefined);
      e.target.value = '';
    };

    const handleSaveCounselor = (e: React.FormEvent) => {
      e.preventDefault();
      if (!onUpdateCounselorProfile) return;
      const fallbackSvg = makeInitialsAvatarDataUri(
        counselorForm.nama || 'Guru BK',
        pickAvatarColor(counselorForm.nama || 'Guru BK')
      );
      const prepared: Counselor = {
        ...counselorForm,
        foto: (counselorForm.foto || '').trim() || fallbackSvg,
        ttdUrl: (counselorForm.ttdUrl || '').trim(),
      };
      onUpdateCounselorProfile(prepared);
      setCounselorDirty(false);
      setCounselorSaved(true);
      setTimeout(() => setCounselorSaved(false), 3200);
    };

    return (
      <form onSubmit={handleSaveCounselor} className="mx-auto max-w-3xl space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={counselorForm.foto}
                alt={counselorForm.nama}
                fallbackName={counselorForm.nama}
                className="h-16 w-16 shrink-0 rounded-full border border-slate-200 object-cover"
              />
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Profil & Tanda Tangan Guru BK · {counselorForm.nama}
                </h2>
                <p className="text-xs text-slate-500">
                  NIP {counselorForm.nip} · {counselorForm.jabatan} ·{' '}
                  {counselorForm.kelasAmpuan.length > 0
                    ? `Ampuan: ${counselorForm.kelasAmpuan.join(', ')}`
                    : 'Konselor Umum'}
                </p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              Ganti Foto
              <input
                type="file"
                accept="image/*"
                onChange={handleCounselorPhotoUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              URL Foto Profil / Link Google Drive (Opsional jika tidak mengunggah berkas)
            </label>
            <input
              type="text"
              value={counselorForm.foto.startsWith('data:image/svg') ? '' : counselorForm.foto}
              onChange={(e) => {
                setCounselorDirty(true);
                setCounselorForm((p) => (p ? { ...p, foto: e.target.value } : p));
              }}
              placeholder="Tempel URL foto atau link berbagi Google Drive..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {counselorSaved && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Profil dan Tanda Tangan Digital Anda berhasil disimpan & disinkronkan ke seluruh laporan.
            </div>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Lengkap & Gelar
              </label>
              <input
                required
                value={counselorForm.nama}
                onChange={(e) => {
                  setCounselorDirty(true);
                  setCounselorForm((p) => (p ? { ...p, nama: e.target.value } : p));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                NIP (ID Login)
              </label>
              <input
                disabled
                value={counselorForm.nip}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jabatan
              </label>
              <input
                value={counselorForm.jabatan}
                onChange={(e) => {
                  setCounselorDirty(true);
                  setCounselorForm((p) => (p ? { ...p, jabatan: e.target.value } : p));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Pendidikan Terakhir
              </label>
              <input
                value={counselorForm.pendidikan}
                onChange={(e) => {
                  setCounselorDirty(true);
                  setCounselorForm((p) =>
                    p ? { ...p, pendidikan: e.target.value } : p
                  );
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email Aktif
              </label>
              <input
                type="email"
                value={counselorForm.email}
                onChange={(e) => {
                  setCounselorDirty(true);
                  setCounselorForm((p) => (p ? { ...p, email: e.target.value } : p));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nomor HP / WhatsApp
              </label>
              <input
                value={counselorForm.noHp}
                onChange={(e) => {
                  setCounselorDirty(true);
                  setCounselorForm((p) => (p ? { ...p, noHp: e.target.value } : p));
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-500">
                Kelas Ampuan (Ditetapkan Admin)
              </label>
              <input
                disabled
                value={
                  counselorForm.kelasAmpuan.length > 0
                    ? counselorForm.kelasAmpuan.join(', ')
                    : 'Konselor Umum (Lintas Kelas)'
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
              />
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="mb-2 flex items-center gap-2">
              <PenTool className="h-4 w-4 text-teal-700" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Tanda Tangan Digital Guru BK
              </h3>
            </div>
            <SignaturePadInput
              value={counselorForm.ttdUrl || ''}
              onChange={(nextUrl) => {
                setCounselorDirty(true);
                setCounselorForm((p) => (p ? { ...p, ttdUrl: nextUrl } : p));
              }}
              signerName={counselorForm.nama}
            />
          </div>

          <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Save className="h-4 w-4" />
              Simpan Profil & Tanda Tangan
            </button>
          </div>
        </div>
      </form>
    );
  }

  if (student && form) {
    const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      void compressImageFileToDataUrl(file, {
        maxSide: 420,
        maxChars: 195000,
      })
        .then((optimized) => {
          setIsDirty(true);
          setForm((prev) => (prev ? { ...prev, foto: optimized } : prev));
        })
        .catch(() => undefined);
      e.target.value = '';
    };

    const handleSave = (e: React.FormEvent) => {
      e.preventDefault();
      const knownText = (val?: string) => {
        const clean = (val || '').trim();
        return clean.length > 0 && clean !== '-';
      };
      const baseBirth = splitTempatTanggalLahir(
        student.tempat,
        student.tanggalLahir
      );
      const nextBirth = splitTempatTanggalLahir(form.tempat, form.tanggalLahir);
      const lockedPerwalian = {
        ...(form.perwalian || {}),
        ...(knownText(student.perwalian?.nik)
          ? { nik: student.perwalian!.nik }
          : {}),
        ...(knownText(student.perwalian?.agama)
          ? { agama: student.perwalian!.agama }
          : {}),
      };
      const safeUpdated: Student = {
        ...form,
        nama: knownText(student.nama) ? student.nama : form.nama,
        nis: student.nis,
        nisn: student.nisn,
        kelas: student.kelas,
        noAbsen: student.noAbsen,
        status: student.status,
        waliKelas: student.waliKelas,
        guruBk: student.guruBk,
        isSekretaris: student.isSekretaris,
        jenisKelamin:
          student.jenisKelamin === 'L' || student.jenisKelamin === 'P'
            ? student.jenisKelamin
            : form.jenisKelamin,
        tempat: knownText(baseBirth.tempat) ? baseBirth.tempat : nextBirth.tempat,
        tanggalLahir: parseAnyDateToIso(baseBirth.tanggalLahir)
          ? baseBirth.tanggalLahir
          : nextBirth.tanggalLahir,
        perwalian: lockedPerwalian,
      };
      setForm(safeUpdated);
      onUpdateStudentProfile(safeUpdated);
      setIsDirty(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    };

    return (
      <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={form.foto}
                alt={form.nama}
                fallbackName={form.nama}
                fallbackBg={getClassColor(form.kelas)}
                className="h-16 w-16 shrink-0 rounded-full border border-slate-200 object-cover"
              />
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Profil Saya · {form.nama}
                </h2>
                <p className="text-xs text-slate-500">
                  NIS {form.nis} · NISN {form.nisn} · Kelas {form.kelas} ·{' '}
                  {form.isSekretaris ? 'Sekretaris Kelas' : 'Siswa'}
                </p>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              Ganti Foto
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              URL Foto / Link Google Drive (Opsional jika tidak mengunggah berkas)
            </label>
            <input
              type="text"
              value={form.foto.startsWith('data:image/svg') ? '' : form.foto}
              onChange={(e) => {
                setIsDirty(true);
                setForm((p) => (p ? { ...p, foto: e.target.value } : p));
              }}
              placeholder="Tempel URL foto atau link berbagi Google Drive..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {saved && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Biodata pribadi Anda berhasil diperbarui & disinkronkan.
            </div>
          )}

          <div className="mt-5">
            <StudentPerwalianSections
              student={form}
              savedStudent={student}
              mode="self"
              settings={db.settings}
              onChangeStudent={(updater) => {
                setIsDirty(true);
                setForm((prev) => (prev ? { ...updater(prev), id: prev.id } : prev));
              }}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-[11px] text-slate-500">
              Pastikan menekan tombol simpan setelah mengisi atau memperbarui data tiap bagian.
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white shadow-2xs hover:bg-teal-800"
            >
              <Save className="h-4 w-4" />
              Simpan Perubahan Biodata & Buku Induk
            </button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
      <h2 className="font-display text-lg font-bold text-slate-900">
        Profil Akun · {currentUser.name}
      </h2>
      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">ID / NIP Login</dt>
          <dd className="mt-0.5 font-mono font-semibold text-slate-900">
            {currentUser.username}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Peran</dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {currentUser.role === 'admin' ? 'Administrator' : 'Guru BK'}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="mt-0.5 font-medium text-slate-900">{currentUser.email || '-'}</dd>
        </div>
        {counselor && (
          <div>
            <dt className="text-slate-500">Kelas Ampuan</dt>
            <dd className="mt-0.5 font-medium text-slate-900">
              {counselor.kelasAmpuan.join(', ') || 'Konselor Umum'}
            </dd>
          </div>
        )}
      </dl>
      {currentUser.role === 'admin' && (
        <p className="mt-4 rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-600">
          Untuk mengunggah atau memperbarui tanda tangan masing-masing Guru BK, buka menu{' '}
          <span className="font-semibold text-slate-800">Guru BK & Ampuan</span>. Untuk mengatur tanda tangan & stempel bawaan lembaga, buka menu{' '}
          <span className="font-semibold text-slate-800">Pengaturan</span>.
        </p>
      )}
    </div>
  );
};
