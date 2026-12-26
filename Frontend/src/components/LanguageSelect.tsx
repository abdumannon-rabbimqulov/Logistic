import { useState } from 'react';
import { updateMe } from '../api/auth';
import { LANGUAGES, isLanguage, setLanguage, translate as t, useLocale } from '../i18n/language';
import styles from './LanguageSelect.module.css';

export function LanguageSelect({ account = false, compact = false }: { account?: boolean; compact?: boolean }) {
  const current = useLocale();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  async function choose(value: string) {
    if (!isLanguage(value) || current === value || saving) return;
    setError(false);
    if (!account) { setLanguage(value); return; }
    setSaving(true);
    try {
      const updated = await updateMe({ language: value });
      setLanguage(isLanguage(updated.language) ? updated.language : value);
    } catch { setError(true); }
    finally { setSaving(false); }
  }
  return <div className={compact ? styles.compact : styles.card}>
    <label className={styles.row}>
      <span className={styles.icon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg></span>
      {!compact && <strong>{t('Til')}</strong>}
      <select className={styles.select} aria-label={t('Tilni tanlash')} disabled={saving} value={current} onChange={e => void choose(e.target.value)}>
        {LANGUAGES.map(option => <option key={option.code} value={option.code}>{compact ? option.short : option.label}</option>)}
      </select>
    </label>
    {error && <div className={styles.error} role="alert">{t('Tilni saqlab bo‘lmadi. Qayta urining.')}</div>}
  </div>;
}
