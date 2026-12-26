import { dateLocale } from '../i18n/language';
import { interpolate as f, translate as t, useLocale } from "../i18n/language";
import { LanguageSelect } from '../components/LanguageSelect';
import { SupportBellButton } from '../components/SupportBellButton';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMe, updateMe } from '../api/auth';
import { ApiError } from '../api/client';
import { listMyOrders } from '../api/orders';
import { LogoutButton } from '../components/LogoutButton';
import { AccountSettingsSection } from '../components/AccountSettingsSection';
import { BottomNav } from '../components/BottomNav';
import { ChevronRightIcon, MessagesNavIcon, PhoneIcon, UserLineIcon, WalletIcon } from '../components/icons';
import type { OrderListItem, UserProfile } from '../types/api';
import { formatPrice } from '../utils/format';
import { PHONE_PLACEHOLDER } from '../utils/phone';
import styles from './ProfilePage.module.css';

export function ProfilePage() {
  useLocale();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<OrderListItem[] | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [revision, setRevision] = useState(0);
  const [profileError, setProfileError] = useState(false);
  const [ordersError, setOrdersError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setProfileError(false);
    setOrdersError(false);
    getMe()
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        setFullName(p.full_name ?? '');
        setPhone(p.phone_number ?? '');
      })
      .catch(() => { if (!cancelled) setProfileError(true); });

    listMyOrders()
      .then((result) => { if (!cancelled) setOrders(result); })
      .catch(() => { if (!cancelled) setOrdersError(true); });
    return () => { cancelled = true; };
  }, [revision]);

  const stats = useMemo(() => {
    const list = orders ?? [];
    const completed = list.filter((o) => o.status === 'COMPLETED');
    const totalSpent = completed.reduce((sum, o) => sum + Number(o.price), 0);
    return { total: list.length, completedCount: completed.length, totalSpent };
  }, [orders]);

  const initials = (profile?.full_name ?? '').trim().charAt(0).toUpperCase() || 'S';
  const memberSince = profile
    ? new Date(profile.created_at).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' })
    : null;

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await updateMe({ full_name: fullName, phone_number: phone });
      setProfile(updated);
      setSaved(true);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Saqlanmadi"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.scroll}>
        <div className={styles.titleRow}><div className={styles.title}>{t("Profil")}</div><SupportBellButton /></div>

        {(profileError || ordersError) && <div className={styles.loadError} role="alert">
          {profileError ? t("Profil yuklanmadi.") : t("Buyurtmalar statistikasi yuklanmadi.")}
          <button type="button" onClick={() => setRevision((r) => r + 1)}>{t("Qayta urinish")}</button>
        </div>}
        {/* Bosh karta: avatar, ism, a'zolik sanasi */}
        <div className={styles.headerCard}>
          <div className={styles.avatar}>{initials}</div>
          <div className={styles.headerInfo}>
            <div className={styles.name}>{profile?.full_name || t("Foydalanuvchi")}</div>
            <div className={styles.memberSince}>{memberSince ? f('{0} dan beri', memberSince) : '—'}</div>
          </div>
        </div>

        {/* Balans kartasi */}
        <div className={styles.balanceCard}>
          <div className={styles.balanceLabel}>{t("Balans")}</div>
          <div className={styles.balanceValue}>{profile ? `${formatPrice(profile.balance)} UZS` : "—"}</div>
        </div>

        {/* Statistika plitkalari */}
        <div className={styles.statsRow}>
          <div className={styles.statTile}>
            <div className={styles.statValue}>{orders === null ? '—' : stats.total}</div>
            <div className={styles.statLabel}>{t("Jami buyurtma")}</div>
          </div>
          <div className={styles.statTile}>
            <div className={styles.statValue}>{orders === null ? '—' : stats.completedCount}</div>
            <div className={styles.statLabel}>{t("Yakunlangan")}</div>
          </div>
          <div className={styles.statTile}>
            <div className={styles.statValue}>{orders === null ? '—' : formatPrice(stats.totalSpent)}</div>
            <div className={styles.statLabel}>{t("Jami sarflangan")}</div>
          </div>
        </div>

        {/* Shaxsiy ma'lumotlar */}
        <div className={styles.sectionTitle}>{t("Shaxsiy ma'lumotlar")}</div>
        {!editing ? (
          <div className={styles.rows}>
            <div className={styles.row}>
              <span className={styles.rowIcon}><UserLineIcon /></span>
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{t("Ism familiya")}</span>
                <span className={styles.rowSub}>{profile?.full_name || t("Kiritilmagan")}</span>
              </span>
            </div>
            <div className={styles.row}>
              <span className={styles.rowIcon}><PhoneIcon color="var(--color-gray-700)" /></span>
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{t("Telefon raqami")}</span>
                <span className={styles.rowSub}>{profile?.phone_number || t("Kiritilmagan")}</span>
              </span>
            </div>
            <button className={styles.editRow} disabled={!profile} onClick={() => { setFullName(profile?.full_name ?? ""); setPhone(profile?.phone_number ?? ""); setError(null); setSaved(false); setEditing(true); }}>
              <span className={styles.rowIcon}><WalletIcon /></span>
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{t("Ma'lumotlarni tahrirlash")}</span>
              </span>
              <ChevronRightIcon />
            </button>
          </div>
        ) : (
          <div className={styles.editCard}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-name">{t("Ism familiya")}</label>
              <input id="profile-name" autoComplete="name" className={styles.input} value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-phone">{t("Telefon raqami")}</label>
              <input id="profile-phone" autoComplete="tel" className={styles.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={PHONE_PLACEHOLDER} inputMode="tel" />
            </div>
            {error && <div className={styles.errorHint}>{error}</div>}
            <div className={styles.editActions}>
              <button className={styles.cancelBtn} onClick={() => { setEditing(false); setError(null); }} disabled={saving}>{t("Bekor qilish")}</button>
              <button className={styles.saveBtn} disabled={saving} onClick={handleSave}>
                {saving ? t("Saqlanmoqda...") : t("Saqlash")}
              </button>
            </div>
          </div>
        )}
        {saved && <div className={styles.savedHint}>{t("Saqlandi")}</div>}

        {/* Yordam chati — haydovchi profilidagi bilan bir xil band
            (`DriverProfilePage.tsx`). Asosiy kirish yuqoridagi qo'ng'iroq tugmasi,
            bu esa profildan izlaydiganlar uchun ikkinchi yo'l. */}
        <div className={styles.rows}>
          <button className={styles.editRow} onClick={() => navigate('/messages')}>
            <span className={styles.rowIcon}><MessagesNavIcon size={20} /></span>
            <span className={styles.rowText}>
              <span className={styles.rowTitle}>{t("Yordam xizmati")}</span>
              <span className={styles.rowSub}>{t("Savol yoki muammo — operator bilan chat")}</span>
            </span>
            <ChevronRightIcon />
          </button>
        </div>

        <LanguageSelect account />
        <AccountSettingsSection />

        <LogoutButton />
      </div>

      <BottomNav />
    </div>
  );
}
