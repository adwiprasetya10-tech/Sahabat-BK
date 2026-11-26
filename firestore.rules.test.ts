/**
 * Reference test payloads verifying Sapa BK Dirty Dozen security invariants.
 * Evaluated against firestore.rules schema constraints.
 */
export const DIRTY_DOZEN_PAYLOADS = [
  { name: 'Shadow field on student', collection: 'students', payload: { id: 'stu-x', nis: '1', nisn: '2', nama: 'A', kelas: 'X-1', noAbsen: 1, jenisKelamin: 'L', status: 'Aktif', isSekretaris: false, isAdmin: true } },
  { name: 'Shadow field on user', collection: 'users', payload: { id: 'usr-x', username: 'a', password: 'b', name: 'A', role: 'siswa', email: 'a@b.c', nipOrNis: '1', status: 'Aktif', privilege: 'root' } },
  { name: 'Invalid role enum', collection: 'users', payload: { id: 'usr-x', username: 'a', password: 'b', name: 'A', role: 'superadmin', email: 'a@b.c', nipOrNis: '1', status: 'Aktif' } },
  { name: 'Oversized doc ID', collection: 'bk_services', docId: 'a'.repeat(200), payload: {} },
  { name: 'Oversized topik string', collection: 'bk_services', payload: { topik: 'x'.repeat(500) } },
  { name: 'Invalid attendance code', collection: 'attendance', payload: { status: 'X' } },
  { name: 'Invalid bidangLayanan', collection: 'bk_services', payload: { bidangLayanan: 'Ekonomi' } },
  { name: 'Type poisoning on noAbsen', collection: 'students', payload: { noAbsen: 'one' } },
  { name: 'Wrong type on targetClasses', collection: 'guidance_sessions', payload: { targetClasses: 'X-1' } },
  { name: 'Invalid guestbook category', collection: 'guestbook', payload: { kategori: 'Vendor' } },
  { name: 'Missing required keys on chat', collection: 'chats', payload: { id: 'thread-bad' } },
  { name: 'Unlisted collection write', collection: 'admin_secrets', payload: { token: '123' } },
];
