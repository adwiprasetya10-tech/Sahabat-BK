import React, { useMemo, useState } from 'react';
import {
  Calendar,
  MapPin,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getSchoolClasses } from '../utils/classUtils';
import {
  BioTarget,
  GuidanceSession,
  GuidanceType,
  SapaBkDatabase,
  ServiceScopeMode,
  UserAccount,
} from '../types';

interface GuidanceSessionsViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onCreateSession: (session: Omit<GuidanceSession, 'id'>) => void;
  onCreateManySessions?: (sessions: Array<Omit<GuidanceSession, 'id'>>) => void;
  onUpdateStatus: (id: string, status: GuidanceSession['status']) => void;
  onDeleteSession: (id: string) => void;
  onOpenBio: (target: BioTarget) => void;
}

export const GuidanceSessionsView: React.FC<GuidanceSessionsViewProps> = ({
  db,
  currentUser,
  onCreateSession,
  onCreateManySessions,
  onUpdateStatus,
  onDeleteSession,
  onOpenBio,
}) => {
  const isStaff = currentUser.role === 'admin' || currentUser.role === 'guru_bk';
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);
  const [filterType, setFilterType] = useState<'ALL' | GuidanceType>('ALL');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create form state
  const [jenis, setJenis] = useState<GuidanceType>('Bimbingan Klasikal');
  const [scopeMode, setScopeMode] = useState<ServiceScopeMode>('menyeluruh');
  const [splitIndividual, setSplitIndividual] = useState(true);
  const [tanggal, setTanggal] = useState('2026-11-24');
  const [waktu, setWaktu] = useState('09:00 - 10:00');
  const [topik, setTopik] = useState('');
  const [deskripsi, setDeskripsi] = useState('');
  const [lokasi, setLokasi] = useState('Ruang Bimbingan & Konseling');
  const [counselorId, setCounselorId] = useState(
    currentUser.role === 'guru_bk' && currentUser.linkedId
      ? currentUser.linkedId
      : db.counselors[0]?.id || ''
  );

  // Multi-class & cross-class individual student picker
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [pickerClassFilter, setPickerClassFilter] = useState<string>('ALL');
  const [pickerSearch, setPickerSearch] = useState('');

  const visibleSessions = useMemo(() => {
    let list = db.guidanceSessions;
    if (!isStaff) {
      const stu = db.students.find((s) => s.id === currentUser.linkedId);
      list = list.filter(
        (g) =>
          (stu && g.targetStudentIds.includes(stu.id)) ||
          (stu && g.targetClasses.includes(stu.kelas))
      );
    }
    if (filterType !== 'ALL') {
      list = list.filter((g) => g.jenis === filterType);
    }
    return [...list].sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [db.guidanceSessions, db.students, currentUser, isStaff, filterType]);

  const pickerStudents = useMemo(() => {
    return db.students.filter((s) => {
      if (pickerClassFilter !== 'ALL' && s.kelas !== pickerClassFilter) return false;
      if (pickerSearch.trim()) {
        const q = pickerSearch.toLowerCase();
        return (
          s.nama.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.students, pickerClassFilter, pickerSearch]);

  const toggleClassPick = (kelas: string) => {
    const classStudentIds = db.students
      .filter((s) => s.kelas === kelas)
      .map((s) => s.id);
    if (selectedClasses.includes(kelas)) {
      setSelectedClasses((prev) => prev.filter((k) => k !== kelas));
      setSelectedStudentIds((prev) =>
        prev.filter((id) => !classStudentIds.includes(id))
      );
    } else {
      setSelectedClasses((prev) => [...prev, kelas]);
      setSelectedStudentIds((prev) =>
        Array.from(new Set([...prev, ...classStudentIds]))
      );
    }
  };

  const toggleStudentPick = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topik.trim()) return;
    const counselor =
      db.counselors.find((c) => c.id === counselorId) || db.counselors[0];

    const pickedStudents = db.students.filter((s) =>
      selectedStudentIds.includes(s.id)
    );

    if (
      scopeMode === 'individu' &&
      splitIndividual &&
      pickedStudents.length > 1 &&
      onCreateManySessions
    ) {
      const payloads: Array<Omit<GuidanceSession, 'id'>> = pickedStudents.map((stu) => ({
        tanggal,
        waktu,
        jenis,
        topik: topik.trim(),
        deskripsi: deskripsi.trim(),
        lokasi: lokasi.trim() || 'Ruang BK',
        counselorId: counselor.id,
        counselorName: counselor.nama,
        targetClasses: [stu.kelas],
        targetStudentIds: [stu.id],
        status: 'Terjadwal',
        scopeMode: 'individu',
      }));
      onCreateManySessions(payloads);
      setTopik('');
      setDeskripsi('');
      setSelectedClasses([]);
      setSelectedStudentIds([]);
      setShowCreateModal(false);
      return;
    }

    const derivedClasses = Array.from(
      new Set([
        ...selectedClasses,
        ...pickedStudents.map((s) => s.kelas),
      ])
    );

    onCreateSession({
      tanggal,
      waktu,
      jenis,
      topik: topik.trim(),
      deskripsi: deskripsi.trim(),
      lokasi: lokasi.trim() || 'Ruang BK',
      counselorId: counselor.id,
      counselorName: counselor.nama,
      targetClasses: derivedClasses,
      targetStudentIds: selectedStudentIds,
      status: 'Terjadwal',
      scopeMode,
    });

    setTopik('');
    setDeskripsi('');
    setSelectedClasses([]);
    setSelectedStudentIds([]);
    setShowCreateModal(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Bimbingan Klasikal & Panggilan Siswa
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isStaff
              ? 'Kelola sesi klasikal atau panggilan siswa lintas kelas secara fleksibel.'
              : 'Daftar agenda Bimbingan Klasikal dan Panggilan Siswa yang ditujukan kepada Anda.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              ['ALL', 'Bimbingan Klasikal', 'Panggilan Siswa', 'Konseling Kelompok'] as const
            ).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterType === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'Semua' : t}
              </button>
            ))}
          </div>

          {isStaff && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Buat Agenda / Panggilan
            </button>
          )}
        </div>
      </div>

      {visibleSessions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Belum ada agenda Bimbingan Klasikal atau Panggilan Siswa pada filter ini.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleSessions.map((g) => {
            const targetStudents = db.students.filter((s) =>
              g.targetStudentIds.includes(s.id)
            );
            return (
              <div
                key={g.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs text-slate-500">
                      <span className="font-semibold text-teal-800">{g.jenis}</span> ·{' '}
                      <span className="font-semibold text-blue-700">
                        {(g.scopeMode ||
                          (g.targetStudentIds.length <= 1 ? 'individu' : 'menyeluruh')) ===
                        'individu'
                          ? 'Individu'
                          : 'Menyeluruh'}
                      </span>{' '}
                      ·{' '}
                      <span className="font-mono tabular-nums">
                        {g.tanggal} ({g.waktu})
                      </span>
                    </div>
                    {isStaff ? (
                      <select
                        value={g.status}
                        onChange={(e) =>
                          onUpdateStatus(
                            g.id,
                            e.target.value as GuidanceSession['status']
                          )
                        }
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800"
                      >
                        <option value="Terjadwal">Terjadwal</option>
                        <option value="Berlangsung">Berlangsung</option>
                        <option value="Selesai">Selesai</option>
                      </select>
                    ) : (
                      <span className="text-xs font-semibold text-teal-800">
                        {g.status}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 font-display text-base font-bold text-slate-900">
                    {g.topik}
                  </h3>
                  {g.deskripsi && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {g.deskripsi}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {g.lokasi}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      Pemateri:{' '}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenBio({ kind: 'counselor', id: g.counselorId })
                        }
                        className="font-semibold text-teal-700 hover:underline"
                      >
                        {g.counselorName}
                      </button>
                    </span>
                  </div>

                  <div className="mt-3 border-t border-slate-100 pt-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      Sasaran ({targetStudents.length} siswa · Kelas:{' '}
                      {g.targetClasses.join(', ') || '-'})
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                      {targetStudents.slice(0, 6).map((stu, idx) => (
                        <React.Fragment key={stu.id}>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBio({ kind: 'student', id: stu.id })
                            }
                            className="text-teal-700 hover:underline"
                          >
                            {stu.nama} ({stu.kelas})
                          </button>
                          {idx < Math.min(targetStudents.length, 6) - 1 && (
                            <span className="text-slate-300">·</span>
                          )}
                        </React.Fragment>
                      ))}
                      {targetStudents.length > 6 && (
                        <span className="text-slate-500">
                          +{targetStudents.length - 6} siswa lainnya
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {isStaff && (
                  <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onDeleteSession(g.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Agenda
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Create Session (supports multi-class + cross-class individual students) */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Buat Bimbingan Klasikal / Panggilan Siswa
                </h3>
                <p className="text-xs text-slate-500">
                  Pilih satu kelas, banyak kelas, atau gabungkan siswa dari beberapa kelas berbeda sekaligus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 overflow-y-auto p-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jenis Layanan
                  </label>
                  <select
                    value={jenis}
                    onChange={(e) => setJenis(e.target.value as GuidanceType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="Bimbingan Klasikal">Bimbingan Klasikal</option>
                    <option value="Panggilan Siswa">Panggilan Siswa</option>
                    <option value="Konseling Kelompok">Konseling Kelompok</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Waktu
                  </label>
                  <input
                    type="text"
                    value={waktu}
                    onChange={(e) => setWaktu(e.target.value)}
                    placeholder="08:00 - 09:30"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Topik / Keperluan Panggilan <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={topik}
                    onChange={(e) => setTopik(e.target.value)}
                    placeholder="Contoh: Pembinaan Kedisiplinan atau Pemetaan Karir"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lokasi & Guru BK Penanggung Jawab
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={lokasi}
                      onChange={(e) => setLokasi(e.target.value)}
                      placeholder="Lokasi"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                    />
                    <select
                      value={counselorId}
                      onChange={(e) => setCounselorId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                    >
                      {db.counselors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Deskripsi / Catatan Agenda
                </label>
                <textarea
                  rows={2}
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  placeholder="Informasi tambahan atau instruksi persiapan..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      Mode Sasaran Agenda
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Isi secara menyeluruh (banyak kelas / seluruh siswa) atau individu per siswa.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setScopeMode('menyeluruh')}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                        scopeMode === 'menyeluruh'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Menyeluruh
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeMode('individu')}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                        scopeMode === 'individu'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Individu
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Pilih Cepat Seluruh Kelas (Boleh Lebih dari Satu)
                  </label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setScopeMode('menyeluruh');
                        setSelectedClasses([...schoolClasses]);
                        setSelectedStudentIds(db.students.map((s) => s.id));
                      }}
                      className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      Pilih Semua Kelas ({db.students.length} Siswa)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClasses([]);
                        setSelectedStudentIds([]);
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {schoolClasses.map((k) => {
                    const active = selectedClasses.includes(k);
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => toggleClassPick(k)}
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

              {scopeMode === 'individu' && selectedStudentIds.length > 1 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-2 text-[11px] font-medium text-violet-900">
                  <input
                    type="checkbox"
                    checked={splitIndividual}
                    onChange={(e) => setSplitIndividual(e.target.checked)}
                    className="accent-violet-700"
                  />
                  <span>
                    Buat agenda/panggilan <strong>individu terpisah</strong> untuk masing-masing dari{' '}
                    {selectedStudentIds.length} siswa terpilih.
                  </span>
                </label>
              )}

              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Atau Gabungkan Siswa Lintas Kelas ({selectedStudentIds.length} terpilih)
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={pickerClassFilter}
                      onChange={(e) => setPickerClassFilter(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="ALL">Semua Kelas</option>
                      {schoolClasses.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={(e) => setPickerSearch(e.target.value)}
                        placeholder="Cari nama/NIS..."
                        className="rounded-md border border-slate-300 py-1 pr-2 pl-7 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {pickerStudents.map((s) => {
                    const checked = selectedStudentIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                          checked
                            ? 'border-teal-600 bg-teal-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudentPick(s.id)}
                          className="accent-teal-700"
                        />
                        <span className="truncate font-medium text-slate-800">
                          {s.nama}
                        </span>
                        <span className="ml-auto shrink-0 font-mono text-[11px] text-slate-500">
                          {s.kelas}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan & Jadwalkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
