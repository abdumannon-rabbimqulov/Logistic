import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import styles from './AdminSettings.module.css';
import shared from '../shared.module.css';

type Target = {
  id: number;
  name: string;
  chat_id: string;
  text: string;
  times: string[];
  next_at: string | null;
  state: keyof typeof deliveryLabels | null;
  detail: string | null;
};

const deliveryLabels = {
  queued: 'Navbatda',
  sending: 'Yuborilmoqda',
  sent: 'Yuborildi',
  failed: 'Xato',
  unknown: 'Yuborilgani tasdiqlanmadi',
};

const path = '/system/settings/telegram';
const timezone = new Intl.DateTimeFormat('uz-UZ', {
  timeZone: 'Asia/Tashkent',
  dateStyle: 'short',
  timeStyle: 'short',
});

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : 'Amal bajarilmadi';
}

function TargetForm({ target, refresh }: { target?: Target; refresh: () => Promise<void> }) {
  const [name, setName] = useState(target?.name ?? '');
  const [chatId, setChatId] = useState(target?.chat_id ?? '');
  const [message, setMessage] = useState(target?.text ?? '');
  const [times, setTimes] = useState(target?.times.join(', ') ?? '');
  const [enabled, setEnabled] = useState(Boolean(target?.next_at));
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sendKey = useRef<string | null>(null);

  const dirty = Boolean(target && (
    name !== target.name || chatId !== target.chat_id || message !== target.text ||
    times !== target.times.join(', ') || enabled !== Boolean(target.next_at)
  ));

  async function save() {
    setBusy(true);
    setError('');
    setSaved(false);
    const slots = times.split(',').map((item) => item.trim()).filter(Boolean);
    const body = { name, chat_id: chatId, text: message, times: slots, enabled };
    try {
      if (target) await api.patch(`${path}/${target.id}`, body);
      else await api.post(path, body);
      await refresh();
      if (target) {
        setName(name.trim());
        setMessage(message.trim());
        setTimes([...new Set(slots)].sort().join(', '));
      } else {
        setName('');
        setChatId('');
        setMessage('');
        setTimes('');
        setEnabled(false);
      }
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!target || busy || dirty) return;
    if (!window.confirm(`${target.name} (${target.chat_id})\n\n${target.text}\n\nXabarni yuborasizmi?`)) return;
    setBusy(true);
    setError('');
    try {
      sendKey.current ??= crypto.randomUUID();
      await api.post(`${path}/${target.id}/send`, { request_key: sendKey.current });
      sendKey.current = null;
      await refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`${styles.card} ${styles.telegramCard}`} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h3 className={styles.cardTitle}>{target?.name ?? 'Yangi Telegram manzili'}</h3>
      {error && <div className={shared.errorBanner} role="alert">{error}</div>}
      <label className={styles.field}>Manzil nomi
        <input className={styles.input} value={name} maxLength={100} required onChange={(event) => setName(event.target.value)} />
      </label>
      <label className={styles.field}>Telegram Chat ID
        <input className={styles.input} value={chatId} pattern="-[1-9][0-9]{0,17}" placeholder="-1001234567890" required onChange={(event) => setChatId(event.target.value)} />
      </label>
      <label className={styles.field}>Xabar matni
        <textarea className={`${styles.input} ${styles.messageInput}`} value={message} rows={4} maxLength={4096} required onChange={(event) => setMessage(event.target.value)} />
      </label>
      <label className={styles.field}>Kunlik vaqtlar (Toshkent vaqti)
        <input className={styles.input} value={times} placeholder="09:00, 18:00" required={enabled} onChange={(event) => setTimes(event.target.value)} />
      </label>
      <label><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Kunlik jadval faol</label>
      <div className={styles.formRow}>
        <button type="submit" className={shared.primaryBtn} disabled={busy || Boolean(target && !dirty)}>Saqlash</button>
        {target && <button type="button" className={shared.primaryBtn} disabled={busy || dirty} onClick={() => void send()}>Hozir yuborish</button>}
      </div>
      {saved && !dirty && <p role="status">Saqlandi</p>}
      {target?.next_at && <p>Keyingi yuborish {timezone.format(new Date(target.next_at))}</p>}
      {target?.state && <p role="status">{deliveryLabels[target.state]}{target.detail && ` · ${target.detail}`}</p>}
    </form>
  );
}

export function TelegramSettings() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      setTargets(await api.get<Target[]>(path));
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return (
    <section aria-label="Telegram xabarlari">
      <h2>Telegram xabarlari</h2>
      <p>Botni guruhga qo‘shing yoki kanalga xabar joylash huquqini bering.</p>
      {error && <div className={shared.errorBanner} role="alert">{error}</div>}
      {targets.map((target) => <TargetForm key={target.id} target={target} refresh={refresh} />)}
      <TargetForm refresh={refresh} />
    </section>
  );
}
