import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { getAnnouncementHistory, getAudienceCount, sendAnnouncement, type AnnouncementHistory, type Audience } from '../../api/notifications';
import shared from '../shared.module.css';
import styles from './AdminNotifications.module.css';

const labels: Record<Audience, string> = { all: 'Barcha mijoz va haydovchilar', sender: 'Mijozlar', driver: 'Haydovchilar', user: 'Bitta foydalanuvchi' };
const stamp = new Intl.DateTimeFormat('uz-UZ', { dateStyle: 'medium', timeStyle: 'short' });
const errorText = (err: unknown) => err instanceof ApiError ? err.message : 'Amal bajarilmadi. Qayta urinib ko‘ring.';

export function AdminNotifications() {
  const [params] = useSearchParams();
  const [audience, setAudience] = useState<Audience | ''>(params.get('user_id') ? 'user' : '');
  const [userId, setUserId] = useState(params.get('user_id') ?? '');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<{ audience: Audience; id?: number; text: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [history, setHistory] = useState<AnnouncementHistory[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [more, setMore] = useState(false);
  const requestKey = useRef<string | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async (before?: number) => {
    try {
      const rows = await getAnnouncementHistory(before);
      setHistory((old) => before ? [...old, ...rows.filter((row) => !old.some((i) => i.id === row.id))] :
        [...rows, ...old.filter((row) => row.id < (rows.at(-1)?.id ?? 0))]);
      setHistoryError('');
      if (before || rows.length < 30) setMore(rows.length === 30);
      else setMore((prev) => prev || rows.length === 30);
    } catch (err) { setHistoryError(errorText(err)); }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 15_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const validId = /^[1-9]\d{0,15}$/.test(userId) && Number.isSafeInteger(Number(userId)) && Number(userId) <= 2**52-1;

  function resetPreview() { setPreview(null); requestKey.current = null; setSuccess(''); setError(''); }
  async function check() {
    if (!audience || !text.trim() || (audience === 'user' && !validId) || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(''); setSuccess('');
    try {
      const id = audience === 'user' ? Number(userId) : undefined;
      const result = await getAudienceCount(audience, id);
      if (!result.count) { setError('Tanlangan guruhda faol foydalanuvchi topilmadi.'); return; }
      setPreview({ audience, id, text: text.trim(), count: result.count });
      requestKey.current ??= crypto.randomUUID();
    } catch (err) { setError(errorText(err)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function confirm() {
    if (!preview || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try {
      requestKey.current ??= crypto.randomUUID();
      const response = await sendAnnouncement({ request_key: requestKey.current, audience: preview.audience, target_user_id: preview.id, text: preview.text });
      setSuccess(`${response.recipients} ta Mini App bildirishnomasi yaratildi. Telegram yuborilishi navbatga qo‘yildi.`);
      requestKey.current = null; setPreview(null); setText('');
      await refresh();
    } catch (err) { setError(errorText(err)); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return (
    <div className={shared.page}>
      <div className={shared.pageHead}><div><h1 className={shared.pageTitle}>Bildirishnomalar</h1><p className={shared.pageSub}>Bir marta yozing — Telegram bot va Mini Appga bir xil matn yuboriladi.</p></div></div>
      <section className={styles.panel}>
        <h2>Yangi xabar</h2>
        <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void check(); }}>
          <label>Qabul qiluvchilar<select className={styles.input} value={audience} required disabled={busy} onChange={(event) => {setAudience(event.target.value as Audience | ''); resetPreview();}}>
            <option value="">Guruhni tanlang</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {audience === 'user' && <label>Foydalanuvchi ID<input className={styles.input} value={userId} onChange={(event) => {setUserId(event.target.value); resetPreview();}} inputMode="numeric" placeholder="Foydalanuvchilar ro‘yxatidagi ID" required disabled={busy} /></label>}
          <label>Xabar matni<textarea className={styles.input} value={text} onChange={(event) => {setText(event.target.value); resetPreview();}} rows={5} maxLength={4096} required disabled={busy} placeholder="Bildirishnoma matnini yozing…" /></label>
          <div className={styles.formFoot}><small>{text.length} / 4096</small><button type="submit" className={shared.primaryBtn} disabled={busy || !audience || !text.trim() || (audience === 'user' && !validId)}>Qabul qiluvchilarni tekshirish</button></div>
        </form>
        {preview && <div className={styles.confirm}><strong>{preview.count} ta foydalanuvchi · {labels[preview.audience]}{preview.id ? ` #${preview.id}` : ''}</strong><p>{preview.text}</p><div className={styles.controls}><button type="button" className={shared.ghostBtn} disabled={busy} onClick={() => setPreview(null)}>Bekor qilish</button><button type="button" className={shared.primaryBtn} disabled={busy} onClick={() => void confirm()}>{busy ? 'Yuborilmoqda…' : 'Bot va Mini Appga yuborish'}</button></div></div>}
        {error && <p className={shared.errorBanner} role="alert">{error}</p>}
        {success && <p className={styles.success} role="status">{success}</p>}
      </section>
      <section className={styles.panel}><div className={styles.historyHead}><h2>Yuborish tarixi</h2><button className={shared.ghostBtn} onClick={() => void refresh()}>Yangilash</button></div>
        {historyError && <p role="alert" className={shared.errorBanner}>{historyError}</p>}
        {!history.length && !historyError && <p className={styles.muted}>Hozircha xabarlar yo‘q.</p>}
        {history.map((item) => <article key={item.id} className={styles.historyItem}>
          <div className={styles.historyHead}><strong>{labels[item.audience]}{item.target_user_id ? ` #${item.target_user_id}` : ''}</strong><small>{stamp.format(new Date(item.created_at))}</small></div>
          <p className={styles.historyText}>{item.text}</p>
          <div className={styles.statuses}><span>Mini App: <b>{item.total}</b></span><span>O‘qilgan: <b>{item.read}</b></span><span>Telegram: <b>{item.sent}</b> yuborildi</span><span>{item.queued + item.sending} navbatda</span><span>{item.failed} xato</span><span>{item.unknown} tasdiqlanmadi</span></div>
        </article>)}
        {more && <button className={shared.ghostBtn} onClick={() => void refresh(history.at(-1)?.id)}>Oldingi yuborishlar</button>}
      </section>
    </div>
  );
}
