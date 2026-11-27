import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import { getSchoolClasses } from '../utils/classUtils';
import {
  AttendanceCode,
  AttendanceRecord,
  BioTarget,
  PrintOrientation,
  PrintPaperSize,
  SapaBkDatabase,
  UserAccount,
} from '../types';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
} from '../utils/exportUtils';
import { PAPER_SIZE_LIST, resolvePaperSize } from '../utils/paperUtils';
import { applyActiveUserToSettings, getTodayIsoDate } from '../utils/signatureUtils';

const normalizeClassKey = (value?: string): string =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

interface AttendanceViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onSaveDailyAttendance: (
    date: string,
    kelas: string,
    entries: Array<{ studentId: string; status: AttendanceCode; keterangan: string }>
  ) => void;
  onSaveMatrixAttendance?: (
    kelas: string,
    updates: Array<{
      date: string;
      studentId: string;
      status: AttendanceCode;
      keterangan: string;
    }>
  ) => void;
  onOpenBio: (target: BioTarget) => void;
}

const CODE_OPTIONS: { code: AttendanceCode; label: string; activeClass: string }[] = [
  { code: 'H', label: 'Hadir', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { code: 'S', label: 'Sakit', activeClass: 'bg-sky-600 text-white border-sky-600' },
  { code: 'I', label: 'Izin', activeClass: 'bg-amber-600 text-white border-amber-600' },
  { code: 'A', label: 'Alpha', activeClass: 'bg-rose-600 text-white border-rose-600' },
  { code: 'D', label: 'Dispensasi', activeClass: 'bg-indigo-600 text-white border-indigo-600' },
];

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  db,
  currentUser,
  onSaveDailyAttendance,
  onSaveMatrixAttendance,
  onOpenBio,
}) => {
  const schoolClasses = useMemo(() => {
    const base = getSchoolClasses(db.settings);
    const seen = new Set(base.map((c) => normalizeClassKey(c)));
    const extra: string[] = [];
    db.students.forEach((s) => {
      const clean = String(s.kelas || '').trim().replace(/\s+/g, ' ');
      const key = normalizeClassKey(clean);
      if (clean && !seen.has(key)) {
        seen.add(key);
        extra.push(clean);
      }
    });
    return [...base, ...extra];
  }, [db.settings, db.students]);
  const allowedClasses = useMemo(() => {
    if (currentUser.role === 'sekretaris' && currentUser.kelas) {
      return [currentUser.kelas];
    }
    if (
      currentUser.role === 'guru_bk' &&
      (currentUser.assignedClasses?.length || 0) > 0
    ) {
      return currentUser.assignedClasses!;
    }
    return schoolClasses;
  }, [currentUser, schoolClasses]);

  const [subTab, setSubTab] = useState<'input' | 'matrix'>('input');
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoDate());
  const [selectedClass, setSelectedClass] = useState(allowedClasses[0] || 'X-1');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [matrixPaperSize, setMatrixPaperSize] = useState<PrintPaperSize>(() =>
    resolvePaperSize(db.settings)
  );
  const [matrixOrientation, setMatrixOrientation] = useState<PrintOrientation>(
    db.settings.printOrientation || 'landscape'
  );
  const [matrixEdits, setMatrixEdits] = useState<
    Record<string, { status: AttendanceCode; keterangan: string }>
  >({});
  const [addedMatrixDates, setAddedMatrixDates] = useState<string[]>([]);
  const [newMatrixDate, setNewMatrixDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [activeMatrixCell, setActiveMatrixCell] = useState<{
    date: string;
    studentId: string;
  } | null>(null);
  const [matrixStartDate, setMatrixStartDate] = useState<string>('');
  const [matrixEndDate, setMatrixEndDate] = useState<string>('');
  const [activeDatePreset, setActiveDatePreset] = useState<
    'all' | '7d' | '30d' | 'month' | 'custom'
  >('all');

  useEffect(() => {
    if (!allowedClasses.includes(selectedClass) && allowedClasses.length > 0) {
      setSelectedClass(allowedClasses[0]);
    }
  }, [allowedClasses, selectedClass]);

  useEffect(() => {
    setMatrixEdits({});
    setAddedMatrixDates([]);
    setActiveMatrixCell(null);
  }, [selectedClass]);

  const selectedClassKey = useMemo(
    () => normalizeClassKey(selectedClass),
    [selectedClass]
  );

  const classStudents = useMemo(
    () =>
      db.students
        .filter(
          (s) =>
            normalizeClassKey(s.kelas) === selectedClassKey &&
            s.status === 'Aktif'
        )
        .sort((a, b) => a.noAbsen - b.noAbsen),
    [db.students, selectedClassKey]
  );

  const [draftMap, setDraftMap] = useState<
    Record<string, { status: AttendanceCode; keterangan: string }>
  >({});

  useEffect(() => {
    const next: Record<string, { status: AttendanceCode; keterangan: string }> = {};
    classStudents.forEach((stu) => {
      const existing = db.attendance.find(
        (a) => a.date === selectedDate && a.studentId === stu.id
      );
      next[stu.id] = {
        status: existing?.status || 'H',
        keterangan: existing?.keterangan || '',
      };
    });
    setDraftMap(next);
  }, [classStudents, db.attendance, selectedDate]);

  const handleSetAllPresent = () => {
    setDraftMap((prev) => {
      const next = { ...prev };
      classStudents.forEach((s) => {
        next[s.id] = { status: 'H', keterangan: prev[s.id]?.keterangan || '' };
      });
      return next;
    });
  };

  const handleSave = () => {
    const entries = classStudents.map((s) => ({
      studentId: s.id,
      status: draftMap[s.id]?.status || 'H',
      keterangan: draftMap[s.id]?.keterangan || '',
    }));
    onSaveDailyAttendance(selectedDate, selectedClass, entries);
    setSavedNotice(
      `Absensi kelas ${selectedClass} tanggal ${selectedDate} berhasil disimpan & disinkronkan.`
    );
    setTimeout(() => setSavedNotice(null), 3500);
  };

  // Matrix Data
  const allMatrixDates = useMemo(() => {
    const set = new Set<string>(addedMatrixDates);
    db.attendance
      .filter((a) => normalizeClassKey(a.kelas) === selectedClassKey)
      .forEach((a) => set.add(a.date));
    return Array.from(set).sort();
  }, [db.attendance, selectedClassKey, addedMatrixDates]);

  const matrixDates = useMemo(() => {
    return allMatrixDates.filter((d) => {
      if (matrixStartDate && d < matrixStartDate) return false;
      if (matrixEndDate && d > matrixEndDate) return false;
      return true;
    });
  }, [allMatrixDates, matrixStartDate, matrixEndDate]);

  useEffect(() => {
    if (activeMatrixCell && !matrixDates.includes(activeMatrixCell.date)) {
      setActiveMatrixCell(null);
    }
  }, [activeMatrixCell, matrixDates]);

  const applyDatePreset = (preset: 'all' | '7d' | '30d' | 'month') => {
    setActiveDatePreset(preset);
    if (preset === 'all') {
      setMatrixStartDate('');
      setMatrixEndDate('');
      return;
    }
    const anchorStr =
      allMatrixDates[allMatrixDates.length - 1] ||
      new Date().toISOString().slice(0, 10);
    const anchorDate = new Date(`${anchorStr}T00:00:00`);
    if (Number.isNaN(anchorDate.getTime())) {
      setMatrixStartDate('');
      setMatrixEndDate('');
      return;
    }
    if (preset === '7d') {
      const start = new Date(anchorDate);
      start.setDate(start.getDate() - 6);
      setMatrixStartDate(start.toISOString().slice(0, 10));
      setMatrixEndDate(anchorStr);
    } else if (preset === '30d') {
      const start = new Date(anchorDate);
      start.setDate(start.getDate() - 29);
      setMatrixStartDate(start.toISOString().slice(0, 10));
      setMatrixEndDate(anchorStr);
    } else if (preset === 'month') {
      setMatrixStartDate(`${anchorStr.slice(0, 7)}-01`);
      setMatrixEndDate(anchorStr);
    }
  };

  const handleResetMatrixFilters = () => {
    setMatrixStartDate('');
    setMatrixEndDate('');
    setActiveDatePreset('all');
  };

  const attendanceLookup = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    db.attendance
      .filter((a) => normalizeClassKey(a.kelas) === selectedClassKey)
      .forEach((a) => map.set(`${a.studentId}__${a.date}`, a));
    return map;
  }, [db.attendance, selectedClassKey]);

  const matrixRows = useMemo(() => {
    return classStudents.map((stu) => {
      const counts: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, D: 0 };
      const byDate: Record<string, AttendanceCode | '-'> = {};
      matrixDates.forEach((d) => {
        const editKey = `${d}__${stu.id}`;
        const edited = matrixEdits[editKey];
        const rec = attendanceLookup.get(`${stu.id}__${d}`);
        const effectiveStatus = edited?.status ?? rec?.status;
        if (effectiveStatus) {
          byDate[d] = effectiveStatus;
          counts[effectiveStatus]++;
        } else {
          byDate[d] = '-';
        }
      });
      const total = counts.H + counts.S + counts.I + counts.A + counts.D;
      const pct = total > 0 ? Math.round((counts.H / total) * 100) : 100;
      return { student: stu, byDate, counts, pct };
    });
  }, [classStudents, matrixDates, attendanceLookup, matrixEdits]);

  const setMatrixCellEdit = (
    date: string,
    studentId: string,
    status: AttendanceCode,
    keterangan?: string
  ) => {
    const key = `${date}__${studentId}`;
    const existing = attendanceLookup.get(`${studentId}__${date}`);
    setMatrixEdits((prev) => ({
      ...prev,
      [key]: {
        status,
        keterangan:
          keterangan !== undefined
            ? keterangan
            : prev[key]?.keterangan ?? existing?.keterangan ?? '',
      },
    }));
  };

  const handleCycleMatrixCell = (date: string, studentId: string) => {
    const key = `${date}__${studentId}`;
    const currentStatus =
      matrixEdits[key]?.status ?? attendanceLookup.get(`${studentId}__${date}`)?.status;
    const order: AttendanceCode[] = ['H', 'S', 'I', 'A', 'D'];
    const nextStatus = currentStatus
      ? order[(order.indexOf(currentStatus) + 1) % order.length]
      : 'H';
    setMatrixCellEdit(date, studentId, nextStatus);
    setActiveMatrixCell({ date, studentId });
  };

  const handleAddMatrixDateColumn = () => {
    if (!newMatrixDate) return;
    if (!allMatrixDates.includes(newMatrixDate)) {
      setAddedMatrixDates((prev) => [...prev, newMatrixDate]);
      setMatrixEdits((prev) => {
        const next = { ...prev };
        classStudents.forEach((stu) => {
          const key = `${newMatrixDate}__${stu.id}`;
          if (!next[key]) {
            next[key] = { status: 'H', keterangan: '' };
          }
        });
        return next;
      });
    }
    if (
      (matrixStartDate && newMatrixDate < matrixStartDate) ||
      (matrixEndDate && newMatrixDate > matrixEndDate)
    ) {
      handleResetMatrixFilters();
    }
  };

  const handleSaveMatrixEdits = () => {
    const entries = Object.entries(matrixEdits);
    if (entries.length === 0 || !onSaveMatrixAttendance) return;
    const updates = entries.map(([key, val]) => {
      const sepIdx = key.indexOf('__');
      const date = key.slice(0, sepIdx);
      const studentId = key.slice(sepIdx + 2);
      return {
        date,
        studentId,
        status: val.status,
        keterangan: val.keterangan,
      };
    });
    onSaveMatrixAttendance(selectedClass, updates);
    setMatrixEdits({});
    setAddedMatrixDates([]);
    setActiveMatrixCell(null);
    setSavedNotice(
      `${updates.length} sel matriks kehadiran kelas ${selectedClass} berhasil disimpan & disinkronkan.`
    );
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const dirtyMatrixCount = Object.keys(matrixEdits).length;
  const activeStudentObj = activeMatrixCell
    ? classStudents.find((s) => s.id === activeMatrixCell.studentId) || null
    : null;
  const activeCellCurrent = activeMatrixCell
    ? matrixEdits[`${activeMatrixCell.date}__${activeMatrixCell.studentId}`] || {
        status:
          attendanceLookup.get(
            `${activeMatrixCell.studentId}__${activeMatrixCell.date}`
          )?.status || 'H',
        keterangan:
          attendanceLookup.get(
            `${activeMatrixCell.studentId}__${activeMatrixCell.date}`
          )?.keterangan || '',
      }
    : null;

  const buildMatrixExportSection = () => {
    const headers = [
      'No',
      'NIS',
      'Nama Siswa',
      ...matrixDates.map((d) => d.slice(5)),
      'H',
      'S',
      'I',
      'A',
      'D',
      'Persentase (%)',
    ];
    const rows = matrixRows.map((r) => [
      r.student.noAbsen,
      r.student.nis,
      r.student.nama,
      ...matrixDates.map((d) => r.byDate[d]),
      r.counts.H,
      r.counts.S,
      r.counts.I,
      r.counts.A,
      r.counts.D,
      `${r.pct}%`,
    ]);
    return {
      title: `Matriks Kehadiran Kelas ${selectedClass}`,
      headers,
      rows,
    };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Kehadiran Siswa & Rekap Matriks
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Input absensi harian (H/S/I/A/D) dan pantau riwayat matriks horizontal per kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab('input')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === 'input'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Kehadiran Harian
            </button>
            <button
              type="button"
              onClick={() => setSubTab('matrix')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === 'matrix'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Riwayat Matriks Horizontal
            </button>
          </div>

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            disabled={allowedClasses.length === 1}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
          >
            {allowedClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>
        </div>
      </div>

      {subTab === 'input' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="mr-2 text-xs font-semibold text-slate-700">
                  Tanggal Pertemuan:
                </label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={handleSetAllPresent}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Tandai Semua Hadir (H)
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 sm:w-auto"
            >
              <Save className="h-4 w-4" />
              Simpan Kehadiran Harian
            </button>
          </div>

          {savedNotice && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {savedNotice}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 font-semibold">No</th>
                  <th className="px-3 py-2.5 font-semibold">NIS</th>
                  <th className="px-3 py-2.5 font-semibold">Nama Siswa</th>
                  <th className="px-3 py-2.5 font-semibold">
                    Status (H / S / I / A / D)
                  </th>
                  <th className="px-3 py-2.5 font-semibold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.map((stu) => {
                  const current = draftMap[stu.id] || { status: 'H', keterangan: '' };
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600">
                        {stu.noAbsen}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600">
                        {stu.nis}
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenBio({ kind: 'student', id: stu.id })}
                          className="font-semibold text-slate-900 hover:text-teal-700 hover:underline"
                        >
                          {stu.nama}
                        </button>
                        {stu.isSekretaris && (
                          <span className="ml-2 text-[11px] font-medium text-teal-700">
                            · Sekretaris
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {CODE_OPTIONS.map((opt) => {
                            const active = current.status === opt.code;
                            return (
                              <button
                                key={opt.code}
                                type="button"
                                title={opt.label}
                                onClick={() =>
                                  setDraftMap((prev) => ({
                                    ...prev,
                                    [stu.id]: {
                                      status: opt.code,
                                      keterangan: prev[stu.id]?.keterangan || '',
                                    },
                                  }))
                                }
                                className={`h-8 w-8 rounded-md border font-mono text-xs font-bold transition-colors ${
                                  active
                                    ? opt.activeClass
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {opt.code}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          value={current.keterangan}
                          onChange={(e) =>
                            setDraftMap((prev) => ({
                              ...prev,
                              [stu.id]: {
                                status: prev[stu.id]?.status || 'H',
                                keterangan: e.target.value,
                              },
                            }))
                          }
                          placeholder="Catatan opsional..."
                          className="w-full min-w-[180px] rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          {/* Quick Filter Bar: Kelas & Rentang Tanggal */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Filter className="h-3.5 w-3.5 text-teal-700" />
                <span>Filter Cepat Matriks Absensi</span>
              </div>
              {(matrixStartDate || matrixEndDate) && (
                <button
                  type="button"
                  onClick={handleResetMatrixFilters}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Rentang Tanggal
                </button>
              )}
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-12">
              {/* Filter Kelas */}
              <div className="space-y-1.5 lg:col-span-6">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="matrix-quick-class"
                    className="text-[11px] font-semibold text-slate-600"
                  >
                    Filter Kelas
                  </label>
                  <select
                    id="matrix-quick-class"
                    value={selectedClass}
                    onChange={(e) => setSelectedClass(e.target.value)}
                    disabled={allowedClasses.length === 1}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 disabled:bg-slate-100"
                  >
                    {allowedClasses.map((k) => (
                      <option key={k} value={k}>
                        Kelas {k}
                      </option>
                    ))}
                  </select>
                </div>
                {allowedClasses.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {allowedClasses.map((k) => {
                      const active = k === selectedClass;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSelectedClass(k)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'border-teal-700 bg-teal-700 text-white shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/60'
                          }`}
                        >
                          {k}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Filter Rentang Tanggal */}
              <div className="space-y-1.5 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Calendar className="h-3 w-3 text-teal-700" />
                    Rentang Tanggal
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'Semua' },
                        { id: '7d', label: '7 Hari Terakhir' },
                        { id: '30d', label: '30 Hari Terakhir' },
                        { id: 'month', label: 'Bulan Ini' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyDatePreset(preset.id)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          activeDatePreset === preset.id
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 min-w-[145px]">
                    <span className="text-[11px] font-medium text-slate-500">Dari:</span>
                    <input
                      type="date"
                      aria-label="Filter tanggal mulai matriks"
                      value={matrixStartDate}
                      max={matrixEndDate || undefined}
                      onChange={(e) => {
                        setMatrixStartDate(e.target.value);
                        setActiveDatePreset(
                          e.target.value || matrixEndDate ? 'custom' : 'all'
                        );
                      }}
                      className="w-full bg-transparent font-mono text-[11px] text-slate-800 focus:outline-none"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">s.d.</span>
                  <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 min-w-[145px]">
                    <span className="text-[11px] font-medium text-slate-500">Sampai:</span>
                    <input
                      type="date"
                      aria-label="Filter tanggal akhir matriks"
                      value={matrixEndDate}
                      min={matrixStartDate || undefined}
                      onChange={(e) => {
                        setMatrixEndDate(e.target.value);
                        setActiveDatePreset(
                          matrixStartDate || e.target.value ? 'custom' : 'all'
                        );
                      }}
                      className="w-full bg-transparent font-mono text-[11px] text-slate-800 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="text-xs text-slate-600">
                Menampilkan{' '}
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {matrixDates.length}
                </span>{' '}
                {matrixDates.length !== allMatrixDates.length && (
                  <>
                    dari{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {allMatrixDates.length}
                    </span>{' '}
                  </>
                )}
                tanggal pertemuan untuk kelas{' '}
                <span className="font-semibold text-slate-900">{selectedClass}</span>
                {(matrixStartDate || matrixEndDate) && (
                  <span className="ml-1 font-mono text-[11px] text-teal-700">
                    ({matrixStartDate || 'awal'} s.d. {matrixEndDate || 'akhir'})
                  </span>
                )}
                .
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Klik sel tanggal mana saja untuk mengedit status (H/S/I/A/D) &amp; keterangan langsung per kelas.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onSaveMatrixAttendance && (
                <>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                    <input
                      type="date"
                      value={newMatrixDate}
                      onChange={(e) => setNewMatrixDate(e.target.value)}
                      className="bg-transparent font-mono text-[11px] text-slate-800 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddMatrixDateColumn}
                      className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-semibold text-teal-700 shadow-2xs hover:bg-teal-50"
                    >
                      <Plus className="h-3 w-3" /> Kolom Tanggal
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMatrixEdits}
                    disabled={dirtyMatrixCount === 0}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      dirtyMatrixCount > 0
                        ? 'bg-teal-700 text-white hover:bg-teal-800'
                        : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                    }`}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Simpan Perubahan Matriks {dirtyMatrixCount > 0 ? `(${dirtyMatrixCount})` : ''}
                  </button>
                </>
              )}

              <select
                value={matrixPaperSize}
                onChange={(e) =>
                  setMatrixPaperSize(e.target.value as PrintPaperSize)
                }
                aria-label="Jenis Kertas Ekspor Matriks"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                {PAPER_SIZE_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortLabel}
                  </option>
                ))}
              </select>
              <select
                value={matrixOrientation}
                onChange={(e) =>
                  setMatrixOrientation(e.target.value as PrintOrientation)
                }
                aria-label="Orientasi Cetak Matriks"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  const sec = buildMatrixExportSection();
                  exportRowsToCsv(`rekap-kehadiran-${selectedClass}`, sec.headers, sec.rows);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  const sec = buildMatrixExportSection();
                  exportSectionsToExcel(`rekap-kehadiran-${selectedClass}`, [sec]);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> XLS
              </button>
              <button
                type="button"
                onClick={() => {
                  const sec = buildMatrixExportSection();
                  void exportSectionsToPdf(
                    `rekap-kehadiran-${selectedClass}`,
                    `Rekap Kehadiran Matriks Kelas ${selectedClass}`,
                    `Periode Pertemuan: ${matrixDates[0] || '-'} s.d. ${
                      matrixDates[matrixDates.length - 1] || '-'
                    }`,
                    applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                    [sec],
                    matrixOrientation,
                    undefined,
                    matrixPaperSize
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-rose-700" /> PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  const sec = buildMatrixExportSection();
                  void exportSectionsToWord(
                    `rekap-kehadiran-${selectedClass}`,
                    `Rekap Kehadiran Matriks Kelas ${selectedClass}`,
                    `Periode Pertemuan: ${matrixDates[0] || '-'} s.d. ${
                      matrixDates[matrixDates.length - 1] || '-'
                    }`,
                    applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                    [sec],
                    matrixOrientation,
                    undefined,
                    matrixPaperSize
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-blue-700" /> Word
              </button>
            </div>
          </div>

          {savedNotice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {savedNotice}
            </div>
          )}

          {activeMatrixCell && activeStudentObj && activeCellCurrent && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                <span className="font-bold text-slate-900">
                  {activeStudentObj.nama}
                </span>
                <span className="font-mono text-[11px] text-slate-600">
                  ({activeMatrixCell.date})
                </span>
                <div className="flex items-center gap-1">
                  {CODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() =>
                        setMatrixCellEdit(
                          activeMatrixCell.date,
                          activeMatrixCell.studentId,
                          opt.code
                        )
                      }
                      className={`h-7 w-7 rounded border font-mono text-[11px] font-bold transition-colors ${
                        activeCellCurrent.status === opt.code
                          ? opt.activeClass
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                      title={opt.label}
                    >
                      {opt.code}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-1 items-center gap-2 sm:max-w-sm">
                <input
                  type="text"
                  value={activeCellCurrent.keterangan}
                  onChange={(e) =>
                    setMatrixCellEdit(
                      activeMatrixCell.date,
                      activeMatrixCell.studentId,
                      activeCellCurrent.status,
                      e.target.value
                    )
                  }
                  placeholder="Keterangan sel ini..."
                  className="w-full rounded-md border border-teal-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setActiveMatrixCell(null)}
                  className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}

          {matrixDates.length === 0 && classStudents.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
              <span>
                {matrixStartDate || matrixEndDate ? (
                  <>
                    Tidak ada catatan tanggal pertemuan pada rentang filter ini untuk kelas{' '}
                    <span className="font-semibold">{selectedClass}</span>. Daftar siswa tetap ditampilkan di bawah.
                  </>
                ) : (
                  <>
                    Belum ada catatan tanggal pertemuan tersimpan untuk kelas{' '}
                    <span className="font-semibold">{selectedClass}</span>. Klik{' '}
                    <span className="font-semibold">+ Kolom Tanggal</span> atau isi melalui tab{' '}
                    <span className="font-semibold">Input Kehadiran Harian</span>.
                  </>
                )}
              </span>
              {(matrixStartDate || matrixEndDate) ? (
                <button
                  type="button"
                  onClick={handleResetMatrixFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Tampilkan Semua Tanggal
                </button>
              ) : onSaveMatrixAttendance ? (
                <button
                  type="button"
                  onClick={handleAddMatrixDateColumn}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                >
                  <Plus className="h-3 w-3" />
                  Tambah Kolom ({newMatrixDate})
                </button>
              ) : null}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="sticky left-0 z-10 w-9 bg-slate-50 px-2 py-2.5 font-semibold sm:w-10 sm:px-3">
                    No
                  </th>
                  <th className="sticky left-9 z-10 min-w-[130px] bg-slate-50 px-2.5 py-2.5 font-semibold sm:left-10 sm:min-w-[170px] sm:px-3">
                    Nama Siswa
                  </th>
                  {matrixDates.map((d) => (
                    <th
                      key={d}
                      className="px-2 py-2.5 text-center font-mono font-semibold tabular-nums whitespace-nowrap"
                    >
                      <div>{d.slice(5).split('-').reverse().join('/')}</div>
                      {onSaveMatrixAttendance && (
                        <button
                          type="button"
                          onClick={() => {
                            classStudents.forEach((stu) =>
                              setMatrixCellEdit(d, stu.id, 'H')
                            );
                          }}
                          title="Tandai semua Hadir (H) pada tanggal ini"
                          className="mt-0.5 text-[9px] font-semibold text-teal-700 hover:underline"
                        >
                          Semua H
                        </button>
                      )}
                    </th>
                  ))}
                  <th className="bg-emerald-50/70 px-2.5 py-2.5 text-center font-mono font-bold text-emerald-800">
                    H
                  </th>
                  <th className="bg-sky-50/70 px-2.5 py-2.5 text-center font-mono font-bold text-sky-800">
                    S
                  </th>
                  <th className="bg-amber-50/70 px-2.5 py-2.5 text-center font-mono font-bold text-amber-800">
                    I
                  </th>
                  <th className="bg-rose-50/70 px-2.5 py-2.5 text-center font-mono font-bold text-rose-800">
                    A
                  </th>
                  <th className="bg-indigo-50/70 px-2.5 py-2.5 text-center font-mono font-bold text-indigo-800">
                    D
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                    Kehadiran (%)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8 + matrixDates.length}
                      className="px-4 py-8 text-center text-xs text-slate-500"
                    >
                      Belum ada data siswa aktif pada kelas{' '}
                      <span className="font-semibold text-slate-700">{selectedClass}</span>.
                    </td>
                  </tr>
                ) : (
                  matrixRows.map((row) => (
                    <tr key={row.student.id} className="hover:bg-slate-50">
                      <td className="sticky left-0 z-10 w-9 bg-white px-2 py-2 font-mono tabular-nums text-slate-600 sm:w-10 sm:px-3">
                        {row.student.noAbsen}
                      </td>
                      <td className="sticky left-9 z-10 bg-white px-2.5 py-2 sm:left-10 sm:px-3">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenBio({ kind: 'student', id: row.student.id })
                          }
                          className="font-semibold text-slate-900 hover:text-teal-700 hover:underline whitespace-nowrap"
                        >
                          {row.student.nama}
                        </button>
                      </td>
                      {matrixDates.map((d) => {
                        const code = row.byDate[d];
                        const editKey = `${d}__${row.student.id}`;
                        const isEdited = Boolean(matrixEdits[editKey]);
                        const isSelected =
                          activeMatrixCell?.date === d &&
                          activeMatrixCell?.studentId === row.student.id;
                        const colorClass =
                          code === 'H'
                            ? 'text-emerald-700'
                            : code === 'S'
                            ? 'text-sky-700'
                            : code === 'I'
                            ? 'text-amber-700'
                            : code === 'A'
                            ? 'text-rose-700 font-bold'
                            : code === 'D'
                            ? 'text-indigo-700'
                            : 'text-slate-400';
                        return (
                          <td
                            key={d}
                            className="px-1.5 py-1.5 text-center font-mono font-semibold"
                          >
                            {onSaveMatrixAttendance ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isSelected) {
                                    handleCycleMatrixCell(d, row.student.id);
                                  } else {
                                    setActiveMatrixCell({ date: d, studentId: row.student.id });
                                  }
                                }}
                                onDoubleClick={() => handleCycleMatrixCell(d, row.student.id)}
                                title="Klik untuk pilih & edit, klik lagi/klik ganda untuk ubah status cepat"
                                className={`h-7 min-w-[28px] rounded border px-1.5 font-mono text-xs transition-all ${colorClass} ${
                                  isSelected
                                    ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-500/30'
                                    : isEdited
                                    ? 'border-amber-400 bg-amber-50/70'
                                    : 'border-transparent hover:border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {code}
                              </button>
                            ) : (
                              <span className={colorClass}>{code}</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="bg-emerald-50/30 px-2.5 py-2 text-center font-mono tabular-nums font-semibold text-emerald-800">
                        {row.counts.H}
                      </td>
                      <td className="bg-sky-50/30 px-2.5 py-2 text-center font-mono tabular-nums font-semibold text-sky-800">
                        {row.counts.S}
                      </td>
                      <td className="bg-amber-50/30 px-2.5 py-2 text-center font-mono tabular-nums font-semibold text-amber-800">
                        {row.counts.I}
                      </td>
                      <td className="bg-rose-50/30 px-2.5 py-2 text-center font-mono tabular-nums font-semibold text-rose-800">
                        {row.counts.A}
                      </td>
                      <td className="bg-indigo-50/30 px-2.5 py-2 text-center font-mono tabular-nums font-semibold text-indigo-800">
                        {row.counts.D}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900">
                        {row.pct}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
