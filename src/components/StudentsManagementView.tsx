import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BioTarget,
  SapaBkDatabase,
  Student,
  UserAccount,
} from '../types';
import { getClassColor, getSchoolClasses } from '../utils/classUtils';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
  parseSpreadsheetFile,
} from '../utils/exportUtils';
import { applyActiveUserToSettings } from '../utils/signatureUtils';
import { splitTempatTanggalLahir } from '../utils/birthDateUtils';
import {
  compressImageFileToDataUrl,
  makeInitialsAvatarDataUri,
} from '../utils/imageUrlUtils';
import { ResilientImage } from './ResilientImage';
import { StudentPerwalianSections } from './StudentPerwalianSections';

interface StudentsManagementViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onAddStudent: (student: Omit<Student, 'id'>) => void;
  onUpdateStudent: (student: Student) => void;
  onDeleteStudents: (studentIds: string[]) => void;
  onImportStudents: (students: Omit<Student, 'id'>[]) => void;
  onOpenBio: (target: BioTarget) => void;
}

const EMPTY_FORM: Omit<Student, 'id'> = {
  nis: '',
  nisn: '',
  nama: '',
  kelas: 'X-1',
  noAbsen: 1,
  tempat: 'Jakarta',
  tanggalLahir: '2010-01-01',
  email: '',
  foto: '',
  alamat: '',
  noHp: '',
  jenisKelamin: 'L',
  status: 'Aktif',
  waliKelas: '',
  guruBk: '-',
  isSekretaris: false,
};

export const StudentsManagementView: React.FC<StudentsManagementViewProps> = ({
  db,
  currentUser,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudents,
  onImportStudents,
  onOpenBio,
}) => {
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);
  const isAdmin = currentUser.role === 'admin';
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [formData, setFormData] = useState<Omit<Student, 'id'>>(EMPTY_FORM);

  // Import statement modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [agreedStatement, setAgreedStatement] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const visibleStudents = useMemo(() => {
    return db.students
      .filter((s) => {
        if (
          currentUser.role === 'guru_bk' &&
          (currentUser.assignedClasses?.length || 0) > 0 &&
          !currentUser.assignedClasses!.includes(s.kelas)
        ) {
          return false;
        }
        if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            s.nama.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q) ||
            s.nisn.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        a.kelas === b.kelas
          ? a.noAbsen - b.noAbsen
          : a.kelas.localeCompare(b.kelas)
      );
  }, [db.students, currentUser, classFilter, search]);

  const allSelected =
    visibleStudents.length > 0 &&
    visibleStudents.every((s) => selectedIds.includes(s.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleStudents.map((s) => s.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const openCreateModal = () => {
    setEditingStudent(null);
    setFormData(EMPTY_FORM);
    setShowFormModal(true);
  };

  const openEditModal = (stu: Student) => {
    setEditingStudent(stu);
    const { id: _ignored, ...rest } = stu;
    const birth = splitTempatTanggalLahir(rest.tempat, rest.tanggalLahir);
    setFormData({
      ...rest,
      tempat: birth.tempat,
      tanggalLahir: birth.tanggalLahir,
    });
    setShowFormModal(true);
  };

  const handleStudentPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void compressImageFileToDataUrl(file, {
      maxSide: 420,
      maxChars: 195000,
    })
      .then((optimized) => {
        setFormData((p) => ({ ...p, foto: optimized }));
      })
      .catch(() => undefined);
    e.target.value = '';
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const avatarColor = getClassColor(formData.kelas);
    const fallbackSvg = makeInitialsAvatarDataUri(formData.nama || 'Siswa', avatarColor);
    const birth = splitTempatTanggalLahir(formData.tempat, formData.tanggalLahir);
    const prepared = {
      ...formData,
      tempat: birth.tempat,
      tanggalLahir: birth.tanggalLahir,
      foto: formData.foto.trim() || fallbackSvg,
    };
    if (editingStudent) {
      onUpdateStudent({ ...prepared, id: editingStudent.id });
    } else {
      onAddStudent(prepared);
    }
    setShowFormModal(false);
  };

  const studentExportHeaders = [
    'NIS',
    'NISN',
    'Nama',
    'Kelas',
    'No Absen',
    'Tempat',
    'Tanggal Lahir',
    'Email',
    'Foto',
    'ALAMAT',
    'NO_HP',
    'JENIS_KELAMIN',
    'Status',
    'Wali Kelas',
    'Guru BK',
    'Sekretaris',
  ];

  const toExportRows = (list: Student[]) =>
    list.map((s) => [
      s.nis,
      s.nisn,
      s.nama,
      s.kelas,
      s.noAbsen,
      s.tempat,
      s.tanggalLahir,
      s.email,
      s.foto,
      s.alamat,
      s.noHp,
      s.jenisKelamin,
      s.status,
      s.waliKelas,
      s.guruBk,
      s.isSekretaris ? 'Ya' : 'Tidak',
    ]);

  const handleDownloadTemplateCsv = () => {
    exportRowsToCsv('template-impor-siswa-sapa-bk', studentExportHeaders, [
      [
        '260199',
        '0069990001',
        'Contoh Nama Siswa',
        'X-1',
        '11',
        'Jakarta',
        '2010-05-12',
        'contoh.siswa@siswa.sapabk.sch.id',
        '',
        'Jl. Pendidikan No. 10, Jakarta',
        '085712345678',
        'L',
        'Aktif',
        'Dra. Endang Sulistyorini',
        'Rizky Pratama, S.Pd.',
        'Tidak',
      ],
    ]);
  };

  const handleDownloadTemplateXls = () => {
    exportSectionsToExcel('template-impor-siswa-sapa-bk', [
      {
        title: 'Data Siswa',
        headers: studentExportHeaders,
        rows: [
          [
            '260199',
            '0069990001',
            'Contoh Nama Siswa',
            'X-1',
            11,
            'Jakarta',
            '2010-05-12',
            'contoh.siswa@siswa.sapabk.sch.id',
            '',
            'Jl. Pendidikan No. 10, Jakarta',
            '085712345678',
            'L',
            'Aktif',
            'Dra. Endang Sulistyorini',
            'Rizky Pratama, S.Pd.',
            'Tidak',
          ],
        ],
      },
    ]);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { rows } = await parseSpreadsheetFile(file);
      if (rows.length === 0) {
        setImportFeedback('Berkas kosong atau format kolom tidak sesuai template.');
        return;
      }
      const mapped: Omit<Student, 'id'>[] = rows
        .filter((r) => r['Nama'] || r['nama'] || r['NIS'] || r['nis'])
        .map((r, idx) => {
          const nama = r['Nama'] || r['nama'] || `Siswa Impor ${idx + 1}`;
          const kelas = r['Kelas'] || r['kelas'] || schoolClasses[0] || 'X-1';
          const color = getClassColor(kelas);
          const foto =
            r['Foto'] ||
            r['foto'] ||
            makeInitialsAvatarDataUri(nama, color);
          const rawTempat =
            r['Tempat'] ||
            r['tempat'] ||
            r['Tempat Lahir'] ||
            r['TTL'] ||
            r['Tempat, Tanggal Lahir'] ||
            '';
          const rawTanggal =
            r['Tanggal Lahir'] ||
            r['tanggalLahir'] ||
            r['Tgl Lahir'] ||
            '';
          const parsedBirth = splitTempatTanggalLahir(rawTempat, rawTanggal);
          return {
            nis: r['NIS'] || r['nis'] || `IMP${Date.now().toString().slice(-4)}${idx}`,
            nisn: r['NISN'] || r['nisn'] || `0099${String(idx + 1).padStart(6, '0')}`,
            nama,
            kelas,
            noAbsen: Number(r['No Absen'] || r['noAbsen'] || idx + 1) || idx + 1,
            tempat: parsedBirth.tempat || 'Jakarta',
            tanggalLahir: parsedBirth.tanggalLahir || '2010-01-01',
            email: r['Email'] || r['email'] || '',
            foto,
            alamat: r['ALAMAT'] || r['Alamat'] || r['alamat'] || '-',
            noHp: r['NO_HP'] || r['No HP'] || r['noHp'] || '-',
            jenisKelamin:
              (r['JENIS_KELAMIN'] || r['Jenis Kelamin'] || 'L').toUpperCase().startsWith('P')
                ? 'P'
                : 'L',
            status: (r['Status'] as Student['status']) || 'Aktif',
            waliKelas: r['Wali Kelas'] || '-',
            guruBk: r['Guru BK'] || db.counselors[0]?.nama || '-',
            isSekretaris:
              (r['Sekretaris'] || '').toLowerCase() === 'ya' ||
              (r['Sekretaris'] || '').toLowerCase() === 'true',
          };
        });
      onImportStudents(mapped);
      setImportFeedback(`Berhasil mengimpor ${mapped.length} data siswa.`);
      setTimeout(() => {
        setShowImportModal(false);
        setImportFeedback(null);
        setAgreedStatement(false);
      }, 1200);
    } catch (err) {
      setImportFeedback(
        err instanceof Error ? err.message : 'Gagal membaca berkas CSV/XLS.'
      );
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Data Siswa Terpadu ({visibleStudents.length} Siswa)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Klik nama siswa untuk melihat biodata lengkap serta mengatur akses Sekretaris Kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                'data-siswa-sapa-bk',
                studentExportHeaders,
                toExportRows(visibleStudents)
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportSectionsToExcel('data-siswa-sapa-bk', [
                {
                  title: 'Data Siswa',
                  headers: studentExportHeaders,
                  rows: toExportRows(visibleStudents),
                },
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
                'data-siswa-sapa-bk',
                'Daftar Data Siswa Sapa BK',
                `Total ${visibleStudents.length} Siswa`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [
                  {
                    title: 'Data Siswa',
                    headers: ['NIS', 'NISN', 'Nama', 'Kelas', 'L/P', 'No HP', 'Guru BK', 'Status'],
                    rows: visibleStudents.map((s) => [
                      s.nis,
                      s.nisn,
                      s.nama,
                      s.kelas,
                      s.jenisKelamin,
                      s.noHp,
                      s.guruBk,
                      s.status,
                    ]),
                  },
                ]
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
                'data-siswa-sapa-bk',
                'Daftar Data Siswa Sapa BK',
                `Total ${visibleStudents.length} Siswa`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [
                  {
                    title: 'Data Siswa',
                    headers: ['NIS', 'NISN', 'Nama', 'Kelas', 'L/P', 'No HP', 'Guru BK', 'Status'],
                    rows: visibleStudents.map((s) => [
                      s.nis,
                      s.nisn,
                      s.nama,
                      s.kelas,
                      s.jenisKelamin,
                      s.noHp,
                      s.guruBk,
                      s.status,
                    ]),
                  },
                ]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-blue-700" /> Word
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
              >
                <Upload className="h-3.5 w-3.5" /> Impor CSV/XLS
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Siswa
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter & Bulk Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Nama, NIS, NISN..."
              className="w-60 rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs text-slate-900"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Kelas</option>
            {schoolClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>
        </div>

        {isAdmin && selectedIds.length > 0 && (
          <div className="flex items-center gap-3 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
            <span className="font-semibold tabular-nums">
              {selectedIds.length} siswa dipilih
            </span>
            <button
              type="button"
              onClick={() => {
                onDeleteStudents(selectedIds);
                setSelectedIds([]);
              }}
              className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Terpilih
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                {isAdmin && (
                  <th className="w-10 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="accent-teal-700"
                    />
                  </th>
                )}
                <th className="px-3 py-3 font-semibold">NIS / NISN</th>
                <th className="px-3 py-3 font-semibold">Nama Lengkap</th>
                <th className="px-3 py-3 font-semibold">Kelas & Absen</th>
                <th className="px-3 py-3 font-semibold">L/P</th>
                <th className="px-3 py-3 font-semibold">No. HP</th>
                <th className="px-3 py-3 font-semibold">Guru BK Pengampu</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                {isAdmin && <th className="px-3 py-3 text-right font-semibold">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleStudents.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  {isAdmin && (
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(s.id)}
                        onChange={() => toggleSelectOne(s.id)}
                        className="accent-teal-700"
                      />
                    </td>
                  )}
                  <td className="px-3 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                    <div>{s.nis}</div>
                    <div className="text-[11px] text-slate-400">{s.nisn}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <ResilientImage
                        src={s.foto}
                        alt={s.nama}
                        fallbackName={s.nama}
                        fallbackBg={getClassColor(s.kelas)}
                        className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
                      />
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenBio({ kind: 'student', id: s.id })}
                          className="font-semibold text-slate-900 hover:text-teal-700 hover:underline text-left"
                        >
                          {s.nama}
                        </button>
                        {s.isSekretaris && (
                          <span className="ml-1.5 text-[11px] font-semibold text-teal-700">
                            · Sekretaris
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                    {s.kelas} · #{s.noAbsen}
                  </td>
                  <td className="px-3 py-2.5">{s.jenisKelamin}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {s.noHp}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {(() => {
                      const matchedCounselor = db.counselors.find(
                        (c) =>
                          c.nama.trim().toLowerCase() ===
                          (s.guruBk || '').trim().toLowerCase()
                      );
                      return matchedCounselor ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenBio({ kind: 'counselor', id: matchedCounselor.id })
                          }
                          className="text-left font-medium text-teal-800 hover:underline"
                        >
                          {s.guruBk}
                        </button>
                      ) : (
                        s.guruBk
                      );
                    })()}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-700">{s.status}</td>
                  {isAdmin && (
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        className="mr-2 inline-flex items-center gap-1 text-teal-700 hover:underline"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStudents([s.id])}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Student Modal */}
      {showFormModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {editingStudent ? 'Edit Data & Buku Induk Siswa' : 'Tambah Data Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-4 overflow-y-auto p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Foto Siswa (Unggah File / URL / Link Google Drive)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <ResilientImage
                    src={formData.foto}
                    alt={formData.nama || 'Preview Foto'}
                    fallbackName={formData.nama || 'Siswa'}
                    fallbackBg={getClassColor(formData.kelas)}
                    className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover"
                  />
                  <input
                    type="text"
                    value={formData.foto}
                    onChange={(e) => setFormData((p) => ({ ...p, foto: e.target.value }))}
                    placeholder="https://... atau link berbagi Google Drive"
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5" />
                    Unggah Foto
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleStudentPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <StudentPerwalianSections
                student={formData}
                mode="admin"
                settings={db.settings}
                schoolClasses={schoolClasses}
                counselorNames={db.counselors.map((c) => c.nama)}
                onChangeStudent={(updater) => setFormData((prev) => updater(prev))}
              />

              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-[#0a369d]">
                Akun login siswa otomatis aktif untuk siswa berstatus <strong>Aktif</strong> menggunakan <span className="font-mono font-semibold">Username = NIS</span> dan <span className="font-mono font-semibold">Kata Sandi = NISN</span>.
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  id="stu-sekretaris-check"
                  type="checkbox"
                  checked={formData.isSekretaris}
                  onChange={(e) => setFormData((p) => ({ ...p, isSekretaris: e.target.checked }))}
                  className="accent-teal-700"
                />
                <label htmlFor="stu-sekretaris-check" className="text-xs font-medium text-slate-800">
                  Berikan Hak Akses Sekretaris Kelas (Input Absensi Harian)
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan Data Siswa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import CSV / XLS Statement Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Pernyataan & Impor Data Siswa (CSV / XLS)
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6 text-xs text-slate-700">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 leading-relaxed text-amber-900">
                <p className="font-semibold">Pernyataan Tanggung Jawab Data:</p>
                <p className="mt-1">
                  Saya menyatakan bahwa berkas data siswa (NIS, NISN, Nama, Kelas, dan kontak) yang diimpor telah diverifikasi kebenarannya, sesuai dengan struktur kolom template resmi Sapa BK, dan digunakan sesuai privasi layanan Bimbingan & Konseling sekolah.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadTemplateCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-teal-700" />
                  Download Template CSV
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTemplateXls}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Download Template XLS
                </button>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <input
                  type="checkbox"
                  checked={agreedStatement}
                  onChange={(e) => setAgreedStatement(e.target.checked)}
                  className="mt-0.5 accent-teal-700"
                />
                <span className="font-medium text-slate-800">
                  Saya menyetujui pernyataan di atas dan siap mengunggah berkas CSV/Excel.
                </span>
              </label>

              {importFeedback && (
                <p className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 font-medium text-teal-900">
                  {importFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Tutup
                </button>
                <label
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors ${
                    agreedStatement
                      ? 'cursor-pointer bg-teal-700 hover:bg-teal-800'
                      : 'cursor-not-allowed bg-slate-300'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Pilih Berkas CSV / XLSX
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    disabled={!agreedStatement}
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
