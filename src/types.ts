export type UserRole = 'admin' | 'guru_bk' | 'sekretaris' | 'siswa' | 'guest';

export type AccountStatus = 'Aktif' | 'Nonaktif';

export interface UserAccount {
  id: string;
  username: string; // NIP, NIS, email, or admin username
  password: string; // Password or NISN for students
  name: string;
  role: Exclude<UserRole, 'guest'>;
  email: string;
  nipOrNis: string;
  status: AccountStatus;
  linkedId?: string; // Student ID or Counselor ID
  kelas?: string; // For siswa / sekretaris
  assignedClasses?: string[]; // For guru_bk
}

export interface StudentPerwalianData {
  // A. Data Identitas & Kontak Siswa
  namaPanggilan?: string;
  nik?: string;
  agama?: string;
  mediaSosial?: string;
  // B. Data Alamat, Domisili & Geografis (Koordinat)
  rtRw?: string;
  kelurahan?: string;
  kecamatan?: string;
  kabupatenKota?: string;
  kodePos?: string;
  alamatDomisili?: string;
  statusTempatTinggal?: string;
  koordinatLat?: string;
  koordinatLng?: string;
  googleMapsUrl?: string;
  jarakTempuhKm?: string;
  waktuTempuhMenit?: string;
  modaTransportasi?: string;
  // C. Data Orang Tua / Wali & Kontak Darurat
  namaAyah?: string;
  statusAyah?: string;
  noHpAyah?: string;
  pendidikanAyah?: string;
  pekerjaanAyah?: string;
  penghasilanAyah?: string;
  namaIbu?: string;
  statusIbu?: string;
  noHpIbu?: string;
  pendidikanIbu?: string;
  pekerjaanIbu?: string;
  penghasilanIbu?: string;
  namaWali?: string;
  hubunganWali?: string;
  noHpWali?: string;
  alamatWali?: string;
  namaKontakDarurat?: string;
  noHpKontakDarurat?: string;
  // D. Data Sosial-Ekonomi & Bantuan Pendidikan
  anakKe?: string;
  jumlahSaudara?: string;
  kepemilikanRumah?: string;
  penerimaBantuan?: string;
  jenisBantuan?: string;
  nomorKartuBantuan?: string;
  kendalaEkonomi?: string;
  // E. Data Kesehatan Fisik & Psikologis
  golonganDarah?: string;
  tinggiBadanCm?: string;
  beratBadanKg?: string;
  riwayatPenyakit?: string;
  riwayatAlergi?: string;
  alatBantuKhusus?: string;
  kondisiPsikologis?: string;
  kerentananSosial?: string;
  // F. Data Akademik, Minat & Kebiasaan
  asalSekolah?: string;
  mapelDisukai?: string;
  mapelSulit?: string;
  gayaBelajar?: string;
  hobiBakat?: string;
  prestasi?: string;
  ekstrakurikuler?: string;
  citaCitaRencana?: string;
  aktivitasLuarSekolah?: string;
  aksesGawaiInternet?: string;
}

export interface Student {
  id: string;
  nis: string;
  nisn: string;
  nama: string;
  kelas: string;
  noAbsen: number;
  tempat: string;
  tanggalLahir: string; // YYYY-MM-DD
  email: string;
  foto: string;
  alamat: string;
  noHp: string;
  jenisKelamin: 'L' | 'P';
  status: 'Aktif' | 'Nonaktif' | 'Pindah' | 'Lulus';
  waliKelas: string;
  guruBk: string;
  isSekretaris: boolean;
  perwalian?: StudentPerwalianData;
}

export interface Counselor {
  id: string;
  nip: string;
  nama: string;
  email: string;
  noHp: string;
  jabatan: string;
  pendidikan: string;
  foto: string;
  ttdUrl?: string;
  kelasAmpuan: string[];
  status: AccountStatus;
}

export type CounselingCategory =
  | 'Konseling Pribadi'
  | 'Layanan Belajar'
  | 'Bimbingan Karir';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderRole: UserRole;
  senderName: string;
  text: string;
  timestamp: string; // ISO
}

export interface ChatThread {
  id: string;
  studentId: string;
  studentName: string;
  studentClass: string;
  counselorId: string;
  counselorName: string;
  category: CounselingCategory;
  status: 'Aktif' | 'Selesai';
  updatedAt: string;
  unreadByStudent: number;
  unreadByCounselor: number;
  messages: ChatMessage[];
}

export type AttendanceCode = 'H' | 'S' | 'I' | 'A' | 'D';

export interface AttendanceRecord {
  id: string; // `${date}__${studentId}`
  date: string; // YYYY-MM-DD
  kelas: string;
  studentId: string;
  status: AttendanceCode;
  keterangan: string;
  updatedBy: string;
  updatedAt: string;
}

export type GuidanceType =
  | 'Bimbingan Klasikal'
  | 'Panggilan Siswa'
  | 'Konseling Kelompok';

export type ServiceScopeMode = 'menyeluruh' | 'individu';

export interface GuidanceSession {
  id: string;
  tanggal: string; // YYYY-MM-DD
  waktu: string; // e.g. "08:00 - 09:00"
  jenis: GuidanceType;
  topik: string;
  deskripsi: string;
  lokasi: string;
  counselorId: string;
  counselorName: string;
  targetClasses: string[];
  targetStudentIds: string[];
  status: 'Terjadwal' | 'Berlangsung' | 'Selesai';
  scopeMode?: ServiceScopeMode;
}

export type GuestCategory =
  | 'Wali Murid'
  | 'Alumni'
  | 'Tamu Dinas/Instansi'
  | 'Umum';

export interface GuestbookEntry {
  id: string;
  timestamp: string; // ISO
  namaPengunjung: string;
  kategori: GuestCategory;
  namaSiswaTerkait?: string;
  noWhatsapp: string;
  pihakDitemui: string;
  uraianKepentingan: string;
  metodeCheckIn: 'Formulir Web' | 'QR Check-In';
}

export type ActivityCategory =
  | 'Konseling'
  | 'Kehadiran'
  | 'Bimbingan Klasikal'
  | 'Layanan BK'
  | 'Jurnal Guru BK'
  | 'Buku Tamu'
  | 'Sistem';

export type BkServiceType =
  | 'Layanan Orientasi'
  | 'Layanan Informasi'
  | 'Layanan Penempatan & Penyaluran'
  | 'Layanan Penguasaan Konten'
  | 'Konseling Individual'
  | 'Bimbingan Kelompok'
  | 'Konseling Kelompok'
  | 'Layanan Konsultasi'
  | 'Layanan Mediasi'
  | 'Layanan Advokasi'
  | 'Kunjungan Rumah (Home Visit)'
  | 'Alih Tangan Kasus';

export type BkServiceField = 'Pribadi' | 'Sosial' | 'Belajar' | 'Karir';

export type BkServiceStatus = 'Diajukan' | 'Terjadwal' | 'Berlangsung' | 'Selesai';

export interface BkServiceRecord {
  id: string;
  tanggal: string; // YYYY-MM-DD
  jenisLayanan: BkServiceType;
  bidangLayanan: BkServiceField;
  topik: string;
  counselorId: string;
  counselorName: string;
  studentIds: string[];
  studentNames: string[];
  kelasList: string[];
  uraianPermasalahan: string;
  tindakanHasil: string;
  tindakLanjut: string;
  lokasi: string;
  status: BkServiceStatus;
  submittedByRole?: UserRole;
  scopeMode?: ServiceScopeMode;
}

export interface BkJournalAttendanceItem {
  studentId: string;
  nis: string;
  studentName: string;
  status: AttendanceCode;
  keterangan: string;
}

export interface BkJournalSummary {
  H: number;
  S: number;
  I: number;
  A: number;
  D: number;
  total: number;
}

export interface BkJournalEntry {
  id: string;
  tanggal: string; // YYYY-MM-DD
  jamKe: string; // e.g. "1 - 2"
  kelas: string;
  mapel: string; // default "BK"
  materiPokok: string;
  kegiatanKelas: string;
  counselorId: string;
  counselorName: string;
  attendanceEntries: BkJournalAttendanceItem[];
  summary: BkJournalSummary;
  createdBy: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  studentId?: string;
  studentName?: string;
  kelas?: string;
  kategori: ActivityCategory;
  deskripsi: string;
}

export type ParagraphAlign = 'left' | 'center' | 'right' | 'justify';

export interface SignatureLine {
  id: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  spaceAfterPx: number;
}

export interface SignatureBlockConfig {
  xPct: number;
  yPct: number;
  widthPct: number;
  align: ParagraphAlign;
  lineHeight: number;
  lines: SignatureLine[];
}

export interface SignatureOverlayAsset {
  imageUrl: string;
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
  rotation: number;
}

export interface SignatureLayoutConfig {
  areaHeightPx: number;
  leftBlock: SignatureBlockConfig;
  rightBlock: SignatureBlockConfig;
  stamp: SignatureOverlayAsset;
  leftSignImg: SignatureOverlayAsset;
  rightSignImg: SignatureOverlayAsset;
}

export interface KopSuratLine {
  text: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
}

export type PrintOrientation = 'portrait' | 'landscape';

export type PrintPaperSize = 'A4' | 'F4' | 'Letter' | 'Legal' | 'A5' | 'B5';

export interface PrintVisibilityOptions {
  showKopSurat: boolean;
  showLeftBlock: boolean;
  showRightBlock: boolean;
  showSignatureImages: boolean;
  showStamp: boolean;
}

export type ReportDateMode = 'auto' | 'manual';

export interface PrintReportDefaults {
  scope?: 'CLASS' | 'INDIVIDUAL';
  classFilter?: string;
  reportType?:
    | 'ALL'
    | 'BK_SERVICES'
    | 'JOURNAL'
    | 'COUNSELING'
    | 'ATTENDANCE'
    | 'GUESTBOOK'
    | 'GUIDANCE';
  bidangFilter?: 'ALL' | BkServiceField;
  jenisFilter?: 'ALL' | BkServiceType;
  signerMode?: string;
  includeNarrative?: boolean;
  includeAttendanceChart?: boolean;
  aiStyle?: 'formal' | 'ringkas' | 'evaluatif';
}

export interface AppSettings {
  appName: string;
  appSubtitle: string;
  appLogoUrl: string;
  kopLogoLeft: string;
  kopLogoRight: string;
  kopLines: KopSuratLine[]; // Strictly 6 lines
  signCity: string;
  signDate: string;
  reportDateMode?: ReportDateMode;
  signLeftTitle: string;
  signLeftName: string;
  signLeftNip: string;
  signRightTitle: string;
  signRightName: string;
  signRightNip: string;
  printOrientation?: PrintOrientation;
  printPaperSize?: PrintPaperSize;
  printVisibility?: PrintVisibilityOptions;
  printReportDefaults?: PrintReportDefaults;
  signatureLayout?: SignatureLayoutConfig;
  classes?: string[];
  schoolLat?: string;
  schoolLng?: string;
}

export type CloudProvider = 'local' | 'supabase' | 'firebase';

export interface CloudConfig {
  provider: CloudProvider;
  supabaseUrl: string;
  supabaseAnonKey: string;
  firebaseConfigJson: string;
}

export interface SapaBkDatabase {
  users: UserAccount[];
  students: Student[];
  counselors: Counselor[];
  chats: ChatThread[];
  attendance: AttendanceRecord[];
  guidanceSessions: GuidanceSession[];
  bkServices: BkServiceRecord[];
  bkJournals: BkJournalEntry[];
  guestbook: GuestbookEntry[];
  activityLogs: ActivityLog[];
  settings: AppSettings;
  lastUpdatedAt: string;
}

export type BioTarget =
  | { kind: 'student'; id: string }
  | { kind: 'counselor'; id: string };
