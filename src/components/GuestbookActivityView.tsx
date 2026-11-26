import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
} from 'lucide-react';
import { ActivityCategory, BioTarget, SapaBkDatabase, UserAccount } from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
} from '../utils/exportUtils';
import { applyActiveUserToSettings } from '../utils/signatureUtils';

interface GuestbookActivityViewProps {
  db: SapaBkDatabase;
  currentUser?: UserAccount;
  onOpenGuestbookModal: () => void;
  onOpenBio: (target: BioTarget) => void;
}

export const GuestbookActivityView: React.FC<GuestbookActivityViewProps> = ({
  db,
  currentUser,
  onOpenGuestbookModal,
  onOpenBio,
}) => {
  const [tab, setTab] = useState<'guestbook' | 'activity'>('guestbook');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | ActivityCategory>('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);

  const filteredGuestbook = useMemo(() => {
    return db.guestbook.filter((g) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        g.namaPengunjung.toLowerCase().includes(q) ||
        g.kategori.toLowerCase().includes(q) ||
        (g.namaSiswaTerkait || '').toLowerCase().includes(q) ||
        g.pihakDitemui.toLowerCase().includes(q) ||
        g.uraianKepentingan.toLowerCase().includes(q)
      );
    });
  }, [db.guestbook, search]);

  const filteredActivity = useMemo(() => {
    return db.activityLogs.filter((a) => {
      if (catFilter !== 'ALL' && a.kategori !== catFilter) return false;
      if (classFilter !== 'ALL' && a.kelas !== classFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.actorName.toLowerCase().includes(q) ||
          (a.studentName || '').toLowerCase().includes(q) ||
          a.deskripsi.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.activityLogs, catFilter, classFilter, search]);

  const gbHeaders = [
    'Waktu',
    'Nama Pengunjung',
    'Kategori',
    'Siswa Terkait',
    'No WhatsApp',
    'Pihak Ditemui',
    'Kepentingan',
    'Metode',
  ];
  const gbRows = filteredGuestbook.map((g) => [
    new Date(g.timestamp).toLocaleString('id-ID'),
    g.namaPengunjung,
    g.kategori,
    g.namaSiswaTerkait || '-',
    g.noWhatsapp,
    g.pihakDitemui,
    g.uraianKepentingan,
    g.metodeCheckIn,
  ]);

  const actHeaders = ['Waktu', 'Pelaku', 'Kategori', 'Siswa/Kelas', 'Aktivitas'];
  const actRows = filteredActivity.map((a) => [
    new Date(a.timestamp).toLocaleString('id-ID'),
    a.actorName,
    a.kategori,
    a.studentName ? `${a.studentName} (${a.kelas || '-'})` : a.kelas || '-',
    a.deskripsi,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Buku Tamu Digital & Log Aktivitas Siswa
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Rekaman tamu layanan BK serta aktivitas konseling, absensi, dan bimbingan klasikal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('guestbook')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'guestbook'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Buku Tamu ({db.guestbook.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('activity')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'activity'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aktivitas Siswa ({db.activityLogs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenGuestbookModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Kunjungan / Scan QR
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, kepentingan, atau aktivitas..."
              className="w-64 rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs"
            />
          </div>
          {tab === 'activity' && (
            <>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as 'ALL' | ActivityCategory)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="Konseling">Konseling</option>
                <option value="Kehadiran">Kehadiran</option>
                <option value="Bimbingan Klasikal">Bimbingan Klasikal</option>
                <option value="Layanan BK">Layanan BK</option>
                <option value="Jurnal Guru BK">Jurnal Guru BK</option>
                <option value="Buku Tamu">Buku Tamu</option>
                <option value="Sistem">Sistem</option>
              </select>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              >
                <option value="ALL">Semua Kelas</option>
                {schoolClasses.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              tab === 'guestbook'
                ? exportRowsToCsv('buku-tamu-sapa-bk', gbHeaders, gbRows)
                : exportRowsToCsv('aktivitas-siswa-sapa-bk', actHeaders, actRows)
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportSectionsToExcel(
                tab === 'guestbook' ? 'buku-tamu-sapa-bk' : 'aktivitas-siswa-sapa-bk',
                [
                  {
                    title: tab === 'guestbook' ? 'Buku Tamu Digital' : 'Aktivitas Siswa',
                    headers: tab === 'guestbook' ? gbHeaders : actHeaders,
                    rows: tab === 'guestbook' ? gbRows : actRows,
                  },
                ]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> XLS
          </button>
          <button
            type="button"
            onClick={() =>
              void exportSectionsToPdf(
                tab === 'guestbook' ? 'buku-tamu-sapa-bk' : 'aktivitas-siswa-sapa-bk',
                tab === 'guestbook'
                  ? 'Laporan Buku Tamu Digital'
                  : 'Log Aktivitas Layanan Siswa',
                `Dicetak pada ${new Date().toLocaleDateString('id-ID')}`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [
                  {
                    title: tab === 'guestbook' ? 'Buku Tamu' : 'Log Aktivitas',
                    headers: tab === 'guestbook' ? gbHeaders : actHeaders,
                    rows: tab === 'guestbook' ? gbRows : actRows,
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
                tab === 'guestbook' ? 'buku-tamu-sapa-bk' : 'aktivitas-siswa-sapa-bk',
                tab === 'guestbook'
                  ? 'Laporan Buku Tamu Digital'
                  : 'Log Aktivitas Layanan Siswa',
                `Dicetak pada ${new Date().toLocaleDateString('id-ID')}`,
                applyActiveUserToSettings(db.settings, currentUser, db.counselors),
                [
                  {
                    title: tab === 'guestbook' ? 'Buku Tamu' : 'Log Aktivitas',
                    headers: tab === 'guestbook' ? gbHeaders : actHeaders,
                    rows: tab === 'guestbook' ? gbRows : actRows,
                  },
                ]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-blue-700" /> Word
          </button>
        </div>
      </div>

      {tab === 'guestbook' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Waktu Kunjungan</th>
                  <th className="px-4 py-3 font-semibold">Nama Pengunjung</th>
                  <th className="px-4 py-3 font-semibold">Kategori & Siswa Terkait</th>
                  <th className="px-4 py-3 font-semibold">WhatsApp</th>
                  <th className="px-4 py-3 font-semibold">Pihak Ditemui</th>
                  <th className="px-4 py-3 font-semibold">Kepentingan & Metode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGuestbook.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {new Date(g.timestamp).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {g.namaPengunjung}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-teal-800">{g.kategori}</div>
                      {g.namaSiswaTerkait && (
                        <div className="text-[11px] text-slate-500">
                          Siswa: {g.namaSiswaTerkait}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {g.noWhatsapp}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {g.pihakDitemui}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-700">{g.uraianKepentingan}</p>
                      <span className="text-[11px] text-slate-400">
                        {g.metodeCheckIn}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Waktu</th>
                  <th className="px-4 py-3 font-semibold">Kategori</th>
                  <th className="px-4 py-3 font-semibold">Pelaku / Siswa</th>
                  <th className="px-4 py-3 font-semibold">Uraian Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredActivity.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {new Date(a.timestamp).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 font-semibold text-teal-800">
                      {a.kategori}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{a.actorName}</div>
                      {a.studentId && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenBio({ kind: 'student', id: a.studentId! })
                          }
                          className="text-[11px] text-teal-700 hover:underline"
                        >
                          Biodata {a.studentName} ({a.kelas})
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{a.deskripsi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
