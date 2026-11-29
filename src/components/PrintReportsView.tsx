import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Move,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BK_SERVICE_FIELDS,
  BK_SERVICE_TYPES,
} from '../data/seedData';
import { authHeaders } from '../services/apiClient';
import { getSchoolClasses } from '../utils/classUtils';
import {
  formatBirthDateDisplay,
  splitTempatTanggalLahir,
} from '../utils/birthDateUtils';
import { ResilientImage } from './ResilientImage';
import {
  AppSettings,
  AttendanceCode,
  BkServiceField,
  BkServiceType,
  PrintOrientation,
  PrintPaperSize,
  PrintReportDefaults,
  PrintVisibilityOptions,
  ReportDateMode,
  SapaBkDatabase,
  SignatureLayoutConfig,
  UserAccount,
} from '../types';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
  ReportSection,
} from '../utils/exportUtils';
import {
  getPaperDimensionsLabel,
  PAPER_SIZE_LIST,
  PAPER_SIZE_META,
  resolvePaperSize,
} from '../utils/paperUtils';
import {
  applyActiveUserToSettings,
  formatCityDateLine,
  formatIndonesianDate,
  getTodayIsoDate,
  parseIndonesianDateToIso,
  resolvePrintVisibility,
  resolveReportDateText,
  resolveSignatureLayout,
} from '../utils/signatureUtils';
import {
  buildLast30DaysAttendanceSummary,
  renderMonthlyAttendanceChartToDataUrl,
} from '../utils/attendanceAnalyticsUtils';
import { MonthlyAttendanceReportChart } from './MonthlyAttendanceReportChart';
import {
  SelectedCanvasItem,
  SignatureStudioCanvas,
} from './SignatureStudioCanvas';
import { buildPerwalianReportRows } from './StudentPerwalianSections';

export type ReportType =
  | 'ALL'
  | 'BK_SERVICES'
  | 'JOURNAL'
  | 'COUNSELING'
  | 'ATTENDANCE'
  | 'GUESTBOOK'
  | 'GUIDANCE';

interface PrintReportsViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  initialStudentId?: string | null;
  initialReportType?: ReportType;
  initialChatThreadId?: string | null;
  onSavePrintSettings?: (nextSettings: AppSettings) => void;
}

type ReportScope = 'CLASS' | 'INDIVIDUAL';

const ATTENDANCE_LABEL: Record<AttendanceCode, string> = {
  H: 'Hadir',
  S: 'Sakit',
  I: 'Izin',
  A: 'Alpha',
  D: 'Dispensasi',
};

const ROLE_DISPLAY: Record<string, string> = {
  admin: 'Administrator',
  guru_bk: 'Guru BK',
  sekretaris: 'Sekretaris',
  siswa: 'Siswa',
  guest: 'Tamu',
};

export const PrintReportsView: React.FC<PrintReportsViewProps> = ({
  db,
  currentUser,
  initialStudentId,
  initialReportType,
  initialChatThreadId,
  onSavePrintSettings,
}) => {
  const localPrefsKey = `sapabk_print_prefs_${currentUser.id}`;
  const savedLocalPrefs = useMemo(() => {
    try {
      const raw = localStorage.getItem(localPrefsKey);
      if (!raw) return null;
      return JSON.parse(raw) as {
        paperSize?: PrintPaperSize;
        orientation?: PrintOrientation;
        visibility?: PrintVisibilityOptions;
        reportDateMode?: ReportDateMode;
        customReportDateText?: string;
        defaults?: PrintReportDefaults;
      };
    } catch {
      return null;
    }
  }, [localPrefsKey]);

  const savedDefaults: PrintReportDefaults = useMemo(
    () => db.settings.printReportDefaults || savedLocalPrefs?.defaults || {},
    [db.settings.printReportDefaults, savedLocalPrefs]
  );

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

  const [scope, setScope] = useState<ReportScope>(
    initialStudentId
      ? 'INDIVIDUAL'
      : initialChatThreadId
      ? 'CLASS'
      : savedDefaults.scope || 'CLASS'
  );
  const [classFilter, setClassFilter] = useState<string>(() => {
    if (initialStudentId) return 'ALL';
    const savedCls = savedDefaults.classFilter;
    if (savedCls && (savedCls === 'ALL' || allowedClasses.includes(savedCls))) {
      return savedCls;
    }
    return 'ALL';
  });
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    if (initialStudentId) return initialStudentId;
    const first = db.students.find((s) => allowedClasses.includes(s.kelas));
    return first?.id || db.students[0]?.id || '';
  });
  const [reportType, setReportType] = useState<ReportType>(
    initialReportType ||
      (initialChatThreadId ? 'COUNSELING' : savedDefaults.reportType || 'ALL')
  );
  const [selectedChatThreadId, setSelectedChatThreadId] = useState<string>(
    initialChatThreadId || 'ALL'
  );
  const [orientation, setOrientation] = useState<PrintOrientation>(
    db.settings.printOrientation || savedLocalPrefs?.orientation || 'portrait'
  );
  const [paperSize, setPaperSize] = useState<PrintPaperSize>(() =>
    db.settings.printPaperSize
      ? resolvePaperSize(db.settings)
      : savedLocalPrefs?.paperSize || resolvePaperSize(db.settings)
  );
  const [visibility, setVisibility] = useState<PrintVisibilityOptions>(() =>
    db.settings.printVisibility
      ? resolvePrintVisibility(db.settings)
      : savedLocalPrefs?.visibility || resolvePrintVisibility(db.settings)
  );
  const [bidangFilter, setBidangFilter] = useState<'ALL' | BkServiceField>(
    savedDefaults.bidangFilter || 'ALL'
  );
  const [jenisFilter, setJenisFilter] = useState<'ALL' | BkServiceType>(
    savedDefaults.jenisFilter || 'ALL'
  );
  const [narrativeText, setNarrativeText] = useState('');
  const [includeNarrative, setIncludeNarrative] = useState(
    savedDefaults.includeNarrative ?? true
  );
  const [includeAttendanceChart, setIncludeAttendanceChart] = useState(
    savedDefaults.includeAttendanceChart ?? true
  );
  const [aiStyle, setAiStyle] = useState<'formal' | 'ringkas' | 'evaluatif'>(
    savedDefaults.aiStyle || 'formal'
  );
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [signerMode, setSignerMode] = useState<string>(
    savedDefaults.signerMode || 'ACTIVE_USER'
  );
  const [reportDateMode, setReportDateMode] = useState<ReportDateMode>(
    db.settings.reportDateMode === 'manual'
      ? 'manual'
      : savedLocalPrefs?.reportDateMode === 'manual'
      ? 'manual'
      : 'auto'
  );
  const [customReportDateText, setCustomReportDateText] = useState<string>(() =>
    db.settings.signDate ||
    savedLocalPrefs?.customReportDateText ||
    resolveReportDateText(db.settings)
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isEditingSignature, setIsEditingSignature] = useState(false);
  const [selectedSigItem, setSelectedSigItem] = useState<SelectedCanvasItem>(null);
  const [sigSaveNotice, setSigSaveNotice] = useState<string | null>(null);

  const savedSignatureLayout = useMemo(
    () => resolveSignatureLayout(db.settings),
    [db.settings]
  );
  const [draftSignatureLayout, setDraftSignatureLayout] =
    useState<SignatureLayoutConfig>(savedSignatureLayout);

  const savedSigLayoutSignature = useMemo(
    () => JSON.stringify(savedSignatureLayout),
    [savedSignatureLayout]
  );
  useEffect(() => {
    setDraftSignatureLayout(savedSignatureLayout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSigLayoutSignature]);

  useEffect(() => {
    setReportDateMode(
      db.settings.reportDateMode === 'manual' ? 'manual' : 'auto'
    );
  }, [db.settings.reportDateMode]);

  useEffect(() => {
    if (db.settings.signDate) {
      setCustomReportDateText(db.settings.signDate);
    }
  }, [db.settings.signDate]);

  const effectiveReportDate = useMemo(
    () =>
      resolveReportDateText(db.settings, {
        mode: reportDateMode,
        customDateText: customReportDateText,
      }),
    [db.settings, reportDateMode, customReportDateText]
  );

  const effectiveSettings = useMemo(() => {
    const settingsWithDraftLayout: AppSettings = {
      ...db.settings,
      signatureLayout: draftSignatureLayout,
    };
    const dateOverride = {
      mode: reportDateMode,
      customDateText: customReportDateText,
    };
    if (signerMode === 'SETTINGS') {
      return applyActiveUserToSettings(
        settingsWithDraftLayout,
        null,
        undefined,
        null,
        dateOverride
      );
    }
    if (signerMode !== 'ACTIVE_USER') {
      const picked = db.counselors.find((c) => c.id === signerMode);
      if (picked) {
        return applyActiveUserToSettings(
          settingsWithDraftLayout,
          currentUser,
          db.counselors,
          {
            title: picked.jabatan || 'Guru Bimbingan & Konseling',
            name: picked.nama,
            nip: picked.nip
              ? picked.nip.toUpperCase().startsWith('NIP')
                ? picked.nip
                : `NIP. ${picked.nip}`
              : 'NIP. -',
            ttdUrl: picked.ttdUrl || '',
          },
          dateOverride
        );
      }
    }
    return applyActiveUserToSettings(
      settingsWithDraftLayout,
      currentUser,
      db.counselors,
      null,
      dateOverride
    );
  }, [
    db.settings,
    db.counselors,
    currentUser,
    signerMode,
    reportDateMode,
    customReportDateText,
    draftSignatureLayout,
  ]);

  useEffect(() => {
    if (db.settings.printOrientation) {
      setOrientation(db.settings.printOrientation);
    }
  }, [db.settings.printOrientation]);

  useEffect(() => {
    if (db.settings.printPaperSize) {
      setPaperSize(resolvePaperSize(db.settings));
    }
  }, [db.settings.printPaperSize]);

  const visibilitySignature = JSON.stringify(db.settings.printVisibility || null);
  useEffect(() => {
    setVisibility(resolvePrintVisibility(db.settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibilitySignature]);

  const defaultsSignature = JSON.stringify(db.settings.printReportDefaults || null);
  useEffect(() => {
    const defs = db.settings.printReportDefaults;
    if (!defs) return;
    if (!initialStudentId && !initialChatThreadId && defs.scope) {
      setScope(defs.scope);
    }
    if (!initialStudentId && defs.classFilter) {
      if (defs.classFilter === 'ALL' || allowedClasses.includes(defs.classFilter)) {
        setClassFilter(defs.classFilter);
      }
    }
    if (!initialReportType && !initialChatThreadId && defs.reportType) {
      setReportType(defs.reportType);
    }
    if (defs.bidangFilter) setBidangFilter(defs.bidangFilter);
    if (defs.jenisFilter) setJenisFilter(defs.jenisFilter);
    if (defs.signerMode) setSignerMode(defs.signerMode);
    if (typeof defs.includeNarrative === 'boolean') {
      setIncludeNarrative(defs.includeNarrative);
    }
    if (typeof defs.includeAttendanceChart === 'boolean') {
      setIncludeAttendanceChart(defs.includeAttendanceChart);
    }
    if (defs.aiStyle) setAiStyle(defs.aiStyle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultsSignature]);

  useEffect(() => {
    if (initialStudentId) {
      setScope('INDIVIDUAL');
      setSelectedStudentId(initialStudentId);
      setClassFilter('ALL');
      setStudentSearch('');
    }
  }, [initialStudentId]);

  useEffect(() => {
    if (initialReportType) {
      setReportType(initialReportType);
    }
  }, [initialReportType]);

  useEffect(() => {
    if (initialChatThreadId) {
      setSelectedChatThreadId(initialChatThreadId);
      setReportType('COUNSELING');
      setScope('CLASS');
    } else if (initialChatThreadId === null) {
      setSelectedChatThreadId('ALL');
    }
  }, [initialChatThreadId]);

  const candidateStudents = useMemo(() => {
    return db.students
      .filter((s) => {
        if (!allowedClasses.includes(s.kelas)) return false;
        if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
        if (studentSearch.trim()) {
          const q = studentSearch.toLowerCase();
          return (
            s.nama.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q) ||
            s.nisn.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        a.kelas === b.kelas
          ? a.noAbsen - b.noAbsen
          : a.kelas.localeCompare(b.kelas)
      );
  }, [db.students, allowedClasses, classFilter, studentSearch]);

  const selectedStudent = useMemo(() => {
    return (
      candidateStudents.find((s) => s.id === selectedStudentId) ||
      candidateStudents[0] ||
      db.students.find((s) => s.id === selectedStudentId) ||
      null
    );
  }, [candidateStudents, db.students, selectedStudentId]);

  const sections = useMemo<ReportSection[]>(() => {
    const result: ReportSection[] = [];

    if (scope === 'INDIVIDUAL') {
      if (!selectedStudent) return result;

      result.push({
        title: 'Identitas Peserta Didik',
        headers: ['Keterangan', 'Informasi'],
        rows: [
          ['Nama Lengkap', selectedStudent.nama],
          ['NIS / NISN', `${selectedStudent.nis} / ${selectedStudent.nisn}`],
          ['Kelas / No. Absen', `${selectedStudent.kelas} / No. ${selectedStudent.noAbsen}`],
          ['Tempat, Tanggal Lahir', (() => {
            const b = splitTempatTanggalLahir(selectedStudent.tempat, selectedStudent.tanggalLahir);
            const dateText = b.tanggalLahir ? formatBirthDateDisplay(b.tanggalLahir) : '';
            return [b.tempat, dateText].filter(Boolean).join(', ') || '-';
          })()],
          ['Jenis Kelamin', selectedStudent.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'],
          ['No. HP / Email', `${selectedStudent.noHp} · ${selectedStudent.email}`],
          ['Alamat', selectedStudent.alamat],
          ['Wali Kelas', selectedStudent.waliKelas],
          ['Guru BK Pengampu', selectedStudent.guruBk],
          ['Status / Peran', `${selectedStudent.status}${selectedStudent.isSekretaris ? ' (Sekretaris Kelas)' : ''}`],
        ],
      });

      const perwalianRows = buildPerwalianReportRows(selectedStudent);
      if (perwalianRows.length > 0) {
        result.push({
          title: 'Data Buku Induk & Perwalian Siswa (Bagian A–F)',
          headers: ['Butir Data Perwalian', 'Keterangan / Isian'],
          rows: perwalianRows,
        });
      }

      if (reportType === 'ALL' || reportType === 'COUNSELING') {
        const stuChats = db.chats.filter(
          (c) =>
            c.studentId === selectedStudent.id &&
            (selectedChatThreadId === 'ALL' || c.id === selectedChatThreadId)
        );
        result.push({
          title: 'Riwayat Layanan Konseling Individu',
          headers: ['Tanggal Update', 'Layanan', 'Guru BK', 'Jml Pesan', 'Ringkasan Terakhir', 'Status'],
          rows: stuChats.map((c) => [
            new Date(c.updatedAt).toLocaleDateString('id-ID'),
            c.category,
            c.counselorName,
            c.messages.length,
            c.messages[c.messages.length - 1]?.text || '-',
            c.status,
          ]),
        });

        const transcriptRows: (string | number)[][] = [];
        let msgCounter = 1;
        stuChats.forEach((c) => {
          c.messages.forEach((m) => {
            transcriptRows.push([
              msgCounter++,
              new Date(m.timestamp).toLocaleString('id-ID', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
              c.category,
              c.counselorName,
              `${m.senderName} (${ROLE_DISPLAY[m.senderRole] || m.senderRole})`,
              m.text,
            ]);
          });
        });

        result.push({
          title: 'Transkrip Lengkap Isi Chat Konseling Individu',
          headers: ['No', 'Waktu', 'Layanan', 'Guru BK', 'Pengirim', 'Isi Percakapan'],
          rows: transcriptRows,
        });
      }

      if (reportType === 'ALL' || reportType === 'ATTENDANCE') {
        const stuAtt = db.attendance
          .filter((a) => a.studentId === selectedStudent.id)
          .sort((a, b) => a.date.localeCompare(b.date));
        const counts: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, D: 0 };
        stuAtt.forEach((a) => {
          counts[a.status]++;
        });
        const total = stuAtt.length;
        const pct = total > 0 ? Math.round((counts.H / total) * 100) : 100;

        result.push({
          title: `Riwayat Kehadiran Individu (H:${counts.H} · S:${counts.S} · I:${counts.I} · A:${counts.A} · D:${counts.D} · ${pct}%)`,
          headers: ['Tanggal', 'Kode', 'Status Kehadiran', 'Keterangan', 'Dicatat Oleh'],
          rows: stuAtt.map((a) => [
            a.date,
            a.status,
            ATTENDANCE_LABEL[a.status],
            a.keterangan || '-',
            a.updatedBy,
          ]),
        });
      }

      if (reportType === 'ALL' || reportType === 'GUIDANCE') {
        const stuGuidance = db.guidanceSessions.filter(
          (g) =>
            g.targetStudentIds.includes(selectedStudent.id) ||
            g.targetClasses.includes(selectedStudent.kelas)
        );
        result.push({
          title: 'Riwayat Bimbingan Klasikal & Panggilan Siswa',
          headers: ['Tanggal', 'Waktu', 'Jenis', 'Topik', 'Lokasi', 'Guru BK', 'Status'],
          rows: stuGuidance.map((g) => [
            g.tanggal,
            g.waktu,
            g.jenis,
            g.topik,
            g.lokasi,
            g.counselorName,
            g.status,
          ]),
        });
      }

      if (reportType === 'ALL' || reportType === 'BK_SERVICES') {
        const stuServices = (db.bkServices || []).filter((svc) => {
          const matchesStudent =
            svc.studentIds.includes(selectedStudent.id) ||
            svc.kelasList.includes(selectedStudent.kelas);
          if (!matchesStudent) return false;
          if (bidangFilter !== 'ALL' && svc.bidangLayanan !== bidangFilter)
            return false;
          if (jenisFilter !== 'ALL' && svc.jenisLayanan !== jenisFilter)
            return false;
          return true;
        });
        result.push({
          title: 'Riwayat Layanan-Layanan BK Individu',
          headers: [
            'Tanggal',
            'Jenis Layanan',
            'Bidang',
            'Topik',
            'Guru BK',
            'Tindakan & Hasil',
            'Tindak Lanjut',
            'Status',
          ],
          rows: stuServices.map((svc) => [
            svc.tanggal,
            svc.jenisLayanan,
            svc.bidangLayanan,
            svc.topik,
            svc.counselorName,
            svc.tindakanHasil,
            svc.tindakLanjut,
            svc.status,
          ]),
        });
      }

      if (reportType === 'ALL' || reportType === 'JOURNAL') {
        const stuJournals = (db.bkJournals || []).filter(
          (j) =>
            j.kelas === selectedStudent.kelas ||
            j.attendanceEntries.some((e) => e.studentId === selectedStudent.id)
        );
        result.push({
          title: 'Riwayat Jurnal Guru BK & Kehadiran Pertemuan Kelas',
          headers: [
            'Tanggal',
            'Jam Ke',
            'Mapel',
            'Materi Pokok',
            'Kegiatan Kelas',
            'Kehadiran Siswa',
            'Keterangan',
            'Guru BK',
          ],
          rows: stuJournals.map((j) => {
            const stuAtt = j.attendanceEntries.find(
              (e) => e.studentId === selectedStudent.id
            );
            return [
              j.tanggal,
              j.jamKe,
              j.mapel,
              j.materiPokok,
              j.kegiatanKelas,
              stuAtt ? `${stuAtt.status} (${ATTENDANCE_LABEL[stuAtt.status]})` : '-',
              stuAtt?.keterangan || '-',
              j.counselorName,
            ];
          }),
        });
      }

      if (reportType === 'ALL' || reportType === 'GUESTBOOK') {
        const stuGuests = db.guestbook.filter((g) =>
          (g.namaSiswaTerkait || '')
            .toLowerCase()
            .includes(selectedStudent.nama.toLowerCase())
        );
        result.push({
          title: 'Riwayat Kunjungan Wali Murid / Buku Tamu Terkait',
          headers: ['Waktu', 'Nama Pengunjung', 'Kategori', 'WhatsApp', 'Pihak Ditemui', 'Kepentingan'],
          rows: stuGuests.map((g) => [
            new Date(g.timestamp).toLocaleDateString('id-ID'),
            g.namaPengunjung,
            g.kategori,
            g.noWhatsapp,
            g.pihakDitemui,
            g.uraianKepentingan,
          ]),
        });
      }

      return result;
    }

    // Scope: CLASS / ALL
    const matchClass = (kelas: string) =>
      classFilter === 'ALL'
        ? allowedClasses.includes(kelas)
        : kelas === classFilter;

    if (reportType === 'ALL' || reportType === 'COUNSELING') {
      const filteredChats = db.chats.filter((c) =>
        selectedChatThreadId !== 'ALL'
          ? c.id === selectedChatThreadId
          : matchClass(c.studentClass)
      );
      result.push({
        title: 'Laporan Layanan Konseling Privat',
        headers: ['Tanggal Update', 'Siswa', 'Kelas', 'Guru BK', 'Layanan', 'Jml Pesan', 'Status'],
        rows: filteredChats.map((c) => [
          new Date(c.updatedAt).toLocaleDateString('id-ID'),
          c.studentName,
          c.studentClass,
          c.counselorName,
          c.category,
          c.messages.length,
          c.status,
        ]),
      });

      const chatTranscriptRows: (string | number)[][] = [];
      let chatMsgIdx = 1;
      filteredChats.forEach((c) => {
        c.messages.forEach((m) => {
          chatTranscriptRows.push([
            chatMsgIdx++,
            new Date(m.timestamp).toLocaleString('id-ID', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }),
            `${c.studentName} (${c.studentClass})`,
            c.counselorName,
            c.category,
            `${m.senderName} (${ROLE_DISPLAY[m.senderRole] || m.senderRole})`,
            m.text,
          ]);
        });
      });

      result.push({
        title: 'Transkrip Lengkap Isi Percakapan Konseling',
        headers: [
          'No',
          'Waktu',
          'Siswa (Kelas)',
          'Guru BK',
          'Layanan',
          'Pengirim',
          'Isi Percakapan',
        ],
        rows: chatTranscriptRows,
      });
    }

    if (reportType === 'ALL' || reportType === 'ATTENDANCE') {
      const students = db.students.filter((s) => matchClass(s.kelas));
      result.push({
        title: 'Laporan Rekap Kehadiran Siswa',
        headers: ['No', 'NIS', 'NISN', 'Nama Siswa', 'Kelas', 'H', 'S', 'I', 'A', 'D', 'Kehadiran (%)'],
        rows: students.map((stu, idx) => {
          const recs = db.attendance.filter((a) => a.studentId === stu.id);
          const counts: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, D: 0 };
          recs.forEach((r) => {
            counts[r.status]++;
          });
          const total = recs.length;
          const pct = total > 0 ? Math.round((counts.H / total) * 100) : 100;
          return [
            idx + 1,
            stu.nis,
            stu.nisn || '-',
            stu.nama,
            stu.kelas,
            counts.H,
            counts.S,
            counts.I,
            counts.A,
            counts.D,
            `${pct}%`,
          ];
        }),
      });
    }

    if (reportType === 'ALL' || reportType === 'GUIDANCE') {
      const filteredGuidance = db.guidanceSessions.filter((g) =>
        classFilter === 'ALL' ? true : g.targetClasses.includes(classFilter)
      );
      result.push({
        title: 'Laporan Bimbingan Klasikal & Panggilan Siswa',
        headers: ['Tanggal', 'Waktu', 'Jenis', 'Topik', 'Kelas Sasaran', 'Guru BK', 'Status'],
        rows: filteredGuidance.map((g) => [
          g.tanggal,
          g.waktu,
          g.jenis,
          g.topik,
          g.targetClasses.join(', ') || '-',
          g.counselorName,
          g.status,
        ]),
      });
    }

    if (reportType === 'ALL' || reportType === 'BK_SERVICES') {
      const filteredServices = (db.bkServices || []).filter((svc) => {
        if (classFilter !== 'ALL' && !svc.kelasList.includes(classFilter)) {
          return false;
        }
        if (
          classFilter === 'ALL' &&
          svc.kelasList.length > 0 &&
          !svc.kelasList.some((k) => allowedClasses.includes(k))
        ) {
          return false;
        }
        if (bidangFilter !== 'ALL' && svc.bidangLayanan !== bidangFilter) {
          return false;
        }
        if (jenisFilter !== 'ALL' && svc.jenisLayanan !== jenisFilter) {
          return false;
        }
        return true;
      });
      result.push({
        title: 'Laporan Pelaksanaan Layanan-Layanan BK',
        headers: [
          'Tanggal',
          'Jenis Layanan',
          'Bidang',
          'Topik',
          'Sasaran Siswa / Kelas',
          'Guru BK',
          'Tindakan & Hasil',
          'Tindak Lanjut',
          'Status',
        ],
        rows: filteredServices.map((svc) => [
          svc.tanggal,
          svc.jenisLayanan,
          svc.bidangLayanan,
          svc.topik,
          `${svc.studentNames.join(', ')}${
            svc.kelasList.length ? ` (${svc.kelasList.join(', ')})` : ''
          }`,
          svc.counselorName,
          svc.tindakanHasil,
          svc.tindakLanjut,
          svc.status,
        ]),
      });
    }

    if (reportType === 'ALL' || reportType === 'JOURNAL') {
      const filteredJournals = (db.bkJournals || []).filter((j) =>
        matchClass(j.kelas)
      );
      result.push({
        title: 'Laporan Jurnal Guru BK & Rekap Presensi Kelas',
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
        rows: filteredJournals.map((j) => [
          j.tanggal,
          j.jamKe,
          j.kelas,
          j.mapel,
          j.materiPokok,
          j.kegiatanKelas,
          j.counselorName,
          `H:${j.summary.H} S:${j.summary.S} I:${j.summary.I} A:${j.summary.A} D:${j.summary.D} (Total ${j.summary.total})`,
        ]),
      });
    }

    if (reportType === 'ALL' || reportType === 'GUESTBOOK') {
      result.push({
        title: 'Laporan Buku Tamu Digital',
        headers: ['Waktu', 'Pengunjung', 'Kategori', 'Siswa Terkait', 'WhatsApp', 'Pihak Ditemui', 'Kepentingan'],
        rows: db.guestbook.map((g) => [
          new Date(g.timestamp).toLocaleDateString('id-ID'),
          g.namaPengunjung,
          g.kategori,
          g.namaSiswaTerkait || '-',
          g.noWhatsapp,
          g.pihakDitemui,
          g.uraianKepentingan,
        ]),
      });
    }

    return result;
  }, [
    db,
    scope,
    selectedStudent,
    classFilter,
    reportType,
    selectedChatThreadId,
    bidangFilter,
    jenisFilter,
    allowedClasses,
  ]);

  const reportTitleMap: Record<ReportType, string> = {
    ALL:
      scope === 'INDIVIDUAL'
        ? 'Laporan Layanan Bimbingan dan Konseling Individu Siswa'
        : 'Laporan Terpadu Layanan Bimbingan dan Konseling',
    BK_SERVICES:
      scope === 'INDIVIDUAL'
        ? 'Laporan Pelaksanaan Layanan-Layanan BK Individu Siswa'
        : 'Laporan Pelaksanaan Layanan-Layanan Bimbingan & Konseling',
    JOURNAL:
      scope === 'INDIVIDUAL'
        ? 'Laporan Jurnal Guru BK & Presensi Individu Siswa'
        : 'Laporan Jurnal Mengajar & Layanan Kelas Guru BK',
    COUNSELING:
      scope === 'INDIVIDUAL'
        ? 'Laporan Layanan Konseling Individu Siswa'
        : 'Laporan Layanan Konseling Privat',
    ATTENDANCE:
      scope === 'INDIVIDUAL'
        ? 'Laporan Riwayat Kehadiran Individu Siswa'
        : 'Laporan Rekapitulasi Kehadiran Siswa',
    GUESTBOOK:
      scope === 'INDIVIDUAL'
        ? 'Laporan Kunjungan Wali Murid / Buku Tamu Siswa'
        : 'Laporan Buku Tamu Digital Sapa BK',
    GUIDANCE:
      scope === 'INDIVIDUAL'
        ? 'Laporan Bimbingan Klasikal & Panggilan Individu'
        : 'Laporan Bimbingan Klasikal & Panggilan Siswa',
  };

  const reportSubtitle =
    scope === 'INDIVIDUAL' && selectedStudent
      ? `Nama: ${selectedStudent.nama} · NIS: ${selectedStudent.nis} · Kelas: ${selectedStudent.kelas} · Tahun Pelajaran 2026/2027`
      : `Filter Kelas: ${
          classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`
        } · Tahun Pelajaran 2026/2027`;

  const fileSlug =
    scope === 'INDIVIDUAL' && selectedStudent
      ? `laporan-individu-${selectedStudent.nis}-${selectedStudent.nama
          .toLowerCase()
          .replace(/\s+/g, '-')}`
      : `laporan-sapa-bk-${reportType.toLowerCase()}-${classFilter}`;

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    const flatHeaders = ['Bagian', ...(sections[0]?.headers || [])];
    const flatRows: (string | number)[][] = [];
    sections.forEach((sec) => {
      sec.rows.forEach((r) => flatRows.push([sec.title, ...r]));
    });
    exportRowsToCsv(fileSlug, flatHeaders, flatRows);
  };

  const activeNarrative =
    includeNarrative && narrativeText.trim() ? narrativeText.trim() : undefined;

  const monthlyAttendanceSummary = useMemo(
    () =>
      buildLast30DaysAttendanceSummary({
        attendance: db.attendance,
        students: db.students,
        targetClasses: classFilter === 'ALL' ? allowedClasses : [classFilter],
      }),
    [db.attendance, db.students, classFilter, allowedClasses]
  );

  const showMonthlyAttendanceChart =
    includeAttendanceChart &&
    scope === 'CLASS' &&
    (reportType === 'ALL' || reportType === 'ATTENDANCE');

  const hasUnsavedSignatureLayout = useMemo(() => {
    const a = draftSignatureLayout;
    const b = savedSignatureLayout;
    return (
      a.areaHeightPx !== b.areaHeightPx ||
      a.leftBlock.xPct !== b.leftBlock.xPct ||
      a.leftBlock.yPct !== b.leftBlock.yPct ||
      a.rightBlock.xPct !== b.rightBlock.xPct ||
      a.rightBlock.yPct !== b.rightBlock.yPct ||
      a.stamp.xPct !== b.stamp.xPct ||
      a.stamp.yPct !== b.stamp.yPct ||
      a.stamp.scale !== b.stamp.scale ||
      a.stamp.opacity !== b.stamp.opacity ||
      a.stamp.rotation !== b.stamp.rotation ||
      a.leftSignImg.xPct !== b.leftSignImg.xPct ||
      a.leftSignImg.yPct !== b.leftSignImg.yPct ||
      a.leftSignImg.scale !== b.leftSignImg.scale ||
      a.leftSignImg.opacity !== b.leftSignImg.opacity ||
      a.leftSignImg.rotation !== b.leftSignImg.rotation ||
      a.rightSignImg.xPct !== b.rightSignImg.xPct ||
      a.rightSignImg.yPct !== b.rightSignImg.yPct ||
      a.rightSignImg.scale !== b.rightSignImg.scale ||
      a.rightSignImg.opacity !== b.rightSignImg.opacity ||
      a.rightSignImg.rotation !== b.rightSignImg.rotation
    );
  }, [draftSignatureLayout, savedSignatureLayout]);

  const handleSignatureLayoutChange = (nextLayout: SignatureLayoutConfig) => {
    setDraftSignatureLayout((prev) => ({
      ...prev,
      areaHeightPx: nextLayout.areaHeightPx,
      leftBlock: {
        ...prev.leftBlock,
        xPct: nextLayout.leftBlock.xPct,
        yPct: nextLayout.leftBlock.yPct,
      },
      rightBlock: {
        ...prev.rightBlock,
        xPct: nextLayout.rightBlock.xPct,
        yPct: nextLayout.rightBlock.yPct,
      },
      stamp: {
        ...prev.stamp,
        xPct: nextLayout.stamp.xPct,
        yPct: nextLayout.stamp.yPct,
        scale: nextLayout.stamp.scale,
        opacity: nextLayout.stamp.opacity,
        rotation: nextLayout.stamp.rotation,
      },
      leftSignImg: {
        ...prev.leftSignImg,
        xPct: nextLayout.leftSignImg.xPct,
        yPct: nextLayout.leftSignImg.yPct,
        scale: nextLayout.leftSignImg.scale,
        opacity: nextLayout.leftSignImg.opacity,
        rotation: nextLayout.leftSignImg.rotation,
      },
      rightSignImg: {
        ...prev.rightSignImg,
        xPct: nextLayout.rightSignImg.xPct,
        yPct: nextLayout.rightSignImg.yPct,
        scale: nextLayout.rightSignImg.scale,
        opacity: nextLayout.rightSignImg.opacity,
        rotation: nextLayout.rightSignImg.rotation,
      },
    }));
  };

  const handleSaveSignaturePosition = () => {
    if (onSavePrintSettings) {
      onSavePrintSettings({
        ...db.settings,
        signatureLayout: draftSignatureLayout,
      });
    }
    setSigSaveNotice(
      'Posisi & ukuran gambar TTD berhasil disimpan permanen untuk cetak, PDF, dan Word.'
    );
    window.setTimeout(() => setSigSaveNotice(null), 4000);
  };

  const handleResetActiveSignaturePosition = () => {
    const activeKey: 'stamp' | 'leftSignImg' | 'rightSignImg' =
      selectedSigItem === 'stamp' || selectedSigItem === 'leftSignImg'
        ? selectedSigItem
        : 'rightSignImg';
    const defaults: Record<
      'stamp' | 'leftSignImg' | 'rightSignImg',
      { xPct: number; yPct: number; scale: number; opacity: number; rotation: number }
    > = {
      stamp: { xPct: 43, yPct: 24, scale: 1.0, opacity: 0.85, rotation: -6 },
      leftSignImg: { xPct: 6, yPct: 30, scale: 0.9, opacity: 1, rotation: 0 },
      rightSignImg: { xPct: 60, yPct: 30, scale: 0.9, opacity: 1, rotation: 0 },
    };
    setDraftSignatureLayout((prev) => ({
      ...prev,
      [activeKey]: {
        ...prev[activeKey],
        ...defaults[activeKey],
      },
    }));
  };

  const toggleSignatureEditMode = () => {
    setIsEditingSignature((prev) => {
      const next = !prev;
      if (next) {
        const effLayout = resolveSignatureLayout(effectiveSettings);
        if (effLayout.rightSignImg.imageUrl && visibility.showRightBlock && visibility.showSignatureImages) {
          setSelectedSigItem('rightSignImg');
        } else if (effLayout.leftSignImg.imageUrl && visibility.showLeftBlock && visibility.showSignatureImages) {
          setSelectedSigItem('leftSignImg');
        } else if (effLayout.stamp.imageUrl && visibility.showStamp) {
          setSelectedSigItem('stamp');
        } else {
          setSelectedSigItem('rightBlock');
        }
      } else {
        setSelectedSigItem(null);
      }
      return next;
    });
  };

  const hasUnsavedPrintChanges = useMemo(() => {
    const savedVis = resolvePrintVisibility(db.settings);
    const savedPaper = resolvePaperSize(db.settings);
    const savedOri = db.settings.printOrientation || 'portrait';
    const savedDateMode: ReportDateMode =
      db.settings.reportDateMode === 'manual' ? 'manual' : 'auto';
    const savedDefs = db.settings.printReportDefaults || {};

    return (
      hasUnsavedSignatureLayout ||
      paperSize !== savedPaper ||
      orientation !== savedOri ||
      reportDateMode !== savedDateMode ||
      (reportDateMode === 'manual' &&
        customReportDateText.trim() !== (db.settings.signDate || '').trim()) ||
      visibility.showKopSurat !== savedVis.showKopSurat ||
      visibility.showLeftBlock !== savedVis.showLeftBlock ||
      visibility.showRightBlock !== savedVis.showRightBlock ||
      visibility.showSignatureImages !== savedVis.showSignatureImages ||
      visibility.showStamp !== savedVis.showStamp ||
      scope !== (savedDefs.scope || 'CLASS') ||
      classFilter !== (savedDefs.classFilter || 'ALL') ||
      reportType !== (savedDefs.reportType || 'ALL') ||
      bidangFilter !== (savedDefs.bidangFilter || 'ALL') ||
      jenisFilter !== (savedDefs.jenisFilter || 'ALL') ||
      signerMode !== (savedDefs.signerMode || 'ACTIVE_USER') ||
      includeNarrative !== (savedDefs.includeNarrative ?? true) ||
      includeAttendanceChart !== (savedDefs.includeAttendanceChart ?? true) ||
      aiStyle !== (savedDefs.aiStyle || 'formal')
    );
  }, [
    hasUnsavedSignatureLayout,
    db.settings,
    paperSize,
    orientation,
    reportDateMode,
    customReportDateText,
    visibility,
    scope,
    classFilter,
    reportType,
    bidangFilter,
    jenisFilter,
    signerMode,
    includeNarrative,
    includeAttendanceChart,
    aiStyle,
  ]);

  const handleSavePrintPreferences = () => {
    const cleanDateText =
      reportDateMode === 'manual'
        ? customReportDateText.trim() || formatIndonesianDate(new Date())
        : db.settings.signDate;

    const nextDefaults: PrintReportDefaults = {
      scope,
      classFilter,
      reportType,
      bidangFilter,
      jenisFilter,
      signerMode,
      includeNarrative,
      includeAttendanceChart,
      aiStyle,
    };

    try {
      localStorage.setItem(
        localPrefsKey,
        JSON.stringify({
          paperSize,
          orientation,
          visibility,
          reportDateMode,
          customReportDateText: cleanDateText,
          defaults: nextDefaults,
        })
      );
    } catch {
      // ignore storage quota failures
    }

    if (onSavePrintSettings) {
      onSavePrintSettings({
        ...db.settings,
        printPaperSize: paperSize,
        printOrientation: orientation,
        printVisibility: visibility,
        reportDateMode,
        signDate: cleanDateText,
        printReportDefaults: nextDefaults,
        signatureLayout: draftSignatureLayout,
      });
    }

    setSaveNotice(
      'Pengaturan cetak, posisi TTD, & laporan resmi berhasil disimpan dan akan otomatis diterapkan saat halaman ini dibuka kembali.'
    );
    window.setTimeout(() => setSaveNotice(null), 4000);
  };

  const handleGenerateReportNarrative = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const schoolName =
        db.settings.kopLines?.find((l) => l.text.trim())?.text ||
        db.settings.appName ||
        'Sekolah';
      const res = await fetch('/api/ai/report', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode: 'official_report',
          context: {
            reportTitle: reportTitleMap[reportType],
            reportSubtitle,
            schoolName,
            style: aiStyle,
            instruction: aiInstruction.trim(),
            sections,
          },
        }),
      });
      const data = (await res.json()) as { narrative?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyusun narasi laporan dengan AI.');
      }
      if (data.narrative) {
        setNarrativeText(data.narrative);
        setIncludeNarrative(true);
      }
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Gagal menghubungi layanan asisten penulisan laporan AI.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="no-print space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Cetak & Ekspor Laporan Resmi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih cakupan laporan per kelas atau individu siswa, lalu cetak atau ekspor ke PDF, XLS, Word, dan CSV.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Switcher */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope('CLASS')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  scope === 'CLASS'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Per Kelas / Semua
              </button>
              <button
                type="button"
                onClick={() => setScope('INDIVIDUAL')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  scope === 'INDIVIDUAL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Individu Siswa
              </button>
            </div>

            {/* Paper Size Selector */}
            <select
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PrintPaperSize)}
              aria-label="Jenis Kertas Cetak"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              {PAPER_SIZE_LIST.map((paper) => (
                <option key={paper.id} value={paper.id}>
                  Kertas: {paper.label}
                </option>
              ))}
            </select>

            {/* Print Orientation Switcher */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  orientation === 'portrait'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Portrait (Tegak)
              </button>
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  orientation === 'landscape'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Landscape (Mendatar)
              </button>
            </div>

            <button
              type="button"
              onClick={handleSavePrintPreferences}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                hasUnsavedPrintChanges
                  ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
              title="Simpan ukuran kertas, orientasi, elemen cetak, tanggal laporan, penanda tangan, dan filter default"
            >
              {saveNotice ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{saveNotice ? 'Tersimpan' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </div>

        {saveNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {saveNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="ALL">Semua Kelas</option>
            {allowedClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>

          {scope === 'INDIVIDUAL' && (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Cari nama / NIS siswa..."
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-8 text-xs text-slate-900 sm:w-48"
                />
              </div>

              <select
                value={selectedStudent?.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 sm:w-auto sm:min-w-[230px]"
              >
                {candidateStudents.length === 0 ? (
                  <option value="">Tidak ada siswa ditemukan</option>
                ) : (
                  candidateStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nama} ({s.kelas} · NIS {s.nis})
                    </option>
                  ))
                )}
              </select>
            </>
          )}

          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 sm:w-auto"
          >
            <option value="ALL">Semua Laporan Sekaligus</option>
            <option value="BK_SERVICES">Layanan-Layanan BK (12 Layanan)</option>
            <option value="JOURNAL">Jurnal Guru BK & Presensi</option>
            <option value="COUNSELING">Layanan Konseling Privat</option>
            <option value="ATTENDANCE">Rekap Kehadiran</option>
            <option value="GUIDANCE">Bimbingan Klasikal</option>
            <option value="GUESTBOOK">Buku Tamu Digital</option>
          </select>

          {(reportType === 'ALL' || reportType === 'COUNSELING') && (
            <select
              value={selectedChatThreadId}
              onChange={(e) => setSelectedChatThreadId(e.target.value)}
              aria-label="Filter Sesi Chat Konseling"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 sm:max-w-xs"
            >
              <option value="ALL">Semua Sesi Percakapan Chat</option>
              {db.chats
                .filter((c) =>
                  scope === 'INDIVIDUAL' && selectedStudent
                    ? c.studentId === selectedStudent.id
                    : allowedClasses.includes(c.studentClass)
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.studentName} ({c.studentClass}) ↔ {c.counselorName} · {c.category} ({c.messages.length} pesan)
                  </option>
                ))}
            </select>
          )}

          {(reportType === 'ALL' || reportType === 'BK_SERVICES') && (
            <>
              <select
                value={bidangFilter}
                onChange={(e) =>
                  setBidangFilter(e.target.value as 'ALL' | BkServiceField)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">Semua Bidang Layanan</option>
                {BK_SERVICE_FIELDS.map((b) => (
                  <option key={b} value={b}>
                    Bidang {b}
                  </option>
                ))}
              </select>

              <select
                value={jenisFilter}
                onChange={(e) =>
                  setJenisFilter(e.target.value as 'ALL' | BkServiceType)
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">Semua Jenis Layanan BK</option>
                {BK_SERVICE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {/* Visibility Toggles: Kop Surat, TTD Kepsek, TTD User, Gambar TTD, Stempel */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-semibold text-slate-500">
            Tampilkan Elemen Cetak:
          </span>
          {(
            [
              { key: 'showKopSurat', label: 'Kop Surat' },
              { key: 'showLeftBlock', label: 'TTD Kepsek (Kiri)' },
              { key: 'showRightBlock', label: 'TTD User / BK (Kanan)' },
              { key: 'showSignatureImages', label: 'Gambar Tanda Tangan' },
              { key: 'showStamp', label: 'Stempel Resmi' },
            ] as const
          ).map((item) => {
            const active = visibility[item.key];
            return (
              <label
                key={item.key}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) =>
                    setVisibility((prev) => ({
                      ...prev,
                      [item.key]: e.target.checked,
                    }))
                  }
                  className="accent-blue-600"
                />
                {item.label}
              </label>
            );
          })}

          <label
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
              includeAttendanceChart
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
            }`}
            title="Tampilkan ringkasan grafik tren kehadiran 30 hari terakhir pada Laporan Rekapitulasi / Terpadu"
          >
            <input
              type="checkbox"
              checked={includeAttendanceChart}
              onChange={(e) => setIncludeAttendanceChart(e.target.checked)}
              className="accent-indigo-600"
            />
            <BarChart3 className="h-3.5 w-3.5" />
            Grafik Kehadiran 30 Hari
          </label>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Tanggal Laporan:
              </span>
              <select
                value={reportDateMode}
                onChange={(e) => {
                  const next = e.target.value as ReportDateMode;
                  setReportDateMode(next);
                  if (next === 'manual' && !customReportDateText.trim()) {
                    setCustomReportDateText(formatIndonesianDate(new Date()));
                  }
                }}
                aria-label="Mode tanggal laporan"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
              >
                <option value="auto">Otomatis (Hari Ini)</option>
                <option value="manual">Atur Tanggal Manual</option>
              </select>
              {reportDateMode === 'manual' ? (
                <>
                  <input
                    type="date"
                    value={
                      parseIndonesianDateToIso(customReportDateText) ||
                      getTodayIsoDate()
                    }
                    onChange={(e) =>
                      setCustomReportDateText(formatIndonesianDate(e.target.value))
                    }
                    aria-label="Pilih tanggal laporan"
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                  />
                  <input
                    type="text"
                    value={customReportDateText}
                    onChange={(e) => setCustomReportDateText(e.target.value)}
                    placeholder="cth. 24 November 2026"
                    aria-label="Teks tanggal laporan"
                    className="w-36 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                  />
                </>
              ) : (
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
                  {formatCityDateLine(db.settings.signCity || '', effectiveReportDate)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Penanda Tangan (Kanan):
              </span>
              <select
                value={signerMode}
                onChange={(e) => setSignerMode(e.target.value)}
                aria-label="Penanda tangan kanan pada laporan"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
              >
                <option value="ACTIVE_USER">
                  Sesuai User Login ({currentUser.name})
                </option>
                {currentUser.role === 'admin' &&
                  db.counselors.map((c) => (
                    <option key={c.id} value={c.id}>
                      Guru BK: {c.nama}
                      {c.ttdUrl ? ' (TTD Tersedia)' : ''}
                    </option>
                  ))}
                <option value="SETTINGS">
                  Pengaturan Studio TTD
                </option>
              </select>
            </div>
          </div>
        </div>
        {/* AI Official Report Narrative Writer */}
        <div className="space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 font-display text-xs font-bold text-slate-900">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                Asisten AI Penulis Narasi & Analisis Laporan Resmi
              </h3>
              <p className="text-[11px] text-slate-500">
                Susun paragraf pengantar, analisis rekap data, serta rekomendasi tindak lanjut secara otomatis untuk pratinjau cetak, PDF, dan Word.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={includeNarrative}
                onChange={(e) => setIncludeNarrative(e.target.checked)}
                className="accent-indigo-600"
              />
              Sertakan di Cetak / PDF / Word
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aiStyle}
              onChange={(e) =>
                setAiStyle(e.target.value as 'formal' | 'ringkas' | 'evaluatif')
              }
              aria-label="Gaya penulisan narasi AI"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="formal">Gaya: Formal Resmi Kedinasan</option>
              <option value="ringkas">Gaya: Ringkas Eksekutif</option>
              <option value="evaluatif">Gaya: Evaluatif & Tindak Lanjut</option>
            </select>

            <input
              type="text"
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder="Catatan tambahan untuk AI (opsional, misal: soroti kehadiran & bimbingan karir)..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 sm:min-w-[240px] sm:flex-1"
            />

            <button
              type="button"
              onClick={() => void handleGenerateReportNarrative()}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {aiLoading ? 'Menyusun Narasi...' : 'Buat Narasi Laporan (AI)'}
            </button>

            {narrativeText.trim() && (
              <button
                type="button"
                onClick={() => setNarrativeText('')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                Hapus
              </button>
            )}
          </div>

          {aiError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {aiError}
            </div>
          )}

          <textarea
            rows={4}
            value={narrativeText}
            onChange={(e) => setNarrativeText(e.target.value)}
            placeholder="Narasi hasil AI akan muncul di sini dan dapat Anda sunting bebas sebelum mencetak atau mengekspor..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {(() => {
        const paperSpec = PAPER_SIZE_META[paperSize] || PAPER_SIZE_META.A4;
        const activeW = orientation === 'landscape' ? paperSpec.heightMm : paperSpec.widthMm;
        const marginX = activeW <= 165 ? 10 : 12;
        return (
          <style>{`@media print { @page { size: ${paperSpec.cssSize} ${orientation}; margin: 12mm ${marginX}mm; } }`}</style>
        );
      })()}

      {/* Export Action Buttons */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3.5 sm:px-5">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handlePrint}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 sm:w-auto"
          >
            <Printer className="h-4 w-4" /> Cetak ({PAPER_SIZE_META[paperSize].shortLabel} · {orientation === 'landscape' ? 'Landscape' : 'Portrait'})
          </button>
          <button
            type="button"
            onClick={() => {
              const chartImg = showMonthlyAttendanceChart
                ? renderMonthlyAttendanceChartToDataUrl(monthlyAttendanceSummary) ||
                  undefined
                : undefined;
              void exportSectionsToPdf(
                fileSlug,
                reportTitleMap[reportType],
                reportSubtitle,
                effectiveSettings,
                sections,
                orientation,
                visibility,
                paperSize,
                activeNarrative,
                chartImg
              );
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-rose-700" /> Ekspor PDF
          </button>
          <button
            type="button"
            onClick={() => exportSectionsToExcel(fileSlug, sections)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Ekspor XLS
          </button>
          <button
            type="button"
            onClick={() => {
              const chartImg = showMonthlyAttendanceChart
                ? renderMonthlyAttendanceChartToDataUrl(monthlyAttendanceSummary) ||
                  undefined
                : undefined;
              void exportSectionsToWord(
                fileSlug,
                reportTitleMap[reportType],
                reportSubtitle,
                effectiveSettings,
                sections,
                orientation,
                visibility,
                paperSize,
                activeNarrative,
                chartImg
              );
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-blue-700" /> Ekspor Word (.docx)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-slate-600" /> Ekspor CSV
          </button>
          <button
            type="button"
            onClick={toggleSignatureEditMode}
            className={`col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors sm:w-auto ${
              isEditingSignature
                ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <Move className="h-4 w-4" />
            {isEditingSignature ? 'Selesai Atur TTD' : 'Atur Posisi TTD Bebas'}
          </button>
          {hasUnsavedSignatureLayout && (
            <button
              type="button"
              onClick={handleSaveSignaturePosition}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 sm:w-auto"
            >
              <Save className="h-4 w-4" /> Simpan Posisi TTD
            </button>
          )}
        </div>

        <span className="font-mono text-[11px] font-medium text-slate-500">
          {getPaperDimensionsLabel(paperSize, orientation)}
        </span>
      </div>

      {/* Official Print Preview Sheet (1:1 Millimeter Paper & Margin Parity) */}
      {(() => {
        const paperSpec = PAPER_SIZE_META[paperSize] || PAPER_SIZE_META.A4;
        const activePaperWidthMm =
          orientation === 'landscape' ? paperSpec.heightMm : paperSpec.widthMm;
        const activePaperHeightMm =
          orientation === 'landscape' ? paperSpec.widthMm : paperSpec.heightMm;
        const activeMarginXMm = activePaperWidthMm <= 165 ? 10 : 12;
        const activeMarginYMm = 12;
        const kopLogoSizeMm = activePaperWidthMm <= 165 ? 16 : 20;

        return (
          <div className="print-stage overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/80 p-2 sm:p-5">
            <div
              style={{
                width: `${activePaperWidthMm}mm`,
                minHeight: `${activePaperHeightMm}mm`,
                padding: `${activeMarginYMm}mm ${activeMarginXMm}mm`,
              }}
              className="print-sheet mx-auto rounded-lg border border-slate-200 bg-white shadow-sm transition-all"
            >
              {/* Kop Surat */}
              {visibility.showKopSurat && (
                <div className="flex items-center justify-between gap-3 border-b-4 border-double border-slate-900 pb-3.5">
                  {db.settings.kopLogoLeft ? (
                    <ResilientImage
                      src={db.settings.kopLogoLeft}
                      alt="Logo Kiri Kop Surat"
                      hideOnError
                      style={{
                        width: `${kopLogoSizeMm}mm`,
                        height: `${kopLogoSizeMm}mm`,
                      }}
                      className="shrink-0 object-contain"
                    />
                  ) : (
                    <div
                      style={{
                        width: `${kopLogoSizeMm}mm`,
                        height: `${kopLogoSizeMm}mm`,
                      }}
                      className="shrink-0"
                    />
                  )}

                  <div className="min-w-0 flex-1 text-center">
                    {db.settings.kopLines.map((line, idx) =>
                      line.text.trim() ? (
                        <div
                          key={idx}
                          style={{
                            fontFamily: line.fontFamily,
                            fontSize: `${line.fontSize}px`,
                            fontWeight: line.bold ? 700 : 400,
                            fontStyle: line.italic ? 'italic' : 'normal',
                          }}
                          className="leading-snug break-words text-slate-900"
                        >
                          {line.text}
                        </div>
                      ) : null
                    )}
                  </div>

                  {db.settings.kopLogoRight ? (
                    <ResilientImage
                      src={db.settings.kopLogoRight}
                      alt="Logo Kanan Kop Surat"
                      hideOnError
                      style={{
                        width: `${kopLogoSizeMm}mm`,
                        height: `${kopLogoSizeMm}mm`,
                      }}
                      className="shrink-0 object-contain"
                    />
                  ) : (
                    <div
                      style={{
                        width: `${kopLogoSizeMm}mm`,
                        height: `${kopLogoSizeMm}mm`,
                      }}
                      className="shrink-0"
                    />
                  )}
                </div>
              )}

        {/* Report Title */}
        <div className="my-6 text-center">
          <h3 className="text-base font-bold uppercase tracking-wide text-slate-900">
            {reportTitleMap[reportType]}
          </h3>
          <p className="mt-1 text-xs text-slate-600">{reportSubtitle}</p>
        </div>

        {/* Optional Narrative Block */}
        {activeNarrative && (
          <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50/40 px-4 py-3 text-justify text-xs leading-relaxed whitespace-pre-line text-slate-800">
            <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-700">
              Narasi & Analisis Laporan
            </div>
            {activeNarrative}
          </div>
        )}

        {/* Graphical 30-Day Monthly Attendance Performance Summary */}
        {showMonthlyAttendanceChart && (
          <MonthlyAttendanceReportChart
            summary={monthlyAttendanceSummary}
            activeClassFilter={classFilter}
          />
        )}

        {/* Tables */}
        <div className="space-y-6">
          {sections.map((sec) => (
            <div key={sec.title}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-800">
                {sec.title} ({sec.rows.length} Baris)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-left text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900">
                      {sec.headers.map((h) => (
                        <th key={h} className="border border-slate-300 px-2.5 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sec.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={sec.headers.length}
                          className="border border-slate-300 px-3 py-4 text-center text-slate-500"
                        >
                          Tidak ada data pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      sec.rows.map((r, rIdx) => (
                        <tr key={rIdx} className="even:bg-slate-50/50">
                          {r.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="border border-slate-300 px-2.5 py-1.5 text-slate-800"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>

        {/* Official Signature Block (Live Studio Layout + Interactive Free-Move Controls) */}
        <div className="mt-8">
          <div className="no-print mb-3 rounded-xl border border-slate-200 bg-slate-50/85 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Move className="h-4 w-4 text-blue-600" />
                <span className="font-semibold text-slate-800">
                  {isEditingSignature
                    ? 'Mode Gerak Bebas TTD Aktif — klik & seret gambar TTD guru di mana saja pada halaman'
                    : 'Posisi Gambar TTD Guru & Stempel'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSignatureEditMode}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isEditingSignature
                      ? 'bg-slate-800 text-white hover:bg-slate-900'
                      : 'border border-blue-200 bg-white text-blue-700 hover:bg-blue-50'
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  {isEditingSignature ? 'Selesai Geser' : 'Atur Gerak Bebas TTD'}
                </button>

                {(isEditingSignature || hasUnsavedSignatureLayout) && (
                  <button
                    type="button"
                    onClick={handleSaveSignaturePosition}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      hasUnsavedSignatureLayout
                        ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                        : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {sigSaveNotice ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>{sigSaveNotice ? 'Posisi Tersimpan' : 'Simpan Posisi TTD'}</span>
                  </button>
                )}
              </div>
            </div>

            {sigSaveNotice && (
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
                {sigSaveNotice}
              </div>
            )}

            {isEditingSignature && (() => {
              const effLayout = resolveSignatureLayout(effectiveSettings);
              const activeOverlayKey: 'rightSignImg' | 'leftSignImg' | 'stamp' | null =
                selectedSigItem === 'rightSignImg' ||
                selectedSigItem === 'leftSignImg' ||
                selectedSigItem === 'stamp'
                  ? selectedSigItem
                  : null;
              const activeAsset = activeOverlayKey ? effLayout[activeOverlayKey] : null;

              const elementOptions: Array<{
                key: Exclude<SelectedCanvasItem, null>;
                label: string;
                available: boolean;
              }> = [
                {
                  key: 'rightSignImg',
                  label: 'TTD Guru (Kanan)',
                  available: Boolean(
                    effLayout.rightSignImg.imageUrl &&
                      visibility.showRightBlock &&
                      visibility.showSignatureImages
                  ),
                },
                {
                  key: 'leftSignImg',
                  label: 'TTD Kiri',
                  available: Boolean(
                    effLayout.leftSignImg.imageUrl &&
                      visibility.showLeftBlock &&
                      visibility.showSignatureImages
                  ),
                },
                {
                  key: 'stamp',
                  label: 'Stempel',
                  available: Boolean(effLayout.stamp.imageUrl && visibility.showStamp),
                },
                {
                  key: 'rightBlock',
                  label: 'Teks Kanan',
                  available: visibility.showRightBlock,
                },
                {
                  key: 'leftBlock',
                  label: 'Teks Kiri',
                  available: visibility.showLeftBlock,
                },
              ];

              return (
                <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Elemen:
                      </span>
                      {elementOptions
                        .filter((opt) => opt.available)
                        .map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setSelectedSigItem(opt.key)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              selectedSigItem === opt.key
                                ? 'bg-blue-600 text-white shadow-2xs'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleResetActiveSignaturePosition}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      title="Kembalikan posisi & ukuran ke standar"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset Posisi
                    </button>
                  </div>

                  {!effLayout.rightSignImg.imageUrl && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
                      Gambar TTD Guru belum tersedia untuk penanda tangan ini. Unggah TTD pada menu <strong>Profil Saya</strong> (untuk Guru BK) atau <strong>Data Guru BK</strong>, atau ubah pilihan <em>Penanda Tangan (Kanan)</em> di atas.
                    </div>
                  )}

                  {activeOverlayKey && activeAsset && (
                    <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                          Ukuran:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleSignatureLayoutChange({
                              ...draftSignatureLayout,
                              [activeOverlayKey]: {
                                ...draftSignatureLayout[activeOverlayKey],
                                scale: Number(
                                  Math.max(0.3, activeAsset.scale - 0.1).toFixed(2)
                                ),
                              },
                            })
                          }
                          className="rounded border border-slate-300 p-1 hover:bg-slate-100"
                          title="Perkecil"
                        >
                          <ZoomOut className="h-3 w-3" />
                        </button>
                        <input
                          type="range"
                          min={0.3}
                          max={2.5}
                          step={0.05}
                          value={activeAsset.scale}
                          onChange={(e) =>
                            handleSignatureLayoutChange({
                              ...draftSignatureLayout,
                              [activeOverlayKey]: {
                                ...draftSignatureLayout[activeOverlayKey],
                                scale: Number(e.target.value),
                              },
                            })
                          }
                          className="min-w-[70px] flex-1 accent-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleSignatureLayoutChange({
                              ...draftSignatureLayout,
                              [activeOverlayKey]: {
                                ...draftSignatureLayout[activeOverlayKey],
                                scale: Number(
                                  Math.min(2.5, activeAsset.scale + 0.1).toFixed(2)
                                ),
                              },
                            })
                          }
                          className="rounded border border-slate-300 p-1 hover:bg-slate-100"
                          title="Perbesar"
                        >
                          <ZoomIn className="h-3 w-3" />
                        </button>
                        <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {Math.round(activeAsset.scale * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                          Rotasi:
                        </span>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={activeAsset.rotation}
                          onChange={(e) =>
                            handleSignatureLayoutChange({
                              ...draftSignatureLayout,
                              [activeOverlayKey]: {
                                ...draftSignatureLayout[activeOverlayKey],
                                rotation: Number(e.target.value),
                              },
                            })
                          }
                          className="min-w-[70px] flex-1 accent-blue-600"
                        />
                        <span className="w-10 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                          {activeAsset.rotation}°
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-700">Koordinat:</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700 tabular-nums">
                          X {Number(activeAsset.xPct.toFixed(1))}% · Y{' '}
                          {Number(activeAsset.yPct.toFixed(1))}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <SignatureStudioCanvas
            settings={effectiveSettings}
            editable={isEditingSignature}
            visibility={visibility}
            selectedItem={selectedSigItem}
            onSelectItem={setSelectedSigItem}
            onChangeLayout={handleSignatureLayoutChange}
          />
        </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
