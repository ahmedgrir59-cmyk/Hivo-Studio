import { useCallback, useEffect, useRef, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { StudioDialog } from './StudioDialog';
import { useLocale } from './locale';

export type LockStatus = { configured: boolean; unlocked: boolean; protectedIds: string[]; revision: number };
export type LockAction = 'unlock' | 'protect' | 'remove' | 'relock';
const URL = import.meta.env?.VITE_AGENT_RUNTIME_URL ?? 'http://127.0.0.1:4317';
const CACHE = 'hivo.chatProtectedIds.v1'; // metadata only; never a password or grant
function cached(): LockStatus {
  try { const ids = JSON.parse(localStorage.getItem(CACHE) ?? '[]'); return { configured: Array.isArray(ids) && ids.length > 0, unlocked: false, protectedIds: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [], revision: -1 }; }
  catch { return { configured: false, unlocked: false, protectedIds: [], revision: -1 }; }
}
async function request(action?: LockAction, id?: string, password?: string): Promise<LockStatus> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(`${URL}/chat-lock/${action ? 'action' : 'status'}`, {
      signal: controller.signal, cache: 'no-store', ...(action ? { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({ action, id, password }) } : {})
    });
    const body = await response.json();
    if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Chat protection is unavailable.');
    if (typeof body.configured !== 'boolean' || typeof body.unlocked !== 'boolean' || !Array.isArray(body.protectedIds) || !body.protectedIds.every((id: unknown) => typeof id === 'string')) throw new Error('Invalid chat protection response.');
    return body;
  } finally { window.clearTimeout(timer); }
}
export function useChatPrivacy() {
  const [status, setStatus] = useState<LockStatus>(cached);
  const [online, setOnline] = useState(false);
  const current = useRef(status);
  const serial = useRef(0);
  const actionBusy = useRef(false);
  const accept = useCallback((next: LockStatus) => {
    const prior = current.current;
    const idsChanged = prior.protectedIds.join('|') !== next.protectedIds.join('|');
    current.current = next;
    if (idsChanged || prior.configured !== next.configured || prior.unlocked !== next.unlocked || prior.revision !== next.revision) setStatus(next);
    setOnline(true);
    if (idsChanged) try { localStorage.setItem(CACHE, JSON.stringify(next.protectedIds)); } catch { /* no grant persisted */ }
  }, []);
  const refresh = useCallback(async () => {
    if (actionBusy.current) return current.current;
    const seq = ++serial.current;
    try { const next = await request(); if (seq === serial.current) accept(next); return seq === serial.current ? next : current.current; }
    catch { if (seq === serial.current) { if (current.current.unlocked) { const next = { ...current.current, unlocked: false }; current.current = next; setStatus(next); } setOnline(false); } return current.current; }
  }, [accept]);
  const act = useCallback(async (action: LockAction, id?: string, password?: string) => {
    if (actionBusy.current) throw new Error('Another chat protection request is in progress.');
    actionBusy.current = true; ++serial.current;
    try { const next = await request(action, id, password); accept(next); return next; }
    finally { actionBusy.current = false; }
  }, [accept]);
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const tick = async () => { await refresh(); if (alive) timer = window.setTimeout(tick, 1500); };
    const wake = () => { if (document.visibilityState === 'visible') void refresh(); };
    void tick(); window.addEventListener('focus', wake); document.addEventListener('visibilitychange', wake);
    return () => { alive = false; clearTimeout(timer); ++serial.current; window.removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake); };
  }, [refresh]);
  return { status, current, online, refresh, act };
}
export function ChatPasswordDialog({ setup, onSubmit, onClose }: { setup: boolean; onSubmit: (password: string) => Promise<void>; onClose: () => void }) {
  const {t} = useLocale();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <StudioDialog title={t(setup ? 'Set chat password' : 'Unlock protected chats')} onClose={() => { if (!busy) onClose(); }}>
    <form className="studio-rename-form" onSubmit={async event => {
      event.preventDefault(); if (busy) return;
      if (setup && password !== confirm) { setError(t('Passwords do not match.')); return; }
      setBusy(true); setError('');
      try { await onSubmit(password); setPassword(''); setConfirm(''); }
      catch (e) { setError(e instanceof Error ? e.message : String(e)); setPassword(''); setConfirm(''); }
      finally { setBusy(false); }
    }}>
      <p className="studio-dialog-intro">{t(setup ? 'This password applies only to selected chats. It is not disk encryption.' : 'Enter the password once for this Hivo session.')}</p>
      <label htmlFor="hivo-chat-password">{t('Password')}</label>
      <input id="hivo-chat-password" type="password" autoComplete={setup ? 'new-password' : 'current-password'} autoFocus required minLength={1} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} disabled={busy}/>
      {setup ? <><label htmlFor="hivo-chat-password-confirm">{t('Confirm password')}</label><input id="hivo-chat-password-confirm" type="password" autoComplete="new-password" required minLength={1} maxLength={256} value={confirm} onChange={e => setConfirm(e.target.value)} disabled={busy}/></> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="studio-rename-actions"><button type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button><button className="studio-dialog-primary" type="submit" disabled={busy}><LockKeyhole size={15}/>{t(setup ? 'Protect chat' : 'Unlock')}</button></div>
    </form>
  </StudioDialog>;
}
