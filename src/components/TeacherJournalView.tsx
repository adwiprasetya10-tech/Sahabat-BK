import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BK_JOURNAL_SUBJECTS } from '../data/seedData';
import { authHeaders } from '../services/apiClient';
import { getSchoolClasses } from '../utils/classUtils';
import {
  AttendanceCode,
  BioTarget,
  BkJournalAttendanceItem,
  BkJournalEntry,
  BkJournalSummary,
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
  ReportSection,
} from '../utils/exportUtils';
import { PAPER_SIZE_LIST, resolvePaperSize } from '../utils/paperUtils';
import { applyActiveUserToSettings } from '../utils/signatureUtils';

interface TeacherJournalViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onSaveJournal: (
    payload: Omit<BkJournalEntry, 'id' | 'updatedAt' | 'createdBy'>,
    editingId?: string | null
  ) => void;
  onDeleteJournal: (id: string) => void;
  onOpenBio: (target: BioTarget) => void;
  onOpenOfficialReport: () => void;
}

const CODE_OPTIONS: {
  code: AttendanceCode;
  label: string;
  activeClass: string;
  badgeClass: string;
}[] = [
  {
    code: 'H',
    label: 'Hadir',
    activeClass: 'bg-emerald-600 text-white border-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    code: 'S',
    label: 'Sakit',
    activeClass: 'bg-sky-600 text-white border-sky-600',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    code: 'I',
    label: 'Izin',
    activeClass: 'bg-amber-600 text-white border-amber-600',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  {
    code: 'A',
    label: 'Alpha',
    activeClass: 'bg-rose-600 text-white border-rose-600',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    code: 'D',
    label: 'Dispensasi',
    activeClass: 'bg-indigo-600 text-white border-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
];

const JAM_KE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const JAM_KE_PRESETS = ['1 - 2', '3 - 4', '5 - 6', '7 - 8', '9 - 10'];

const parseJamKeSelection = (raw: string): number[] => {
  const selected = new Set<number>();
  const parts = raw
    .split(/[,;&]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d{1,2})\s*[-–—]\s*(\d{1,2})$/);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(10, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(10, Number(rangeMatch[2])));
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      for (let n = lo; n <= hi; n++) selected.add(n);
    } else {
      const singleMatch = part.match(/^(\d{1,2})$/);
      if (singleMatch) {
        const n = Number(singleMatch[1]);
        if (n >= 1 && n <= 10) selected.add(n);
      }
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
};

const formatJamKeSelection = (nums: number[]): string => {
  if (nums.length === 0) return '';
  const sorted = Array.from(new Set(nums))
    .filter((n) => n >= 1 && n <= 10)
    .sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start} - ${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start} - ${prev}`);
  return ranges.join(', ');
};

export const TeacherJournalView: React.FC<TeacherJournalViewProps> = ({
  db,
  currentUser,
  onSaveJournal,
  onDeleteJournal,
  onOpenBio,
  onOpenOfficialReport,
}) => {
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);
  const allowedClasses = useMemo(() => {
    if (
      currentUser.role === 'guru_bk' &&
      (currentUser.assignedClasses?.length || 0) > 0
    ) {
      return currentUser.assignedClasses!;
    }
    return schoolClasses;
  }, [currentUser, schoolClasses]);

  const journals = db.bkJournals || [];

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tanggal, setTanggal] = useState('2026-11-21');
  const [jamKe, setJamKe] = useState('1 - 2');
  const [jamDropdownOpen, setJamDropdownOpen] = useState(false);
  const jamDropdownRef = useRef<HTMLDivElement>(null);
  const selectedJamNumbers = useMemo(() => parseJamKeSelection(jamKe), [jamKe]);
  const [selectedClass, setSelectedClass] = useState(allowedClasses[0] || 'X-1');
  const [mapel, setMapel] = useState('BK');
  const [materiPokok, setMateriPokok] = useState('');
  const [kegiatanKelas, setKegiatanKelas] = useState('');
  const [counselorId, setCounselorId] = useState(
    currentUser.role === 'guru_bk' && currentUser.linkedId
      ? currentUser.linkedId
      : db.counselors[0]?.id || ''
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!jamDropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        jamDropdownRef.current &&
        !jamDropdownRef.current.contains(event.target as Node)
      ) {
        setJamDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setJamDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [jamDropdownOpen]);

  const handleToggleJamNumber = (num: number) => {
    const exists = selectedJamNumbers.includes(num);
    const next = exists
      ? selectedJamNumbers.filter((n) => n !== num)
      : [...selectedJamNumbers, num].sort((a, b) => a - b);
    setJamKe(formatJamKeSelection(next));
  };

  useEffect(() => {
    if (!allowedClasses.includes(selectedClass) && allowedClasses.length > 0) {
      setSelectedClass(allowedClasses[0]);
    }
  }, [allowedClasses, selectedClass]);

  const handleGenerateJournalAi = async () => {
    if (!materiPokok.trim()) {
      setAiError('Isi Materi Pokok terlebih dahulu sebelum meminta bantuan AI.');
      return;
    }
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/report', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode: 'bk_journal',
          context: {
            kelas: selectedClass,
            mapel,
            jamKe,
            materiPokok: materiPokok.trim(),
          },
        }),
      });
      const data = (await res.json()) as { kegiatanKelas?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyusun kegiatan kelas dengan AI.');
      }
      if (data.kegiatanKelas) {
        setKegiatanKelas(data.kegiatanKelas);
      }
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Gagal menghubungi asisten penulisan AI.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  // Student attendance draft right below journal fields
  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.kelas === selectedClass && s.status === 'Aktif')
        .sort((a, b) => a.noAbsen - b.noAbsen),
    [db.students, selectedClass]
  );

  const [draftAttendance, setDraftAttendance] = useState<
    Record<string, { status: AttendanceCode; keterangan: string }>
  >({});

  // Sync draft attendance when class/date changes (unless editing an existing journal entry)
  useEffect(() => {
    if (editingId) return;
    const next: Record<string, { status: AttendanceCode; keterangan: string }> = {};
    classStudents.forEach((stu) => {
      const existing = db.attendance.find(
        (a) => a.date === tanggal && a.studentId === stu.id
      );
      next[stu.id] = {
        status: existing?.status || 'H',
        keterangan: existing?.keterangan || '',
      };
    });
    setDraftAttendance(next);
  }, [classStudents, db.attendance, tanggal, editingId]);

  const syncFromDailyAttendance = () => {
    const next: Record<string, { status: AttendanceCode; keterangan: string }> = {};
    classStudents.forEach((stu) => {
      const existing = db.attendance.find(
        (a) => a.date === tanggal && a.studentId === stu.id
      );
      next[stu.id] = {
        status: existing?.status || 'H',
        keterangan: existing?.keterangan || '',
      };
    });
    setDraftAttendance(next);
  };

  const handleSetAllPresent = () => {
    setDraftAttendance((prev) => {
      const next = { ...prev };
      classStudents.forEach((stu) => {
        next[stu.id] = {
          status: 'H',
          keterangan: prev[stu.id]?.keterangan || '',
        };
      });
      return next;
    });
  };

  const liveSummary = useMemo<BkJournalSummary>(() => {
    const s: BkJournalSummary = {
      H: 0,
      S: 0,
      I: 0,
      A: 0,
      D: 0,
      total: classStudents.length,
    };
    classStudents.forEach((stu) => {
      const st = draftAttendance[stu.id]?.status || 'H';
      s[st]++;
    });
    return s;
  }, [classStudents, draftAttendance]);

  const resetForm = () => {
    setEditingId(null);
    setJamKe('1 - 2');
    setJamDropdownOpen(false);
    setMapel('BK');
    setMateriPokok('');
    setKegiatanKelas('');
    setCounselorId(
      currentUser.role === 'guru_bk' && currentUser.linkedId
        ? currentUser.linkedId
        : db.counselors[0]?.id || ''
    );
  };

  const handleStartEdit = (entry: BkJournalEntry) => {
    setEditingId(entry.id);
    setTanggal(entry.tanggal);
    setJamKe(entry.jamKe);
    setSelectedClass(entry.kelas);
    setMapel(entry.mapel || 'BK');
    setMateriPokok(entry.materiPokok);
    setKegiatanKelas(entry.kegiatanKelas);
    setCounselorId(entry.counselorId || db.counselors[0]?.id || '');

    const studentsInEntryClass = db.students
      .filter((s) => s.kelas === entry.kelas && s.status === 'Aktif')
      .sort((a, b) => a.noAbsen - b.noAbsen);
    const next: Record<string, { status: AttendanceCode; keterangan: string }> = {};
    studentsInEntryClass.forEach((stu) => {
      const saved = entry.attendanceEntries.find((a) => a.studentId === stu.id);
      next[stu.id] = {
        status: saved?.status || 'H',
        keterangan: saved?.keterangan || '',
      };
    });
    setDraftAttendance(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!materiPokok.trim()) return;
    if (!jamKe.trim()) {
      setJamDropdownOpen(true);
      return;
    }

    const counselor =
      db.counselors.find((c) => c.id === counselorId) || db.counselors[0];

    const attendanceEntries: BkJournalAttendanceItem[] = classStudents.map((stu) => {
      const item = draftAttendance[stu.id] || { status: 'H', keterangan: '' };
      return {
        studentId: stu.id,
        nis: stu.nis,
        studentName: stu.nama,
        status: item.status,
        keterangan: item.keterangan.trim(),
      };
    });

    const summary = attendanceEntries.reduce<BkJournalSummary>(
      (acc, cur) => {
        acc[cur.status]++;
        acc.total++;
        return acc;
      },
      { H: 0, S: 0, I: 0, A: 0, D: 0, total: 0 }
    );

    onSaveJournal(
      {
        tanggal,
        jamKe: jamKe.trim() || '1 - 2',
        kelas: selectedClass,
        mapel: mapel.trim() || 'BK',
        materiPokok: materiPokok.trim(),
        kegiatanKelas: kegiatanKelas.trim() || '-',
        counselorId: counselor?.id || '',
        counselorName: counselor?.nama || currentUser.name,
        attendanceEntries,
        summary,
      },
      editingId
    );

    setSavedNotice(
      editingId
        ? `Jurnal Guru BK kelas ${selectedClass} (${tanggal}) & presensi ${summary.total} siswa berhasil diperbarui.`
        : `Jurnal Guru BK kelas ${selectedClass} (${tanggal}) & presensi ${summary.total} siswa berhasil disimpan dan disinkronkan.`
    );
    resetForm();
    setTimeout(() => setSavedNotice(null), 4000);
  };

  // History Filters & Export controls
  const [filterClass, setFilterClass] = useState<string>('ALL');
  const [filterMapel, setFilterMapel] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedJournalId, setExpandedJournalId] = useState<string | null>(null);
  const [exportPaperSize, setExportPaperSize] = useState<PrintPaperSize>(() =>
    resolvePaperSize(db.settings)
  );
  const [exportOrientation, setExportOrientation] = useState<PrintOrientation>(
    db.settings.printOrientation || 'portrait'
  );

  const visibleJournals = useMemo(() => {
    return journals
      .filter((j) => {
        if (!allowedClasses.includes(j.kelas)) return false;
        if (filterClass !== 'ALL' && j.kelas !== filterClass) return false;
        if (filterMapel !== 'ALL' && j.mapel !== filterMapel) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            j.materiPokok.toLowerCase().includes(q) ||
            j.kegiatanKelas.toLowerCase().includes(q) ||
            j.counselorName.toLowerCase().includes(q) ||
            j.kelas.toLowerCase().includes(q) ||
            j.mapel.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        b.tanggal === a.tanggal
          ? b.updatedAt.localeCompare(a.updatedAt)
          : b.tanggal.localeCompare(a.tanggal)
      );
  }, [journals, allowedClasses, filterClass, filterMapel, searchQuery]);

  const exportSections = useMemo<ReportSection[]>(() => {
    return [
      {
        title: 'Laporan Jurnal Mengajar & Layanan Kelas Guru BK',
        headers: [
          'Tanggal',
          'Jam Ke',
          'Kelas',
          'Mapel',
          'Materi Pokok',
          'Kegiatan Kelas',
          'Guru BK',
          'Presensi (H/S/I/A/D)',
        ],
        rows: visibleJournals.map((j) => [
          j.tanggal,
          j.jamKe,
          j.kelas,
          j.mapel,
          j.materiPokok,
          j.kegiatanKelas,
          j.counselorName,
          `H:${j.summary.H} S:${j.summary.S} I:${j.summary.I} A:${j.summary.A} D:${j.summary.D} (Total ${j.summary.total})`,
        ]),
      },
    ];
  }, [visibleJournals]);

  const exportSubtitle = `Kelas: ${
    filterClass === 'ALL' ? 'Semua Kelas' : filterClass
  } · Mapel: ${filterMapel === 'ALL' ? 'Semua Mapel' : filterMapel}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Jurnal Guru BK & Presensi Siswa
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Catat tanggal, jam ke, kelas, mapel BK, materi pokok, kegiatan kelas sekaligus mengisi presensi siswa kelas terkait secara sinkron.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenOfficialReport}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4 text-blue-600" />
          Pratinjau Cetak Kop Surat
        </button>
      </div>

      {savedNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span>{savedNotice}</span>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Form + Presensi Siswa */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_2px_12px_rgba(15,23,42,0.03)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              {editingId
                ? 'Edit Entri Jurnal Guru BK'
                : 'Isi Jurnal Guru BK Baru'}
            </h3>
            <p className="text-[11px] text-slate-500">
              Lengkapi rincian pertemuan lalu cek daftar presensi siswa tepat di bawah formulir.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> Batal Edit
            </button>
          )}
        </div>

        {/* Top Fields: Tanggal, Jam Ke, Kelas, Mapel, Guru BK */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pilih Tanggal <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div ref={jamDropdownRef} className="relative">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Masukkan Jam Ke <span className="text-rose-600">*</span>
            </label>
            <button
              type="button"
              onClick={() => setJamDropdownOpen((prev) => !prev)}
              aria-expanded={jamDropdownOpen}
              aria-haspopup="listbox"
              className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left text-xs font-semibold transition-colors focus:outline-none ${
                !jamKe.trim()
                  ? 'border-rose-400 text-rose-600 focus:border-rose-500'
                  : jamDropdownOpen
                  ? 'border-blue-500 text-slate-900 ring-2 ring-blue-100'
                  : 'border-slate-300 text-slate-900 hover:border-blue-400'
              }`}
            >
              <span className="truncate font-mono">
                {jamKe.trim() ? `Jam ke ${jamKe}` : 'Pilih Jam (1 - 10)'}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
                  jamDropdownOpen ? 'rotate-180 text-blue-600' : ''
                }`}
              />
            </button>

            {jamDropdownOpen && (
              <div className="absolute left-0 top-full z-30 mt-1.5 w-full min-w-[250px] rounded-xl border border-slate-200 bg-white p-3 shadow-[0_14px_32px_-8px_rgba(15,23,42,0.18)] sm:w-[290px]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700">
                    Pilih Jam Ke (Multi-select 1–10)
                  </span>
                  {selectedJamNumbers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setJamKe('')}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {JAM_KE_NUMBERS.map((num) => {
                    const isSelected = selectedJamNumbers.includes(num);
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleToggleJamNumber(num)}
                        aria-pressed={isSelected}
                        className={`flex h-9 items-center justify-center gap-1 rounded-lg border font-mono text-xs font-bold transition-colors ${
                          isSelected
                            ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/70'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        <span>{num}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 border-t border-slate-100 pt-2">
                  <div className="mb-1.5 text-[10px] font-semibold text-slate-400">
                    Pilih cepat rentang jam:
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {JAM_KE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setJamKe(preset)}
                        className={`rounded-md border px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                          jamKe === preset
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <span className="truncate font-mono text-[11px] font-medium text-slate-600">
                    {jamKe.trim() ? `Terpilih: ${jamKe}` : 'Pilih minimal 1 jam'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setJamDropdownOpen(false)}
                    className="shrink-0 rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pilih Kelas <span className="text-rose-600">*</span>
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {allowedClasses.map((k) => (
                <option key={k} value={k}>
                  Kelas {k}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pilih Mapel <span className="text-rose-600">*</span>
            </label>
            <select
              value={mapel}
              onChange={(e) => setMapel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {BK_JOURNAL_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Guru BK Pengampu
            </label>
            <select
              value={counselorId}
              onChange={(e) => setCounselorId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {db.counselors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nama}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Materi Pokok & Kegiatan Kelas */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Materi Pokok <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              value={materiPokok}
              onChange={(e) => setMateriPokok(e.target.value)}
              placeholder="Contoh: Manajemen Waktu Belajar & Persiapan Asesmen"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                Kegiatan Kelas <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => void handleGenerateJournalAi()}
                disabled={aiLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
              >
                {aiLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                {aiLoading ? 'Menulis...' : 'Bantu Tulis Kegiatan AI'}
              </button>
            </div>
            {aiError && (
              <p className="mb-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] text-rose-700">
                {aiError}
              </p>
            )}
            <textarea
              required
              rows={2}
              value={kegiatanKelas}
              onChange={(e) => setKegiatanKelas(e.target.value)}
              placeholder="Uraikan aktivitas pembelajaran/layanan kelas, diskusi kelompok, dan refleksi siswa..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Presensi Siswa Section Right Below Journal Fields */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-xs font-bold uppercase tracking-wide text-slate-800">
                Presensi Siswa Kelas {selectedClass} · {tanggal}
              </h4>
              <p className="text-[11px] text-slate-500">
                Rekap langsung:{' '}
                <strong className="text-emerald-700">H:{liveSummary.H}</strong> ·{' '}
                <strong className="text-sky-700">S:{liveSummary.S}</strong> ·{' '}
                <strong className="text-amber-700">I:{liveSummary.I}</strong> ·{' '}
                <strong className="text-rose-700">A:{liveSummary.A}</strong> ·{' '}
                <strong className="text-indigo-700">D:{liveSummary.D}</strong>{' '}
                <span className="text-slate-400">
                  (Total {liveSummary.total} siswa)
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={syncFromDailyAttendance}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
                Ambil dari Absensi Harian
              </button>
              <button
                type="button"
                onClick={handleSetAllPresent}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <Check className="h-3.5 w-3.5" />
                Hadir Semua (H)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 font-semibold">No</th>
                  <th className="px-3 py-2 font-semibold">NIS</th>
                  <th className="px-3 py-2 font-semibold">Nama Siswa</th>
                  <th className="px-3 py-2 font-semibold">
                    Status (H / S / I / A / D)
                  </th>
                  <th className="px-3 py-2 font-semibold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-xs text-slate-500"
                    >
                      Tidak ada siswa aktif di kelas {selectedClass}.
                    </td>
                  </tr>
                ) : (
                  classStudents.map((stu) => {
                    const current = draftAttendance[stu.id] || {
                      status: 'H',
                      keterangan: '',
                    };
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                          {stu.noAbsen}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                          {stu.nis}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenBio({ kind: 'student', id: stu.id })
                            }
                            className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                          >
                            {stu.nama}
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            {CODE_OPTIONS.map((opt) => {
                              const active = current.status === opt.code;
                              return (
                                <button
                                  key={opt.code}
                                  type="button"
                                  title={opt.label}
                                  onClick={() =>
                                    setDraftAttendance((prev) => ({
                                      ...prev,
                                      [stu.id]: {
                                        status: opt.code,
                                        keterangan:
                                          prev[stu.id]?.keterangan || '',
                                      },
                                    }))
                                  }
                                  className={`h-7 w-7 rounded-md border font-mono text-[11px] font-bold transition-colors ${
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
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={current.keterangan}
                            onChange={(e) =>
                              setDraftAttendance((prev) => ({
                                ...prev,
                                [stu.id]: {
                                  status: prev[stu.id]?.status || 'H',
                                  keterangan: e.target.value,
                                },
                              }))
                            }
                            placeholder="Catatan kehadiran opsional..."
                            className="w-full min-w-[180px] rounded-md border border-slate-200 px-2.5 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            {editingId
              ? 'Perbarui Jurnal & Presensi'
              : 'Simpan Jurnal Guru BK & Presensi Siswa'}
          </button>
        </div>
      </form>

      {/* Saved Journal History & Export Bar */}
      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Daftar Jurnal Guru BK Tersimpan ({visibleJournals.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Pilih jenis kertas & posisi cetak lalu ekspor langsung ke PDF, Excel, Word, atau CSV.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={exportPaperSize}
              onChange={(e) =>
                setExportPaperSize(e.target.value as PrintPaperSize)
              }
              aria-label="Jenis Kertas Ekspor Jurnal"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              {PAPER_SIZE_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
            <select
              value={exportOrientation}
              onChange={(e) =>
                setExportOrientation(e.target.value as PrintOrientation)
              }
              aria-label="Orientasi Cetak Jurnal"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
            <button
              type="button"
              onClick={() =>
                void exportSectionsToPdf(
                  'jurnal-guru-bk',
                  'Laporan Jurnal Mengajar & Layanan Kelas Guru BK',
                  exportSubtitle,
                  applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                  exportSections,
                  exportOrientation,
                  undefined,
                  exportPaperSize
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-rose-600" /> PDF
            </button>
            <button
              type="button"
              onClick={() => exportSectionsToExcel('jurnal-guru-bk', exportSections)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> XLS
            </button>
            <button
              type="button"
              onClick={() =>
                void exportSectionsToWord(
                  'jurnal-guru-bk',
                  'Laporan Jurnal Mengajar & Layanan Kelas Guru BK',
                  exportSubtitle,
                  applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                  exportSections,
                  exportOrientation,
                  undefined,
                  exportPaperSize
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-blue-600" /> Word
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  'jurnal-guru-bk',
                  exportSections[0].headers,
                  exportSections[0].rows
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" /> CSV
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari materi pokok, kegiatan, Guru BK..."
              className="w-full rounded-lg border border-slate-200 bg-[#f4f7fe] py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Kelas</option>
            {allowedClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>
          <select
            value={filterMapel}
            onChange={(e) => setFilterMapel(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Mapel</option>
            {BK_JOURNAL_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        {/* Journal Entries List */}
        {visibleJournals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
            Belum ada catatan Jurnal Guru BK yang cocok dengan filter ini.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleJournals.map((entry) => {
              const isExpanded = expandedJournalId === entry.id;
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                        <span className="font-mono font-bold text-blue-600 tabular-nums">
                          {entry.tanggal}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-slate-800">
                          Jam ke {entry.jamKe}
                        </span>
                        <span>·</span>
                        <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                          Kelas {entry.kelas}
                        </span>
                        <span className="rounded bg-teal-50 px-2 py-0.5 font-semibold text-teal-700">
                          Mapel: {entry.mapel}
                        </span>
                      </div>

                      <h4 className="mt-1.5 font-display text-sm font-bold text-slate-900">
                        {entry.materiPokok}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">
                        {entry.kegiatanKelas}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(entry)}
                        title="Edit Jurnal"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-blue-50 hover:text-blue-600"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteJournal(entry.id)}
                        title="Hapus Jurnal"
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-500">Guru BK:</span>
                      <button
                        type="button"
                        onClick={() =>
                          entry.counselorId &&
                          onOpenBio({ kind: 'counselor', id: entry.counselorId })
                        }
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        {entry.counselorName}
                      </button>
                      <span className="text-slate-300">|</span>
                      <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                        Presensi: H:{entry.summary.H} · S:{entry.summary.S} · I:
                        {entry.summary.I} · A:{entry.summary.A} · D:
                        {entry.summary.D} ({entry.summary.total} siswa)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedJournalId(isExpanded ? null : entry.id)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" /> Tutup Presensi
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" /> Lihat Detail Presensi
                        </>
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                            <th className="px-3 py-1.5 font-semibold">NIS</th>
                            <th className="px-3 py-1.5 font-semibold">Nama Siswa</th>
                            <th className="px-3 py-1.5 font-semibold">Status</th>
                            <th className="px-3 py-1.5 font-semibold">Keterangan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {entry.attendanceEntries.map((item) => {
                            const badge =
                              CODE_OPTIONS.find((c) => c.code === item.status)
                                ?.badgeClass || 'bg-slate-50 text-slate-700';
                            return (
                              <tr key={item.studentId}>
                                <td className="px-3 py-1.5 font-mono text-slate-600">
                                  {item.nis}
                                </td>
                                <td className="px-3 py-1.5 font-semibold text-slate-900">
                                  {item.studentName}
                                </td>
                                <td className="px-3 py-1.5">
                                  <span
                                    className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${badge}`}
                                  >
                                    {item.status}
                                  </span>
                                </td>
                                <td className="px-3 py-1.5 text-slate-600">
                                  {item.keterangan || '-'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
