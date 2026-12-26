import { translate as t, useLocale } from "../i18n/language";
import { useEffect, useState } from 'react';
import { deleteAccount, getMe } from '../api/auth';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, usePasswordForm } from '../hooks/usePasswordForm';
import { BottomSheetModal } from './BottomSheetModal';
import styles from './AccountSettingsSection.module.css';

// Parol oynasi barcha profil sahifalarida ishlatiladi.
export function ChangePasswordSheet({
  hasPassword: initialHasPassword,
  onClose,
  onSaved,
}: {
  hasPassword: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  useLocale();
  // Oyna ochilgandagi holat qotiriladi: saqlangach ota komponent `hasPassword=true`
  // qiladi, lekin bu oynadagi sarlavha/xabar "o'rnatildi" bo'lib qolishi kerak.
  const [hasPassword] = useState(initialHasPassword);
  const f = usePasswordForm(hasPassword, onSaved);
  const title = hasPassword ? t("Parolni o'zgartirish") : t("Parol o'rnatish");

  return (
    <BottomSheetModal title={title} onClose={onClose}>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!f.done) void f.save();
        }}
      >
        {f.done ? (
          <>
            <div className={styles.success} role="status">
              {hasPassword ? t("Parol muvaffaqiyatli o'zgartirildi") : t("Parol o'rnatildi")}
            </div>
            <button type="button" className={styles.submit} onClick={onClose}>{t("Yopish")}</button>
          </>
        ) : (
          <>
            {f.error && <div className={styles.error}>{f.error}</div>}

            {!hasPassword && (
              <div className={styles.hint}>{t("Parol o'rnatsangiz, saytga brauzerdan ham telefon raqamingiz va shu parol bilan kira olasiz.")}</div>
            )}

            {hasPassword && (
              <label className={styles.field}>
                <span className={styles.label}>{t("Joriy parol")}</span>
                <input
                  className={styles.input}
                  type="password"
                  value={f.oldPassword}
                  autoComplete="current-password"
                  onChange={(e) => f.setOldPassword(e.target.value)}
                />
              </label>
            )}

            <label className={styles.field}>
              <span className={styles.label}>{t("Yangi parol")}</span>
              <input
                className={styles.input}
                type="password"
                value={f.newPassword}
                autoComplete="new-password"
                maxLength={MAX_PASSWORD_LENGTH}
                onChange={(e) => f.setNewPassword(e.target.value)}
              />
              {f.tooShort && (
                <span className={styles.invalid}>{t("Kamida")}{" "}{MIN_PASSWORD_LENGTH}{" "}{t("ta belgi bo'lishi kerak")}</span>
              )}
            </label>

            <label className={styles.field}>
              <span className={styles.label}>{t("Yangi parolni takrorlang")}</span>
              <input
                className={styles.input}
                type="password"
                value={f.confirm}
                autoComplete="new-password"
                maxLength={MAX_PASSWORD_LENGTH}
                onChange={(e) => f.setConfirm(e.target.value)}
              />
              {f.mismatch && <span className={styles.invalid}>{t("Parollar mos kelmadi")}</span>}
            </label>

            <button type="submit" className={styles.submit} disabled={!f.valid || f.saving}>
              {f.saving ? t("Saqlanmoqda...") : hasPassword ? t("O'zgartirish") : t("O'rnatish")}
            </button>
          </>
        )}
      </form>
    </BottomSheetModal>
  );
}

function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  useLocale();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      // Server akkauntni deaktivatsiya qildi — endi mavjud tokenlar bilan ishlash
      // ma'nosiz, shuning uchun to'liq chiqib, autentifikatsiya oqimini qaytadan
      // boshlaymiz (logout tokenlarni ham tozalaydi).
      await logout();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Akkauntni o'chirib bo'lmadi"));
      setBusy(false);
    }
  }

  return (
    <BottomSheetModal title={t("Akkauntni o'chirish")} onClose={onClose}>
      <div className={styles.form}>
        {error && <div className={styles.error}>{error}</div>}

        <div className={styles.warning}>{t("Akkaunt o'chirilgach tizimga kira olmaysiz. Buyurtmalar tarixi hisobot uchun saqlanib qoladi. Qaytadan foydalanmoqchi bo'lsangiz, yordam xizmatiga murojaat qilishingiz kerak bo'ladi.")}</div>

        <button className={styles.dangerBtn} disabled={busy} onClick={confirmDelete}>
          {busy ? t("O'chirilmoqda...") : t("Ha, akkauntni o'chirish")}
        </button>
        <button className={styles.ghostBtn} disabled={busy} onClick={onClose}>{t("Bekor qilish")}</button>
      </div>
    </BottomSheetModal>
  );
}

export function AccountSettingsSection() {
  useLocale();
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null);
  // Login (telefon) va parol holati — `null` = hali yuklanmagan.
  const [phone, setPhone] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((me) => {
        if (cancelled) return;
        setPhone(me.phone_number);
        setHasPassword(me.has_password);
      })
      .catch(() => {
        // Yuklanmasa — tugma baribir "o'zgartirish" rejimida ishlaydi (eski parol so'raladi).
        if (!cancelled) setHasPassword(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={styles.section}>
      <div className={styles.sectionTitle}>{t("Login va parol")}</div>

      <div className={styles.infoRow}>
        <span className={styles.infoLabel}>{t("Login (telefon raqam)")}</span>
        <span className={styles.infoValue}>{phone || t("Kiritilmagan")}</span>
      </div>

      <button className={styles.rowBtn} disabled={hasPassword === null} onClick={() => setSheet('password')}>
        {hasPassword === false ? t("Parol o'rnatish") : t("Parolni o'zgartirish")}
      </button>

      <button className={styles.rowBtnDanger} onClick={() => setSheet('delete')}>{t("Akkauntni o'chirish")}</button>

      {sheet === 'password' && hasPassword !== null && (
        <ChangePasswordSheet
          hasPassword={hasPassword}
          onClose={() => setSheet(null)}
          onSaved={() => setHasPassword(true)}
        />
      )}
      {sheet === 'delete' && <DeleteAccountSheet onClose={() => setSheet(null)} />}
    </div>
  );
}
