import { translate as t, useLocale } from "../i18n/language";
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import { formatPrice } from '../utils/format';
import styles from './DriverOrderExpenses.module.css';

const categories = {
  fuel: 'Yoqilg‘i',
  road: 'Yo‘l to‘lovi',
  parking: 'Parking',
  handling: 'Yuklash-tushirish',
  other: 'Boshqa',
};

interface ExpenseInput {
  category: keyof typeof categories;
  amount: string;
  incurred_on: string;
  note: string;
}

interface Expense extends ExpenseInput {
  id: string;
}

const pageSize = 30;

export function DriverOrderExpenses({ orderId, currency, onChange }: {
  orderId: number;
  currency: string;
  onChange?: () => void;
}) {
  useLocale();
  const path = `/drivers/me/orders/${orderId}/expenses`;
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Expense[]>([]);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const retry = useRef<{ body: string; id: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setReady(false);
    try {
      const rows = await api.get<Expense[]>(path, { limit: pageSize + 1, skip: page * pageSize }, false, signal);
      if (!signal?.aborted) {
        setItems(rows);
        setReady(true);
      }
    } catch {
      if (!signal?.aborted) setError(t("Xarajatlar yuklanmadi. Qayta urinib ko‘ring."));
    }
  }, [page, path]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, open]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input: ExpenseInput = {
      category: data.get('category') as ExpenseInput['category'],
      amount: String(data.get('amount')),
      incurred_on: String(data.get('incurred_on')),
      note: String(data.get('note')).trim(),
    };
    setBusy(true);
    setError('');
    try {
      if (editing) {
        await api.patch(`${path}/${editing.id}`, input);
      } else {
        const body = JSON.stringify(input);
        if (retry.current?.body !== body) retry.current = { body, id: crypto.randomUUID() };
        await api.post(path, { ...input, id: retry.current.id });
        retry.current = null;
      }
      form.reset();
      setEditing(null);
      onChange?.();
      if (page === 0) await load();
      else setPage(0);
    } catch {
      setError(t("Xarajat saqlanmadi. Qayta urinib ko‘ring."));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    if (!window.confirm(t("Xarajatni bekor qilasizmi?"))) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`${path}/${id}`);
      if (editing?.id === id) setEditing(null);
      onChange?.();
      if (page > 0 && items.length === 1) setPage(page - 1);
      else await load();
    } catch {
      setError(t("Xarajat bekor qilinmadi. Qayta urinib ko‘ring."));
    } finally {
      setBusy(false);
    }
  }

  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', dateStyle: 'short' }).format();

  return (
    <section className={styles.expenses}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{t("Buyurtma xarajatlari")}</button>
      {open && (
        <>
          <form key={editing?.id ?? 'new'} onSubmit={save} className={styles.form}>
            <label>{t("Toifa")}<select name="category" defaultValue={editing?.category ?? 'fuel'} disabled={busy}>
                {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
              </select>
            </label>
            <label>{t("Summa (")}{currency})
              <input name="amount" type="number" inputMode="decimal" min="0.01" max="9999999999.99"
                step="0.01" defaultValue={editing?.amount} required disabled={busy} />
            </label>
            <label>{t("Sana")}<input name="incurred_on" type="date" defaultValue={editing?.incurred_on ?? today} required disabled={busy} />
            </label>
            <label>{t("Izoh")}<input name="note" maxLength={300} defaultValue={editing?.note} disabled={busy} />
            </label>
            <button disabled={busy}>{editing ? t("O‘zgarishni saqlash") : t("Xarajat qo‘shish")}</button>
            {editing && <button type="button" disabled={busy} onClick={() => setEditing(null)}>{t("Tahrirni yopish")}</button>}
          </form>
          {error && <p role="alert">{error}</p>}
          {!ready && error && <button type="button" onClick={() => { setError(''); void load(); }}>{t("Qayta yuklash")}</button>}
          {ready && items.length === 0 && <p>{t("Xarajat kiritilmagan.")}</p>}
          {ready && items.slice(0, pageSize).map((item) => (
            <div key={item.id} className={styles.row}>
              <div>
                <strong>{categories[item.category]} · {formatPrice(Number(item.amount))} {currency}</strong>
                <div>{item.incurred_on}{item.note && ` · ${item.note}`}</div>
              </div>
              <button type="button" disabled={busy} onClick={() => setEditing(item)}>{t("Tahrirlash")}</button>
              <button type="button" disabled={busy} onClick={() => void cancel(item.id)}>{t("Bekor qilish")}</button>
            </div>
          ))}
          {page > 0 && <button type="button" disabled={busy} onClick={() => setPage(page - 1)}>{t("Oldingi")}</button>}
          {ready && items.length > pageSize && (
            <button type="button" disabled={busy} onClick={() => setPage(page + 1)}>{t("Keyingi")}</button>
          )}
        </>
      )}
    </section>
  );
}
