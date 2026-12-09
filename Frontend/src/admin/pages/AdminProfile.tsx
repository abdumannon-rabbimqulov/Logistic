import { useEffect, useState } from 'react';
import { getMe, updateMe } from '../../api/auth';
import { ApiError } from '../../api/client';
import { ChangePasswordSheet } from '../../components/AccountSettingsSection';
import type { UserProfile } from '../../types/api';
import { PHONE_PLACEHOLDER } from '../../utils/phone';
import shared from '../shared.module.css';
import styles from './AdminProfile.module.css';

// Admin va menejer panelidagi "Profil": ism, login (telefon raqam) va parol.
// Mobil (sender/haydovchi) varianti — components/AccountSettingsSection.tsx.

function AccountCard({ profile, onSaved }: { profile: UserProfile; onSaved: (p: UserProfile) => void }) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone_number ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const changed = fullName.trim() !== profile.full_name || phone.trim() !== (profile.phone_number ?? '');
  const valid = fullName.trim().length > 0;

  async function save() {
    if (!changed || !valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMe({
        full_name: fullName.trim(),
        // Bo'sh qoldirilsa telefon o'zgartirilmaydi (loginni o'chirib bo'lmaydi).
        ...(phone.trim() ? { phone_number: phone.trim() } : {}),
      });
      setFullName(updated.full_name);
      setPhone(updated.phone_number ?? '');
      setSaved(true);
      onSaved(updated);
    } catch (err) {
      // 409 — bu raqam boshqa foydalanuvchida; 422 — raqam formati noto'g'ri.
      setError(err instanceof ApiError ? err.message : "Saqlab bo'lmadi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>Profil va login</h2>
        <p className={styles.cardSub}>
          Brauzerdan kirishda login sifatida telefon raqamingiz ishlatiladi.
        </p>
      </div>

      {error && <div className={shared.errorBanner}>{error}</div>}

      <div className={styles.fields}>
        <label className={styles.field}>
          <span className={styles.label}>Ism familiya</span>
          <input
            className={styles.input}
            value={fullName}
            maxLength={128}
            onChange={(e) => { setFullName(e.target.value); setSaved(false); }}
          />
        </label>

        <label className={styles.field}>
          <span className={styles.label}>Login (telefon raqam)</span>
          <input
            className={styles.input}
            value={phone}
            inputMode="tel"
            autoComplete="username"
            placeholder={PHONE_PLACEHOLDER}
            onChange={(e) => { setPhone(e.target.value); setSaved(false); }}
          />
        </label>
      </div>

      <div className={styles.actions}>
        <button className={shared.primaryBtn} disabled={!changed || !valid || saving} onClick={save}>
          {saving ? 'Saqlanmoqda...' : 'Saqlash'}
        </button>
        {saved && <span className={styles.saved}>Saqlandi ✓</span>}
      </div>
    </div>
  );
}

export function AdminProfile() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Profilni yuklab bo'lmadi");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={shared.page}>
      <div className={shared.pageHead}>
        <div>
          <h1 className={shared.pageTitle}>Profil</h1>
          <div className={shared.pageSub}>Login, parol va shaxsiy ma'lumotlar</div>
        </div>
      </div>

      {error && <div className={shared.errorBanner}>{error}</div>}

      {!profile && !error && <div className={styles.skeleton} />}

      {profile && (
        <div className={styles.stack}>
          <AccountCard profile={profile} onSaved={setProfile} />
          <div className={styles.card}>
            <button type="button" className={shared.primaryBtn} onClick={() => setPasswordOpen(true)}>
              {profile.has_password ? "Parolni o'zgartirish" : "Parol o'rnatish"}
            </button>
          </div>
          {passwordOpen && (
            <ChangePasswordSheet
              hasPassword={profile.has_password}
              onClose={() => setPasswordOpen(false)}
              onSaved={() => setProfile((p) => (p ? { ...p, has_password: true } : p))}
            />
          )}
        </div>
      )}
    </div>
  );
}
