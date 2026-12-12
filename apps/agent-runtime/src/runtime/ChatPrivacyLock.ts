import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type ChatLockStatus = { configured: boolean; unlocked: boolean; protectedIds: string[]; revision: number };
type LockRecord = { version: 1; salt: string; verifier: string; protectedIds: string[] };
const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const derive = (password: string, salt: Buffer) => scryptSync(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
export class ChatLockError extends Error {
  constructor(message: string, public readonly status: number = 400) { super(message); }
}
/** Application privacy boundary, not encryption of runtime/SQLite files. A grant is process-memory only. */
export class ChatPrivacyLock {
  private record: LockRecord | null = null;
  private unlocked = false;
  private revision = 0;
  private failures = 0;
  private retryAt = 0;
  constructor(private readonly file: string, private readonly now = Date.now) {
    try {
      const r = JSON.parse(readFileSync(file, 'utf8')) as LockRecord;
      if (r.version !== 1 || !/^[a-f0-9]{64}$/.test(r.salt) || !/^[a-f0-9]{64}$/.test(r.verifier) || !Array.isArray(r.protectedIds) || !r.protectedIds.every(validId)) throw new Error('Invalid chat lock registry');
      this.record = r;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  status(): ChatLockStatus { return { configured: !!this.record, unlocked: this.unlocked, protectedIds: [...(this.record?.protectedIds ?? [])], revision: this.revision }; }
  allows(id: string) { return this.unlocked || !this.record?.protectedIds.includes(id); }
  relock() { if (this.unlocked) { this.unlocked = false; this.revision++; } return this.status(); }
  unlock(password: unknown) {
    if (!this.record) throw new ChatLockError('Set a password by protecting a chat first.');
    if (this.now() < this.retryAt) throw new ChatLockError('Too many attempts. Try again in 30 seconds.', 429);
    if (typeof password !== 'string' || password.length > 256 || !password.length) throw new ChatLockError('Password required.');
    const expected = Buffer.from(this.record.verifier, 'hex');
    const actual = derive(password, Buffer.from(this.record.salt, 'hex'));
    if (!timingSafeEqual(actual, expected)) {
      if (++this.failures >= 5) { this.retryAt = this.now() + 30_000; this.failures = 0; }
      throw new ChatLockError('Incorrect password.', 403);
    }
    this.failures = 0; this.retryAt = 0; this.unlocked = true; this.revision++;
    return this.status();
  }
  protect(id: unknown, password?: unknown) {
    if (!validId(id)) throw new ChatLockError('Invalid chat ID.');
    let next: LockRecord;
    if (!this.record) {
      if (typeof password !== 'string' || password.length < 1 || password.length > 256) throw new ChatLockError('Choose a password of 1 to 256 characters.');
      const salt = randomBytes(32);
      next = { version: 1, salt: salt.toString('hex'), verifier: derive(password, salt).toString('hex'), protectedIds: [id] };
    } else {
      if (!this.unlocked) throw new ChatLockError('Unlock protected chats first.', 423);
      next = { ...this.record, protectedIds: [...new Set([...this.record.protectedIds, id])] };
    }
    this.save(next); this.unlocked = true; return this.status();
  }
  remove(id: unknown) {
    if (!validId(id)) throw new ChatLockError('Invalid chat ID.');
    if (!this.record || !this.unlocked) throw new ChatLockError('Unlock protected chats first.', 423);
    this.save({ ...this.record, protectedIds: this.record.protectedIds.filter(value => value !== id) });
    return this.status();
  }
  private save(next: LockRecord) {
    mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = this.file + '.' + randomBytes(8).toString('hex') + '.tmp';
    try { writeFileSync(tmp, JSON.stringify(next), { flag: 'wx', mode: 0o600 }); renameSync(tmp, this.file); }
    finally { try { unlinkSync(tmp); } catch { /* rename completed */ } }
    this.record = next; this.revision++;
  }
}
