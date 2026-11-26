import React, { useState } from 'react';
import {
  Award,
  ExternalLink,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Printer,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import { BioTarget, Counselor, Student, UserAccount } from '../types';
import {
  formatBirthDateDisplay,
  splitTempatTanggalLahir,
} from '../utils/birthDateUtils';
import { ResilientImage } from './ResilientImage';

interface BioPopupModalProps {
  target: BioTarget | null;
  onClose: () => void;
  students: Student[];
  counselors: Counselor[];
  currentUser: UserAccount;
  onToggleSekretaris: (studentId: string) => void;
  onStartChat: (opts: { studentId?: string; counselorId?: string }) => void;
  onPrintIndividualReport?: (studentId: string) => void;
}

export const BioPopupModal: React.FC<BioPopupModalProps> = ({
  target,
  onClose,
  students,
  counselors,
  currentUser,
  onToggleSekretaris,
  onStartChat,
  onPrintIndividualReport,
}) => {
  const [studentTab, setStudentTab] = useState<'AB' | 'CD' | 'EF'>('AB');

  if (!target) return null;

  const student =
    target.kind === 'student'
      ? students.find((s) => s.id === target.id)
      : undefined;
  const counselor =
    target.kind === 'counselor'
      ? counselors.find((c) => c.id === target.id)
      : undefined;

  if (!student && !counselor) return null;

  const canManageSekretaris =
    !!student &&
    (currentUser.role === 'admin' ||
      (currentUser.role === 'guru_bk' &&
        (currentUser.assignedClasses || []).includes(student.kelas)));

  const p = student?.perwalian || {};
  const mapsHref =
    p.googleMapsUrl && /^https?:\/\//i.test(p.googleMapsUrl.trim())
      ? p.googleMapsUrl.trim()
      : p.koordinatLat && p.koordinatLng
      ? `https://www.google.com/maps?q=${encodeURIComponent(
          `${p.koordinatLat.trim()},${p.koordinatLng.trim()}`
        )}`
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Informasi Biodata"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <h3 className="text-base font-semibold text-slate-900">
            {student
              ? 'Biodata & Buku Induk Siswa Perwalian'
              : 'Biodata Guru Bimbingan & Konseling'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900"
            aria-label="Tutup biodata"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {student && (
          <div className="overflow-y-auto p-6">
            <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
              <ResilientImage
                src={student.foto}
                alt={student.nama}
                fallbackName={student.nama}
                className="h-16 w-16 shrink-0 rounded-full border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <h4 className="truncate text-lg font-bold text-slate-900">
                  {student.nama}
                  {p.namaPanggilan ? ` (${p.namaPanggilan})` : ''}
                </h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  Kelas {student.kelas} · No. Absen{' '}
                  <span className="font-mono tabular-nums">{student.noAbsen}</span> ·{' '}
                  {student.status}
                  {student.isSekretaris ? ' · Sekretaris Kelas' : ''}
                </p>
                <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                  NIS: {student.nis} / NISN: {student.nisn}
                  {p.nik ? ` / NIK: ${p.nik}` : ''}
                </p>
              </div>
            </div>

            {/* Section Tabs */}
            <div className="mt-4 flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
              {(
                [
                  { id: 'AB', label: 'A–B. Identitas, Alamat & Koordinat' },
                  { id: 'CD', label: 'C–D. Ortu / Wali & Sosek' },
                  { id: 'EF', label: 'E–F. Kesehatan & Akademik' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStudentTab(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    studentTab === tab.id
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {studentTab === 'AB' && (
              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Tempat, Tanggal Lahir</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {(() => {
                      const b = splitTempatTanggalLahir(
                        student.tempat,
                        student.tanggalLahir
                      );
                      const dateText = b.tanggalLahir
                        ? formatBirthDateDisplay(b.tanggalLahir)
                        : '';
                      return [b.tempat, dateText].filter(Boolean).join(', ') || '-';
                    })()}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Jenis Kelamin & Agama</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {student.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}
                    {p.agama ? ` · ${p.agama}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-slate-500">
                    <Mail className="h-3.5 w-3.5" /> Email & Medsos
                  </dt>
                  <dd className="mt-0.5 truncate font-medium text-slate-900">
                    {student.email || '-'}
                    {p.mediaSosial ? ` · ${p.mediaSosial}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-slate-500">
                    <Phone className="h-3.5 w-3.5" /> No. HP / WhatsApp
                  </dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                    {student.noHp || '-'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="flex items-center gap-1 text-slate-500">
                    <MapPin className="h-3.5 w-3.5" /> Alamat KK & Wilayah
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {student.alamat || '-'}
                    {p.rtRw || p.kelurahan || p.kecamatan || p.kabupatenKota
                      ? ` · ${[p.rtRw, p.kelurahan, p.kecamatan, p.kabupatenKota, p.kodePos]
                          .filter(Boolean)
                          .join(', ')}`
                      : ''}
                  </dd>
                </div>
                {(p.alamatDomisili || p.statusTempatTinggal) && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Domisili Saat Ini & Status Tinggal</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {[p.statusTempatTinggal, p.alamatDomisili].filter(Boolean).join(' — ')}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-500">Jarak, Waktu & Transportasi</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.jarakTempuhKm || p.waktuTempuhMenit || p.modaTransportasi
                      ? `${p.jarakTempuhKm || '-'} km · ${p.waktuTempuhMenit || '-'} mnt · ${
                          p.modaTransportasi || '-'
                        }`
                      : '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Koordinat / Google Maps</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-slate-900">
                    <span>
                      {p.koordinatLat || p.koordinatLng
                        ? `${p.koordinatLat || '-'}, ${p.koordinatLng || '-'}`
                        : '-'}
                    </span>
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" /> Maps
                      </a>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Wali Kelas</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {student.waliKelas || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Guru BK Pengampu</dt>
                  <dd className="mt-0.5 font-medium text-teal-800">
                    {student.guruBk || '-'}
                  </dd>
                </div>
              </dl>
            )}

            {studentTab === 'CD' && (
              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Ayah Kandung</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.namaAyah || '-'}
                    {p.statusAyah ? ` (${p.statusAyah})` : ''}
                  </dd>
                  <dd className="text-[11px] text-slate-500">
                    {[p.noHpAyah, p.pendidikanAyah, p.pekerjaanAyah, p.penghasilanAyah]
                      .filter(Boolean)
                      .join(' · ') || 'Detail belum diisi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Ibu Kandung</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.namaIbu || '-'}
                    {p.statusIbu ? ` (${p.statusIbu})` : ''}
                  </dd>
                  <dd className="text-[11px] text-slate-500">
                    {[p.noHpIbu, p.pendidikanIbu, p.pekerjaanIbu, p.penghasilanIbu]
                      .filter(Boolean)
                      .join(' · ') || 'Detail belum diisi'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Wali (Jika Ada)</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.namaWali ? `${p.namaWali}${p.hubunganWali ? ` (${p.hubunganWali})` : ''}` : '-'}
                  </dd>
                  {(p.noHpWali || p.alamatWali) && (
                    <dd className="text-[11px] text-slate-500">
                      {[p.noHpWali, p.alamatWali].filter(Boolean).join(' · ')}
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-slate-500">Kontak Darurat Lainnya</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.namaKontakDarurat || '-'}
                    {p.noHpKontakDarurat ? ` · ${p.noHpKontakDarurat}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Anak ke / Saudara & Kepemilikan Rumah</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.anakKe || p.jumlahSaudara
                      ? `Anak ke-${p.anakKe || '-'} dari ${p.jumlahSaudara || '-'} bersaudara`
                      : '-'}
                    {p.kepemilikanRumah ? ` · ${p.kepemilikanRumah}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Bantuan Sosial / Pendidikan</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.penerimaBantuan || '-'}
                    {p.jenisBantuan ? ` · ${p.jenisBantuan}` : ''}
                    {p.nomorKartuBantuan ? ` (No: ${p.nomorKartuBantuan})` : ''}
                  </dd>
                </div>
                {p.kendalaEkonomi && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Kendala Ekonomi Keluarga</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{p.kendalaEkonomi}</dd>
                  </div>
                )}
              </dl>
            )}

            {studentTab === 'EF' && (
              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Golongan Darah, Tinggi & Berat</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    Gol. {p.golonganDarah || '-'} · TB {p.tinggiBadanCm || '-'} cm · BB{' '}
                    {p.beratBadanKg || '-'} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Alat Bantu Khusus</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.alatBantuKhusus || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Riwayat Penyakit Kronis / Bawaan</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.riwayatPenyakit || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Riwayat Alergi</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.riwayatAlergi || '-'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Kondisi Psikologis / Emosional</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.kondisiPsikologis || '-'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Kerentanan Sosial di Kelas</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.kerentananSosial || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Asal Sekolah & Gaya Belajar</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.asalSekolah || '-'}
                    {p.gayaBelajar ? ` · ${p.gayaBelajar}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Mapel Disukai / Sulit</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    Suka: {p.mapelDisukai || '-'} · Sulit: {p.mapelSulit || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Hobi, Bakat & Ekstrakurikuler</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {[p.hobiBakat, p.ekstrakurikuler].filter(Boolean).join(' · ') || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Cita-cita & Rencana Lulus</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {p.citaCitaRencana || '-'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Prestasi</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{p.prestasi || '-'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Aktivitas Luar & Gawai/Internet</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {[p.aktivitasLuarSekolah, p.aksesGawaiInternet].filter(Boolean).join(' · ') || '-'}
                  </dd>
                </div>
              </dl>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
              {canManageSekretaris ? (
                <button
                  type="button"
                  onClick={() => onToggleSekretaris(student.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    student.isSekretaris
                      ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : 'border border-teal-700 bg-teal-50 text-teal-800 hover:bg-teal-100'
                  }`}
                >
                  <UserCheck className="h-4 w-4" />
                  {student.isSekretaris
                    ? 'Cabut Akses Sekretaris Kelas'
                    : 'Jadikan Sekretaris Kelas'}
                </button>
              ) : (
                <span className="text-xs text-slate-400">
                  {student.isSekretaris
                    ? 'Memiliki akses Sekretaris Kelas'
                    : 'Siswa reguler'}
                </span>
              )}

              {(currentUser.role === 'admin' || currentUser.role === 'guru_bk') && (
                <div className="flex flex-wrap items-center gap-2">
                  {onPrintIndividualReport && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPrintIndividualReport(student.id);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5 text-teal-700" />
                      Cetak Laporan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartChat({ studentId: student.id });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Hubungi Siswa (Chat)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {counselor && (
          <div className="overflow-y-auto p-6">
            <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
              <ResilientImage
                src={counselor.foto}
                alt={counselor.nama}
                fallbackName={counselor.nama}
                className="h-16 w-16 rounded-full border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <h4 className="text-lg font-bold text-slate-900">{counselor.nama}</h4>
                <p className="mt-0.5 text-xs text-slate-500">
                  {counselor.jabatan} · {counselor.status}
                </p>
                <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                  NIP: {counselor.nip}
                </p>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="flex items-center gap-1 text-slate-500">
                  <Award className="h-3.5 w-3.5" /> Pendidikan Terakhir
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {counselor.pendidikan}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-slate-500">
                  <Shield className="h-3.5 w-3.5" /> Kelas Ampuan
                </dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {counselor.kelasAmpuan.length > 0
                    ? counselor.kelasAmpuan.join(', ')
                    : 'Lintas Kelas / Konselor Umum'}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-slate-500">
                  <Mail className="h-3.5 w-3.5" /> Email
                </dt>
                <dd className="mt-0.5 truncate font-medium text-slate-900">
                  {counselor.email}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1 text-slate-500">
                  <Phone className="h-3.5 w-3.5" /> No. HP / WhatsApp
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-slate-900 tabular-nums">
                  {counselor.noHp}
                </dd>
              </div>
            </dl>

            {(currentUser.role === 'siswa' || currentUser.role === 'sekretaris') && (
              <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartChat({ counselorId: counselor.id });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat Konseling dengan Guru BK Ini
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
