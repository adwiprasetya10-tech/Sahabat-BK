import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eraser,
  MessageSquarePlus,
  Printer,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BioTarget,
  ChatThread,
  CounselingCategory,
  SapaBkDatabase,
  UserAccount,
} from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import { ResilientImage } from './ResilientImage';

interface CounselingChatViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  selectedThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (threadId: string, text: string) => void;
  onCreateOrOpenThread: (opts: {
    studentId: string;
    counselorId: string;
    category: CounselingCategory;
  }) => string;
  onBulkSendCounseling?: (opts: {
    studentIds: string[];
    counselorId: string;
    category: CounselingCategory;
    text: string;
  }) => void;
  onToggleThreadStatus: (threadId: string) => void;
  onDeleteThread?: (threadId: string) => void;
  onDeleteMessage?: (threadId: string, messageId: string) => void;
  onClearThreadMessages?: (threadId: string) => void;
  onPrintChatThread?: (thread: ChatThread) => void;
  onOpenBio: (target: BioTarget) => void;
}

const CATEGORIES: CounselingCategory[] = [
  'Konseling Pribadi',
  'Layanan Belajar',
  'Bimbingan Karir',
];

export const CounselingChatView: React.FC<CounselingChatViewProps> = ({
  db,
  currentUser,
  selectedThreadId,
  onSelectThread,
  onSendMessage,
  onCreateOrOpenThread,
  onBulkSendCounseling,
  onToggleThreadStatus,
  onDeleteThread,
  onDeleteMessage,
  onClearThreadMessages,
  onPrintChatThread,
  onOpenBio,
}) => {
  const [messageInput, setMessageInput] = useState('');
  const [searchThread, setSearchThread] = useState('');
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>(
    selectedThreadId ? 'chat' : 'list'
  );
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [confirmDeleteThreadId, setConfirmDeleteThreadId] = useState<string | null>(null);
  const [confirmClearThreadId, setConfirmClearThreadId] = useState<string | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);

  // New chat modal states (for Guru BK / Admin -> Hubungi Siswa, or Student -> Pilih Guru BK)
  const [staffModalMode, setStaffModalMode] = useState<'individu' | 'menyeluruh'>('individu');
  const [bulkClasses, setBulkClasses] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [newCategory, setNewCategory] = useState<CounselingCategory>('Konseling Pribadi');
  const [selectedCounselorId, setSelectedCounselorId] = useState<string>(
    db.counselors[0]?.id || ''
  );

  const isStudent =
    currentUser.role === 'siswa' || currentUser.role === 'sekretaris';
  const isAdmin = currentUser.role === 'admin';
  const isStaff = isAdmin || currentUser.role === 'guru_bk';
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);

  const visibleThreads = useMemo(() => {
    let list: ChatThread[] = db.chats;
    if (isStudent) {
      list = list.filter((t) => t.studentId === currentUser.linkedId);
    } else if (currentUser.role === 'guru_bk') {
      list = list.filter(
        (t) =>
          t.counselorId === currentUser.linkedId ||
          (currentUser.assignedClasses || []).includes(t.studentClass)
      );
    }
    if (searchThread.trim()) {
      const q = searchThread.toLowerCase();
      list = list.filter(
        (t) =>
          t.studentName.toLowerCase().includes(q) ||
          t.counselorName.toLowerCase().includes(q) ||
          t.studentClass.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.chats, currentUser, isStudent, searchThread]);

  const activeThread =
    visibleThreads.find((t) => t.id === selectedThreadId) ||
    visibleThreads[0] ||
    null;

  const filteredStudentsForNewChat = useMemo(() => {
    return db.students.filter((s) => {
      if (classFilter !== 'ALL' && s.kelas !== classFilter) return false;
      if (studentSearch.trim()) {
        const q = studentSearch.toLowerCase();
        return (
          s.nama.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.students, classFilter, studentSearch]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !messageInput.trim()) return;
    onSendMessage(activeThread.id, messageInput.trim());
    setMessageInput('');
  };

  const handlePickStudentForChat = (studentId: string) => {
    const counselorId =
      currentUser.role === 'guru_bk' && currentUser.linkedId
        ? currentUser.linkedId
        : selectedCounselorId || db.counselors[0]?.id;
    if (!counselorId) return;
    const id = onCreateOrOpenThread({
      studentId,
      counselorId,
      category: newCategory,
    });
    onSelectThread(id);
    setShowNewChatModal(false);
  };

  const handleStudentStartChat = (counselorId: string) => {
    if (!currentUser.linkedId) return;
    const id = onCreateOrOpenThread({
      studentId: currentUser.linkedId,
      counselorId,
      category: newCategory,
    });
    onSelectThread(id);
    setShowNewChatModal(false);
  };

  const handleBulkSubmit = () => {
    if (!onBulkSendCounseling || !bulkMessage.trim() || bulkClasses.length === 0) return;
    const counselorId =
      currentUser.role === 'guru_bk' && currentUser.linkedId
        ? currentUser.linkedId
        : selectedCounselorId || db.counselors[0]?.id;
    if (!counselorId) return;
    const studentIds = db.students
      .filter((s) => bulkClasses.includes(s.kelas) && s.status === 'Aktif')
      .map((s) => s.id);
    if (studentIds.length === 0) return;
    onBulkSendCounseling({
      studentIds,
      counselorId,
      category: newCategory,
      text: bulkMessage.trim(),
    });
    setBulkClasses([]);
    setBulkMessage('');
    setShowNewChatModal(false);
  };

  return (
    <div className="flex h-[calc(100dvh-13.5rem)] min-h-[460px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:h-[calc(100vh-11rem)] lg:min-h-[540px] lg:flex-row">
      {/* Left Thread List */}
      <div
        className={`w-full flex-1 flex-col border-b border-slate-200 lg:w-80 lg:flex-none lg:border-r lg:border-b-0 ${
          mobilePane === 'chat' && activeThread ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Konseling Privat
            </h2>
            <button
              type="button"
              onClick={() => setShowNewChatModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {isStudent ? 'Chat Baru' : 'Hubungi Siswa'}
            </button>
          </div>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchThread}
              onChange={(e) => setSearchThread(e.target.value)}
              placeholder="Cari nama, kelas, atau layanan..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {visibleThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada percakapan konseling. Klik{' '}
              <span className="font-semibold text-teal-700">
                {isStudent ? 'Chat Baru' : 'Hubungi Siswa'}
              </span>{' '}
              untuk memulai sesi.
            </div>
          ) : (
            visibleThreads.map((t) => {
              const isSelected = activeThread?.id === t.id;
              const lastMsg = t.messages[t.messages.length - 1];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelectThread(t.id);
                    setMobilePane('chat');
                  }}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {isStudent ? t.counselorName : t.studentName}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                      {t.studentClass}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-teal-800">
                    {t.category} · {t.status}
                  </p>
                  {lastMsg && (
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {lastMsg.text}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Active Conversation */}
      <div
        className={`min-w-0 flex-1 flex-col bg-slate-50/40 ${
          mobilePane === 'list' && activeThread ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {!activeThread ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Pilih atau mulai percakapan konseling
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Siswa bebas memilih semua Guru BK untuk layanan Konseling Pribadi, Layanan Belajar, dan Bimbingan Karir. Guru BK dapat memilih siswa berdasarkan kelas melalui tombol Hubungi Siswa.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-3 sm:px-5 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 lg:hidden"
                  aria-label="Kembali ke daftar percakapan"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Daftar</span>
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold text-slate-900">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenBio({ kind: 'student', id: activeThread.studentId })
                      }
                      className="truncate hover:text-teal-700 hover:underline"
                    >
                      {activeThread.studentName}
                    </button>
                    <span className="text-slate-400">·</span>
                    <span className="text-xs font-medium text-slate-600">
                      {activeThread.studentClass}
                    </span>
                    <span className="text-slate-400">↔</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenBio({ kind: 'counselor', id: activeThread.counselorId })
                      }
                      className="truncate text-xs font-semibold text-teal-800 hover:underline"
                    >
                      {activeThread.counselorName}
                    </button>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">
                    Layanan: {activeThread.category} · Status: {activeThread.status}
                  </p>
                </div>
              </div>

              {isStaff && (
                <div className="flex flex-wrap items-center gap-2">
                  {onPrintChatThread && (
                    <button
                      type="button"
                      onClick={() => onPrintChatThread(activeThread)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Cetak Isi Chat
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleThreadStatus(activeThread.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                    {activeThread.status === 'Aktif'
                      ? 'Tandai Selesai'
                      : 'Aktifkan Kembali'}
                  </button>

                  {isAdmin && onClearThreadMessages && (
                    confirmClearThreadId === activeThread.id ? (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px]">
                        <span className="font-semibold text-amber-900">Kosongkan pesan?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onClearThreadMessages(activeThread.id);
                            setConfirmClearThreadId(null);
                          }}
                          className="rounded bg-amber-600 px-2 py-0.5 font-semibold text-white hover:bg-amber-700"
                        >
                          Ya
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearThreadId(null)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearThreadId(activeThread.id);
                          setConfirmDeleteThreadId(null);
                        }}
                        disabled={activeThread.messages.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-45"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        Kosongkan Isi
                      </button>
                    )
                  )}

                  {isAdmin && onDeleteThread && (
                    confirmDeleteThreadId === activeThread.id ? (
                      <div className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px]">
                        <span className="font-semibold text-rose-900">Hapus sesi ini?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteThread(activeThread.id);
                            setConfirmDeleteThreadId(null);
                          }}
                          className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-700"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteThreadId(null)}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteThreadId(activeThread.id);
                          setConfirmClearThreadId(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Sesi
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {activeThread.messages.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Sesi konseling privat telah dibuka. Kirim pesan pertama di bawah ini.
                </p>
              ) : (
                activeThread.messages.map((m) => {
                  const isMine =
                    (isStudent &&
                      (m.senderRole === 'siswa' || m.senderRole === 'sekretaris')) ||
                    (!isStudent &&
                      (m.senderRole === 'guru_bk' || m.senderRole === 'admin'));

                  return (
                    <div
                      key={m.id}
                      className={`group flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <span>
                          {m.senderName} ·{' '}
                          <span className="font-mono tabular-nums">
                            {new Date(m.timestamp).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </span>
                        {isAdmin && onDeleteMessage && (
                          confirmDeleteMsgId === m.id ? (
                            <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteMessage(activeThread.id, m.id);
                                  setConfirmDeleteMsgId(null);
                                }}
                                className="font-bold text-rose-700 hover:underline"
                              >
                                Hapus
                              </button>
                              <span className="text-slate-400">·</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMsgId(null)}
                                className="text-slate-600 hover:underline"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMsgId(m.id)}
                              title="Hapus pesan ini (Admin)"
                              className="rounded p-0.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )
                        )}
                      </div>
                      <div
                        className={`max-w-[88%] rounded-xl px-3.5 py-2 text-xs leading-relaxed sm:max-w-[78%] sm:px-4 sm:py-2.5 sm:text-sm ${
                          isMine
                            ? 'bg-teal-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 py-3"
            >
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Tulis pesan konseling privat..."
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!messageInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Kirim
              </button>
            </form>
          </>
        )}
      </div>

      {/* Modal: Hubungi Siswa (Guru BK/Admin) OR Pilih Guru BK (Siswa/Sekretaris) */}
      {showNewChatModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {isStudent
                    ? 'Mulai Konseling dengan Guru BK'
                    : 'Hubungi Siswa (Chat Konseling Baru)'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isStudent
                    ? 'Anda bebas memilih semua Guru BK serta menentukan jenis layanan.'
                    : 'Filter berdasarkan kelas dan cari nama/NIS untuk memulai sesi privat.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Kategori Layanan Konseling
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNewCategory(cat)}
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                        newCategory === cat
                          ? 'border-teal-700 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {isStudent ? (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {db.counselors.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ResilientImage
                          src={c.foto}
                          alt={c.nama}
                          fallbackName={c.nama}
                          className="h-9 w-9 rounded-full border border-slate-200 object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {c.nama}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {c.jabatan} ·{' '}
                            {c.kelasAmpuan.length > 0
                              ? `Ampuan ${c.kelasAmpuan.join(', ')}`
                              : 'Konselor Umum'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStudentStartChat(c.id)}
                        className="shrink-0 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        Mulai Chat
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  {currentUser.role === 'admin' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Atas Nama Guru BK
                      </label>
                      <select
                        value={selectedCounselorId}
                        onChange={(e) => setSelectedCounselorId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        {db.counselors.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {onBulkSendCounseling && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => setStaffModalMode('individu')}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          staffModalMode === 'individu'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Individu (Pilih 1 Siswa)
                      </button>
                      <button
                        type="button"
                        onClick={() => setStaffModalMode('menyeluruh')}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          staffModalMode === 'menyeluruh'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Menyeluruh (Banyak Kelas)
                      </button>
                    </div>
                  )}

                  {staffModalMode === 'menyeluruh' && onBulkSendCounseling ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          Pilih Sasaran Kelas ({bulkClasses.length} kelas terpilih)
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBulkClasses([...schoolClasses])}
                            className="rounded border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            Semua Kelas
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkClasses([])}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            Kosongkan
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {schoolClasses.map((k) => {
                          const active = bulkClasses.includes(k);
                          return (
                            <button
                              key={k}
                              type="button"
                              onClick={() =>
                                setBulkClasses((prev) =>
                                  prev.includes(k)
                                    ? prev.filter((x) => x !== k)
                                    : [...prev, k]
                                )
                              }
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

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Pesan Konseling Menyeluruh
                        </label>
                        <textarea
                          rows={3}
                          value={bulkMessage}
                          onChange={(e) => setBulkMessage(e.target.value)}
                          placeholder="Tulis pesan pembuka layanan atau pengingat konseling untuk seluruh siswa di kelas terpilih..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={handleBulkSubmit}
                        disabled={bulkClasses.length === 0 || !bulkMessage.trim()}
                        className="w-full rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        Kirim ke{' '}
                        {
                          db.students.filter(
                            (s) => bulkClasses.includes(s.kelas) && s.status === 'Aktif'
                          ).length
                        }{' '}
                        Siswa Terpilih
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <select
                          value={classFilter}
                          onChange={(e) => setClassFilter(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="ALL">Semua Kelas</option>
                          {schoolClasses.map((k) => (
                            <option key={k} value={k}>
                              Kelas {k}
                            </option>
                          ))}
                        </select>
                        <div className="relative sm:col-span-2">
                          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder="Cari nama atau NIS siswa..."
                            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-8 text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                        {filteredStudentsForNewChat.length === 0 ? (
                          <p className="p-6 text-center text-xs text-slate-500">
                            Tidak ada siswa yang sesuai pencarian.
                          </p>
                        ) : (
                          filteredStudentsForNewChat.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-900">
                                  {s.nama}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  NIS {s.nis} · {s.kelas} · Guru BK: {s.guruBk}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handlePickStudentForChat(s.id)}
                                className="shrink-0 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                              >
                                Pilih & Chat
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
