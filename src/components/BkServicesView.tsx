import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPlus,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BK_SERVICE_FIELDS,
  BK_SERVICE_TYPES,
} from '../data/seedData';
import { authHeaders } from '../services/apiClient';
import { getSchoolClasses } from '../utils/classUtils';
import {
  BioTarget,
  BkServiceField,
  BkServiceRecord,
  BkServiceStatus,
  BkServiceType,
  PrintOrientation,
  PrintPaperSize,
  SapaBkDatabase,
  ServiceScopeMode,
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

interface BkServicesViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onCreateService: (record: Omit<BkServiceRecord, 'id'>) => void;
  onCreateManyServices?: (records: Array<Omit<BkServiceRecord, 'id'>>) => void;
  onUpdateService: (record: BkServiceRecord) => void;
  onDeleteService: (id: string) => void;
  onOpenBio: (target: BioTarget) => void;
  onOpenOfficialReport: () => void;
}

const STATUS_OPTIONS: BkServiceStatus[] = [
  'Diajukan',
  'Terjadwal',
  'Berlangsung',
  'Selesai',
];

const STATUS_STYLE: Record<BkServiceStatus, string> = {
  Diajukan: 'text-amber-700',
  Terjadwal: 'text-blue-700',
  Berlangsung: 'text-indigo-700',
  Selesai: 'text-emerald-700',
};

const INDIVIDUAL_DEFAULT_SERVICES: BkServiceType[] = [
  'Konseling Individual',
  'Layanan Konsultasi',
  'Kunjungan Rumah (Home Visit)',
  'Alih Tangan Kasus',
];

export const BkServicesView: React.FC<BkServicesViewProps> = ({
  db,
  currentUser,
  onCreateService,
  onCreateManyServices,
  onUpdateService,
  onDeleteService,
  onOpenBio,
  onOpenOfficialReport,
}) => {
  const isStaff = currentUser.role === 'admin' || currentUser.role === 'guru_bk';
  const records = db.bkServices || [];

  // Filters
  const [bidangFilter, setBidangFilter] = useState<'ALL' | BkServiceField>('ALL');
  const [jenisFilter, setJenisFilter] = useState<'ALL' | BkServiceType>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BkServiceStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportOrientation, setExportOrientation] = useState<PrintOrientation>(
    db.settings.printOrientation || 'portrait'
  );
  const [exportPaperSize, setExportPaperSize] = useState<PrintPaperSize>(() =>
    resolvePaperSize(db.settings)
  );

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [tanggal, setTanggal] = useState('2026-11-21');
  const [jenisLayanan, setJenisLayanan] = useState<BkServiceType>('Layanan Informasi');
  const [bidangLayanan, setBidangLayanan] = useState<BkServiceField>('Karir');
  const [scopeMode, setScopeMode] = useState<ServiceScopeMode>('menyeluruh');
  const [splitIndividual, setSplitIndividual] = useState<boolean>(true);
  const [topik, setTopik] = useState('');
  const [counselorId, setCounselorId] = useState(
    currentUser.role === 'guru_bk' && currentUser.linkedId
      ? currentUser.linkedId
      : db.counselors[0]?.id || ''
  );
  const [lokasi, setLokasi] = useState('Ruang Bimbingan & Konseling');
  const [uraianPermasalahan, setUraianPermasalahan] = useState('');
  const [tindakanHasil, setTindakanHasil] = useState('');
  const [tindakLanjut, setTindakLanjut] = useState('');
  const [status, setStatus] = useState<BkServiceStatus>(
    isStaff ? 'Terjadwal' : 'Diajukan'
  );

  // Student picker state (for staff)
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [pickerClassFilter, setPickerClassFilter] = useState<string>('ALL');
  const [pickerSearch, setPickerSearch] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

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

  const currentStudent = useMemo(
    () =>
      !isStaff ? db.students.find((s) => s.id === currentUser.linkedId) || null : null,
    [db.students, currentUser.linkedId, isStaff]
  );

  const visibleRecords = useMemo(() => {
    return records
      .filter((r) => {
        if (!isStaff && currentStudent) {
          const involvesStudent =
            r.studentIds.includes(currentStudent.id) ||
            r.kelasList.includes(currentStudent.kelas);
          if (!involvesStudent) return false;
        }
        if (bidangFilter !== 'ALL' && r.bidangLayanan !== bidangFilter) return false;
        if (jenisFilter !== 'ALL' && r.jenisLayanan !== jenisFilter) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (classFilter !== 'ALL' && !r.kelasList.includes(classFilter)) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchText =
            r.topik.toLowerCase().includes(q) ||
            r.jenisLayanan.toLowerCase().includes(q) ||
            r.counselorName.toLowerCase().includes(q) ||
            r.uraianPermasalahan.toLowerCase().includes(q) ||
            r.tindakanHasil.toLowerCase().includes(q) ||
            r.studentNames.some((n) => n.toLowerCase().includes(q)) ||
            r.kelasList.some((k) => k.toLowerCase().includes(q));
          if (!matchText) return false;
        }
        return true;
      })
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [
    records,
    isStaff,
    currentStudent,
    bidangFilter,
    jenisFilter,
    statusFilter,
    classFilter,
    searchQuery,
  ]);

  const stats = useMemo(() => {
    const scopeList = !isStaff && currentStudent
      ? records.filter(
          (r) =>
            r.studentIds.includes(currentStudent.id) ||
            r.kelasList.includes(currentStudent.kelas)
        )
      : records;

    return {
      total: scopeList.length,
      selesai: scopeList.filter((r) => r.status === 'Selesai').length,
      aktif: scopeList.filter(
        (r) => r.status === 'Terjadwal' || r.status === 'Berlangsung'
      ).length,
      diajukan: scopeList.filter((r) => r.status === 'Diajukan').length,
    };
  }, [records, isStaff, currentStudent]);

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

  const resetForm = (
    presetType: BkServiceType = 'Layanan Informasi',
    presetMode?: ServiceScopeMode
  ) => {
    const inferredMode: ServiceScopeMode =
      presetMode ||
      (!isStaff
        ? 'individu'
        : INDIVIDUAL_DEFAULT_SERVICES.includes(presetType)
        ? 'individu'
        : 'menyeluruh');

    setEditingId(null);
    setTanggal(new Date().toISOString().slice(0, 10));
    setJenisLayanan(presetType);
    setBidangLayanan('Karir');
    setScopeMode(inferredMode);
    setSplitIndividual(true);
    setTopik('');
    setCounselorId(
      currentUser.role === 'guru_bk' && currentUser.linkedId
        ? currentUser.linkedId
        : db.counselors[0]?.id || ''
    );
    setLokasi('Ruang Bimbingan & Konseling');
    setUraianPermasalahan('');
    setTindakanHasil('');
    setTindakLanjut('');
    setStatus(isStaff ? 'Terjadwal' : 'Diajukan');
    setSelectedClasses([]);
    setSelectedStudentIds([]);
    setPickerClassFilter('ALL');
    setPickerSearch('');
    setAiError(null);
    setAiLoading(false);
  };

  const openCreateModal = (
    presetType: BkServiceType = 'Layanan Informasi',
    presetMode?: ServiceScopeMode
  ) => {
    resetForm(presetType, presetMode);
    setShowModal(true);
  };

  const openEditModal = (rec: BkServiceRecord) => {
    setEditingId(rec.id);
    setTanggal(rec.tanggal);
    setJenisLayanan(rec.jenisLayanan);
    setBidangLayanan(rec.bidangLayanan);
    setScopeMode(
      rec.scopeMode ||
        (rec.studentIds.length <= 1 ? 'individu' : 'menyeluruh')
    );
    setSplitIndividual(false);
    setTopik(rec.topik);
    setCounselorId(rec.counselorId);
    setLokasi(rec.lokasi);
    setUraianPermasalahan(rec.uraianPermasalahan);
    setTindakanHasil(rec.tindakanHasil);
    setTindakLanjut(rec.tindakLanjut);
    setStatus(rec.status);
    setSelectedClasses(rec.kelasList);
    setSelectedStudentIds(rec.studentIds);
    setShowModal(true);
  };

  const handleSelectAllClasses = () => {
    setScopeMode('menyeluruh');
    setSelectedClasses([...schoolClasses]);
    setSelectedStudentIds(db.students.map((s) => s.id));
  };

  const handleClearTargets = () => {
    setSelectedClasses([]);
    setSelectedStudentIds([]);
  };

  const handleGenerateServiceAi = async () => {
    if (!topik.trim()) {
      setAiError('Isi Topik / Judul Layanan terlebih dahulu agar AI dapat menyusun draf.');
      return;
    }
    setAiError(null);
    setAiLoading(true);
    try {
      const sasaran =
        selectedClasses.length > 0
          ? `Kelas ${selectedClasses.join(', ')} (${selectedStudentIds.length} siswa)`
          : currentStudent
          ? `${currentStudent.nama} (${currentStudent.kelas})`
          : `${selectedStudentIds.length || 'Peserta didik'} siswa`;
      const res = await fetch('/api/ai/report', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          mode: 'bk_service',
          context: {
            jenisLayanan,
            bidangLayanan,
            topik: topik.trim(),
            scopeMode,
            sasaran,
          },
        }),
      });
      const data = (await res.json()) as {
        uraianPermasalahan?: string;
        tindakanHasil?: string;
        tindakLanjut?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyusun draf layanan dengan AI.');
      }
      if (data.uraianPermasalahan) setUraianPermasalahan(data.uraianPermasalahan);
      if (data.tindakanHasil) setTindakanHasil(data.tindakanHasil);
      if (data.tindakLanjut) setTindakLanjut(data.tindakLanjut);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Gagal menghubungi asisten penulisan AI.'
      );
    } finally {
      setAiLoading(false);
    }
  };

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topik.trim()) return;
    const counselor =
      db.counselors.find((c) => c.id === counselorId) || db.counselors[0];

    let finalStudentIds = selectedStudentIds;
    let finalStudentNames: string[] = [];
    let finalKelasList: string[] = [];

    if (!isStaff && currentStudent) {
      if (scopeMode === 'menyeluruh') {
        const classmates = db.students.filter((s) => s.kelas === currentStudent.kelas);
        finalStudentIds = classmates.map((s) => s.id);
        finalStudentNames = [
          `Usulan Kelas ${currentStudent.kelas} (${classmates.length} siswa) — oleh ${currentStudent.nama}`,
        ];
        finalKelasList = [currentStudent.kelas];
      } else {
        finalStudentIds = [currentStudent.id];
        finalStudentNames = [currentStudent.nama];
        finalKelasList = [currentStudent.kelas];
      }
    } else {
      const pickedStudents = db.students.filter((s) =>
        selectedStudentIds.includes(s.id)
      );

      // Separate individual records per student when staff picks Individu + splitIndividual
      if (
        !editingId &&
        scopeMode === 'individu' &&
        splitIndividual &&
        pickedStudents.length > 1 &&
        onCreateManyServices
      ) {
        const payloads: Array<Omit<BkServiceRecord, 'id'>> = pickedStudents.map((stu) => ({
          tanggal,
          jenisLayanan,
          bidangLayanan,
          topik: topik.trim(),
          counselorId: counselor?.id || '',
          counselorName: counselor?.nama || currentUser.name,
          studentIds: [stu.id],
          studentNames: [stu.nama],
          kelasList: [stu.kelas],
          uraianPermasalahan: uraianPermasalahan.trim() || '-',
          tindakanHasil: tindakanHasil.trim() || '-',
          tindakLanjut: tindakLanjut.trim() || '-',
          lokasi: lokasi.trim() || 'Ruang BK',
          status,
          submittedByRole: currentUser.role,
          scopeMode: 'individu',
        }));
        onCreateManyServices(payloads);
        setShowModal(false);
        resetForm();
        return;
      }

      finalKelasList = Array.from(
        new Set([...selectedClasses, ...pickedStudents.map((s) => s.kelas)])
      );

      if (
        scopeMode === 'menyeluruh' &&
        schoolClasses.length > 0 &&
        schoolClasses.every((cls) => finalKelasList.includes(cls))
      ) {
        finalStudentNames = [
          `Seluruh Siswa Sekolah (${pickedStudents.length} siswa · ${finalKelasList.length} kelas)`,
        ];
      } else {
        // Summarize display name if entire classes are picked
        const wholeClassLabels: string[] = [];
        const coveredByWholeClass = new Set<string>();
        selectedClasses.forEach((cls) => {
          const allInCls = db.students.filter((s) => s.kelas === cls);
          if (
            allInCls.length > 0 &&
            allInCls.every((s) => selectedStudentIds.includes(s.id))
          ) {
            wholeClassLabels.push(`Seluruh Siswa Kelas ${cls} (${allInCls.length} siswa)`);
            allInCls.forEach((s) => coveredByWholeClass.add(s.id));
          }
        });
        const individualNames = pickedStudents
          .filter((s) => !coveredByWholeClass.has(s.id))
          .map((s) => s.nama);

        finalStudentNames = [...wholeClassLabels, ...individualNames];
        if (finalStudentNames.length === 0 && finalKelasList.length > 0) {
          finalStudentNames = [`Peserta Kelas ${finalKelasList.join(', ')}`];
        }
        if (finalStudentNames.length === 0) {
          finalStudentNames = ['Umum / Menyeluruh'];
        }
      }
    }

    const payload: Omit<BkServiceRecord, 'id'> = {
      tanggal,
      jenisLayanan,
      bidangLayanan,
      topik: topik.trim(),
      counselorId: counselor?.id || '',
      counselorName: counselor?.nama || currentUser.name,
      studentIds: finalStudentIds,
      studentNames: finalStudentNames,
      kelasList: finalKelasList,
      uraianPermasalahan: uraianPermasalahan.trim() || '-',
      tindakanHasil: tindakanHasil.trim() || (isStaff ? '-' : 'Menunggu tindak lanjut Guru BK.'),
      tindakLanjut: tindakLanjut.trim() || '-',
      lokasi: lokasi.trim() || 'Ruang BK',
      status: isStaff ? status : 'Diajukan',
      submittedByRole: currentUser.role,
      scopeMode,
    };

    if (editingId) {
      onUpdateService({ ...payload, id: editingId });
    } else {
      onCreateService(payload);
    }

    setShowModal(false);
    resetForm();
  };

  // Export helpers
  const exportSections = useMemo<ReportSection[]>(() => {
    return [
      {
        title: 'Laporan Pelaksanaan Layanan-Layanan Bimbingan & Konseling',
        headers: [
          'Tanggal',
          'Jenis Layanan',
          'Bidang',
          'Topik / Materi',
          'Sasaran Siswa / Kelas',
          'Guru BK',
          'Tindakan & Hasil',
          'Tindak Lanjut',
          'Status',
        ],
        rows: visibleRecords.map((r) => [
          r.tanggal,
          r.jenisLayanan,
          r.bidangLayanan,
          r.topik,
          `${r.studentNames.join(', ')}${r.kelasList.length ? ` (${r.kelasList.join(', ')})` : ''}`,
          r.counselorName,
          r.tindakanHasil,
          r.tindakLanjut,
          r.status,
        ]),
      },
    ];
  }, [visibleRecords]);

  const exportSubtitle = `Bidang: ${bidangFilter === 'ALL' ? 'Semua Bidang' : bidangFilter} · Jenis: ${
    jenisFilter === 'ALL' ? 'Semua Layanan' : jenisFilter
  } · Kelas: ${classFilter === 'ALL' ? 'Semua Kelas' : classFilter}`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Layanan-Layanan Bimbingan & Konseling
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isStaff
              ? 'Dokumentasi & pengelolaan 12 jenis layanan BK (Orientasi, Informasi, Penempatan, Konten, Konseling, Konsultasi, Mediasi, Advokasi, Home Visit, Alih Tangan Kasus) beserta laporan resmi.'
              : 'Lihat layanan bimbingan yang melibatkan Anda atau ajukan permintaan layanan BK secara langsung kepada Guru BK.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isStaff && (
            <button
              type="button"
              onClick={onOpenOfficialReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4 text-blue-600" />
              Pratinjau Cetak Kop Surat
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal('Layanan Informasi', 'menyeluruh')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            <Users className="h-4 w-4" />
            Isi Menyeluruh
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('Konseling Individual', 'individu')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {isStaff ? 'Isi Individu / Catat' : 'Ajukan Layanan BK'}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Layanan Tercatat</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.total}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Layanan Selesai</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.selesai}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Terjadwal & Berlangsung</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.aktif}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
            <ClipboardPlus className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Pengajuan Siswa</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {stats.diajukan}
            </p>
          </div>
        </div>
      </div>

      {/* All 12 Active BK Services Catalog */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-wide text-slate-800">
              Seluruh 12 Layanan BK Aktif (Siap Diisi Menyeluruh & Individu)
            </h3>
            <p className="text-[11px] text-slate-500">
              Klik salah satu layanan untuk langsung mengisi form atau memfilter catatan layanan tersebut.
            </p>
          </div>
          {jenisFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setJenisFilter('ALL')}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Tampilkan Semua 12 Layanan
            </button>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {BK_SERVICE_TYPES.map((svcType) => {
            const count = records.filter((r) => r.jenisLayanan === svcType).length;
            const isActiveFilter = jenisFilter === svcType;
            return (
              <div
                key={svcType}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
                  isActiveFilter
                    ? 'border-blue-400 bg-blue-50/70'
                    : 'border-slate-200/80 bg-slate-50/60 hover:border-blue-200 hover:bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setJenisFilter((prev) => (prev === svcType ? 'ALL' : svcType))
                  }
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span className="truncate font-semibold text-slate-800">
                      {svcType}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-3 font-mono text-[10px] text-slate-500 tabular-nums">
                    Aktif · {count} catatan
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal(svcType)}
                  className="shrink-0 rounded-lg border border-blue-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-600 hover:bg-blue-600 hover:text-white"
                >
                  + Isi
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filters & Direct Export Bar */}
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Bidang filter buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...BK_SERVICE_FIELDS] as const).map((field) => (
              <button
                key={field}
                type="button"
                onClick={() => setBidangFilter(field)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  bidangFilter === field
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {field === 'ALL' ? 'Semua Bidang' : `Bidang ${field}`}
              </button>
            ))}
          </div>

          {/* Direct export actions */}
          {isStaff && (
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={exportPaperSize}
                onChange={(e) =>
                  setExportPaperSize(e.target.value as PrintPaperSize)
                }
                aria-label="Jenis Kertas Ekspor"
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
              >
                {PAPER_SIZE_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortLabel}
                  </option>
                ))}
              </select>
              <div className="mr-1 flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setExportOrientation('portrait')}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    exportOrientation === 'portrait'
                      ? 'bg-white text-blue-600 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => setExportOrientation('landscape')}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    exportOrientation === 'landscape'
                      ? 'bg-white text-blue-600 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Landscape
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  void exportSectionsToPdf(
                    'laporan-layanan-bk',
                    'Laporan Pelaksanaan Layanan-Layanan Bimbingan & Konseling',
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
                onClick={() =>
                  exportSectionsToExcel('laporan-layanan-bk', exportSections)
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> XLS
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportSectionsToWord(
                    'laporan-layanan-bk',
                    'Laporan Pelaksanaan Layanan-Layanan Bimbingan & Konseling',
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
                    'laporan-layanan-bk',
                    exportSections[0].headers,
                    exportSections[0].rows
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-slate-600" /> CSV
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari topik, siswa, hasil layanan..."
              className="w-full rounded-lg border border-slate-200 bg-[#f4f7fe] py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={jenisFilter}
            onChange={(e) => setJenisFilter(e.target.value as 'ALL' | BkServiceType)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Jenis Layanan (12)</option>
            {BK_SERVICE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {isStaff ? (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
            >
              <option value="ALL">Semua Kelas</option>
              {allowedClasses.map((k) => (
                <option key={k} value={k}>
                  Kelas {k}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Kelas Anda: <strong className="ml-1 text-slate-900">{currentStudent?.kelas || '-'}</strong>
            </div>
          )}

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BkServiceStatus)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Status</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Service Records List */}
      <div className="space-y-3">
        {visibleRecords.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center text-xs text-slate-500 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
            Belum ada catatan layanan BK yang cocok dengan filter ini.
          </div>
        ) : (
          visibleRecords.map((rec) => {
            const singleStudents =
              rec.studentIds.length > 0 && rec.studentIds.length <= 5
                ? db.students.filter((s) => rec.studentIds.includes(s.id))
                : [];

            return (
              <article
                key={rec.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-blue-600 tabular-nums">
                        {rec.tanggal}
                      </span>
                      <span>·</span>
                      <span className="font-semibold text-slate-800">
                        {rec.jenisLayanan}
                      </span>
                      <span>·</span>
                      <span>Bidang {rec.bidangLayanan}</span>
                      <span>·</span>
                      <span
                        className={`font-semibold ${
                          (rec.scopeMode ||
                            (rec.studentIds.length <= 1 ? 'individu' : 'menyeluruh')) ===
                          'individu'
                            ? 'text-violet-700'
                            : 'text-teal-700'
                        }`}
                      >
                        {(rec.scopeMode ||
                          (rec.studentIds.length <= 1 ? 'individu' : 'menyeluruh')) ===
                        'individu'
                          ? 'Individu'
                          : 'Menyeluruh'}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-400" />
                        {rec.lokasi}
                      </span>
                    </div>

                    <h3 className="mt-1.5 font-display text-sm font-bold text-slate-900">
                      {rec.topik}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {isStaff ? (
                      <>
                        <select
                          value={rec.status}
                          onChange={(e) =>
                            onUpdateService({
                              ...rec,
                              status: e.target.value as BkServiceStatus,
                            })
                          }
                          className={`rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[rec.status]}`}
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          title="Edit layanan BK"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteService(rec.id)}
                          title="Hapus catatan layanan"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <span className={`text-xs font-bold ${STATUS_STYLE[rec.status]}`}>
                        {rec.status}
                      </span>
                    )}
                  </div>
                </div>

                {/* Detail Grid */}
                <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 text-xs text-slate-700 md:grid-cols-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Latar Belakang / Kebutuhan
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {rec.uraianPermasalahan}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Tindakan & Hasil Layanan
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {rec.tindakanHasil}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Rencana Tindak Lanjut
                    </p>
                    <p className="mt-1 leading-relaxed text-slate-700">
                      {rec.tindakLanjut}
                    </p>
                  </div>
                </div>

                {/* Footer: Counselor & Target Students */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-400">Guru BK:</span>
                    <button
                      type="button"
                      onClick={() =>
                        rec.counselorId &&
                        onOpenBio({ kind: 'counselor', id: rec.counselorId })
                      }
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      {rec.counselorName}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    {singleStudents.length > 0 ? (
                      singleStudents.map((stu, idx) => (
                        <React.Fragment key={stu.id}>
                          {idx > 0 && <span className="text-slate-400">,</span>}
                          <button
                            type="button"
                            onClick={() => onOpenBio({ kind: 'student', id: stu.id })}
                            className="font-semibold text-slate-800 hover:text-blue-600 hover:underline"
                          >
                            {stu.nama} ({stu.kelas})
                          </button>
                        </React.Fragment>
                      ))
                    ) : (
                      <span className="font-medium text-slate-700">
                        {rec.studentNames.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {editingId
                    ? 'Edit Catatan Layanan BK'
                    : isStaff
                    ? 'Catat Pelaksanaan Layanan BK'
                    : 'Ajukan Permintaan Layanan BK'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isStaff
                    ? 'Lengkapi rincian layanan untuk langsung masuk ke rekap & laporan resmi.'
                    : 'Pilih jenis layanan dan Guru BK yang ingin Anda temui.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jenis Layanan BK
                  </label>
                  <select
                    value={jenisLayanan}
                    onChange={(e) =>
                      setJenisLayanan(e.target.value as BkServiceType)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {BK_SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Bidang Layanan
                  </label>
                  <select
                    value={bidangLayanan}
                    onChange={(e) =>
                      setBidangLayanan(e.target.value as BkServiceField)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {BK_SERVICE_FIELDS.map((b) => (
                      <option key={b} value={b}>
                        Bidang {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Tanggal Layanan
                  </label>
                  <input
                    type="date"
                    required
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Guru BK Pelaksana
                  </label>
                  <select
                    value={counselorId}
                    onChange={(e) => setCounselorId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {db.counselors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    value={lokasi}
                    onChange={(e) => setLokasi(e.target.value)}
                    placeholder="Ruang BK / Kelas"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Topik / Judul Layanan <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={topik}
                  onChange={(e) => setTopik(e.target.value)}
                  placeholder="Contoh: Konsultasi Pemilihan Jurusan Kuliah / Mediasi Kelompok"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              {/* Mode Pengisian: Menyeluruh vs Individu */}
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Mode Pengisian Layanan
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {isStaff
                        ? 'Pilih pengisian Menyeluruh (klasikal / banyak kelas) atau Individu (per siswa).'
                        : 'Ajukan untuk diri sendiri (Individu) atau usulan klasikal untuk kelas Anda.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-white p-0.5 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setScopeMode('menyeluruh')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        scopeMode === 'menyeluruh'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Menyeluruh
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeMode('individu')}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        scopeMode === 'individu'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Individu
                    </button>
                  </div>
                </div>

                {!isStaff && currentStudent && (
                  <p className="mt-2 text-[11px] font-medium text-blue-800">
                    {scopeMode === 'individu'
                      ? `Sasaran: Individu atas nama ${currentStudent.nama} (${currentStudent.kelas}).`
                      : `Sasaran: Usulan klasikal menyeluruh untuk Kelas ${currentStudent.kelas}.`}
                  </p>
                )}
              </div>

              {isStaff && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Sasaran {scopeMode === 'menyeluruh' ? 'Kelas & Siswa Menyeluruh' : 'Siswa Individu'} ({selectedStudentIds.length} siswa dipilih)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectAllClasses}
                        className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Pilih Semua Kelas ({db.students.length} Siswa)
                      </button>
                      <button
                        type="button"
                        onClick={handleClearTargets}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>

                  {/* Class quick buttons */}
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {schoolClasses.map((cls) => {
                      const active = selectedClasses.includes(cls);
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => toggleClassPick(cls)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {cls}
                        </button>
                      );
                    })}
                  </div>

                  {scopeMode === 'individu' && !editingId && selectedStudentIds.length > 1 && (
                    <label className="mb-3 flex cursor-pointer items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/70 px-3 py-2 text-[11px] font-medium text-violet-900">
                      <input
                        type="checkbox"
                        checked={splitIndividual}
                        onChange={(e) => setSplitIndividual(e.target.checked)}
                        className="accent-violet-700"
                      />
                      <span>
                        Buat catatan layanan <strong>individu terpisah</strong> untuk masing-masing dari{' '}
                        {selectedStudentIds.length} siswa terpilih (otomatis masuk laporan per individu).
                      </span>
                    </label>
                  )}

                  {/* Individual student search & pick */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Cari nama atau NIS siswa..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                    <select
                      value={pickerClassFilter}
                      onChange={(e) => setPickerClassFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="ALL">Semua Kelas</option>
                      {schoolClasses.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-2 grid max-h-36 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 sm:grid-cols-2">
                    {pickerStudents.map((stu) => {
                      const checked = selectedStudentIds.includes(stu.id);
                      return (
                        <label
                          key={stu.id}
                          className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[11px] ${
                            checked ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentPick(stu.id)}
                          />
                          <span className="truncate font-medium">
                            {stu.nama} ({stu.kelas})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    {isStaff
                      ? 'Uraian Permasalahan / Latar Belakang'
                      : 'Uraian Kebutuhan / Keluhan'}
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleGenerateServiceAi()}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3 py-1 text-[11px] font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-50 disabled:opacity-60"
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiLoading ? 'Menyusun Draf...' : 'Bantu Tulis dengan AI'}
                  </button>
                </div>
                {aiError && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                    {aiError}
                  </p>
                )}
                <textarea
                  rows={2}
                  value={uraianPermasalahan}
                  onChange={(e) => setUraianPermasalahan(e.target.value)}
                  placeholder="Jelaskan kondisi awal, kebutuhan layanan, atau topik yang ingin dibahas..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </div>

              {isStaff && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Tindakan & Hasil Layanan
                      </label>
                      <textarea
                        rows={2}
                        value={tindakanHasil}
                        onChange={(e) => setTindakanHasil(e.target.value)}
                        placeholder="Ringkasan intervensi, kesepakatan, atau hasil layanan..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Rencana Tindak Lanjut
                      </label>
                      <textarea
                        rows={2}
                        value={tindakLanjut}
                        onChange={(e) => setTindakLanjut(e.target.value)}
                        placeholder="Evaluasi berkala, rujukan, atau pemantauan lanjutan..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Status Layanan
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as BkServiceStatus)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {editingId
                    ? 'Simpan Perubahan'
                    : isStaff
                    ? 'Simpan Layanan BK'
                    : 'Kirim Pengajuan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
