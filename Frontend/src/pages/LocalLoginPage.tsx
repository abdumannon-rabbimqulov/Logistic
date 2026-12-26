import { translate as t, useLocale } from "../i18n/language";
import { LanguageSelect } from '../components/LanguageSelect';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordResetCode, setNewPassword, verifyPasswordResetCode } from '../api/auth';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { PHONE_PLACEHOLDER } from '../utils/phone';
import styles from './LocalLoginPage.module.css';

type Step = 'login' | 'request-code' | 'verify-code' | 'set-password' | 'done';

// Telegram init_data yo'q holatda (oddiy brauzer/local manzil) ko'rsatiladi — backendda
// allaqachon mavjud telefon+parol oqimidan foydalanadi (users/router.py). Yangi
// akkauntlar Telegram orqali yaratilgani uchun parol hali yo'q — shuning uchun
// "Parol o'rnatish" (mavjud reset-phone/verify-reset-code/reset-password endpointlari,
// kod Telegramga yuboriladi) ham shu yerga qo'shilgan.
export function LocalLoginPage({ showHomeLink }: { showHomeLink: boolean }) {
  const locale = useLocale();
  useEffect(() => {
    document.title = t("Kirish · YUK");
  }, [locale]);
  const { loginWithPhone } = useAuth();
  const [step, setStep] = useState<Step>('login');

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPasswordValue] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleLogin() {
    if (submitting) return;
    if (!phone.trim() || !password) {
      setError(t("Telefon raqami va parolni kiriting"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await loginWithPhone(phone.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Kirishda xato"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestCode() {
    if (!phone.trim()) {
      setError(t("Telefon raqamini kiriting"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await requestPasswordResetCode(phone.trim());
      setInfo(res.detail);
      setStep('verify-code');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Kod yuborilmadi"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyCode() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await verifyPasswordResetCode(phone.trim(), code.trim());
      setResetToken(res.reset_token);
      setInfo(null);
      setStep('set-password');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Kod noto'g'ri"));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetPassword() {
    if (newPassword.length < 8) {
      setError(t("Parol kamida 8 belgidan iborat bo'lishi kerak"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("Parollar mos kelmadi"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await setNewPassword(resetToken, newPassword, confirmPassword);
      setPassword('');
      setInfo(t("Parol o'rnatildi — endi shu parol bilan kiring"));
      setStep('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Parol saqlanmadi"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.title}>YUK</div>
      <LanguageSelect />
      <div className={styles.subtitle}>
        {step === 'login' && t("Telegram tashqarisida ochdingiz — telefon raqami va parol bilan kiring.")}
        {step === 'request-code' && t("Parol o'rnatish uchun Telegram akkauntingizga tasdiqlash kodi yuboramiz.")}
        {step === 'verify-code' && t("Telegramga kelgan kodni kiriting.")}
        {step === 'set-password' && t("Yangi parolingizni o'rnating.")}
      </div>

      {step === 'login' && (
        <form noValidate onSubmit={(event) => { event.preventDefault(); void handleLogin(); }}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-phone">{t("Telefon raqami")}</label>
            <input id="login-phone" name="username" type="tel" autoComplete="username" className={styles.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={PHONE_PLACEHOLDER} />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-password">{t("Parol")}</label>
            <input id="login-password" name="password" autoComplete="current-password" className={styles.input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <div className={styles.error} role="alert">{error}</div>}
          {info && <div className={styles.success}>{info}</div>}
          <button type="submit" className={styles.submitBtn} disabled={submitting}>
            {submitting ? 'Kirilmoqda...' : t("Kirish")}
          </button>
          <button type="button" className={styles.linkBtn} onClick={() => { setStep('request-code'); setError(null); setInfo(null); }}>{t("Parolni unutdingizmi yoki birinchi marta kirasizmi?")}</button>
        </form>
      )}

      {step === 'request-code' && (
        <>
          <div className={styles.field}>
            <label className={styles.label}>{t("Telefon raqami")}</label>
            <input className={styles.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={PHONE_PLACEHOLDER} inputMode="tel" />
          </div>
          {error && <div className={styles.error}>{error}</div>}
          <button className={styles.submitBtn} disabled={submitting} onClick={handleRequestCode}>
            {submitting ? t("Yuborilmoqda...") : t("Kod yuborish")}
          </button>
          <button className={styles.linkBtn} onClick={() => { setStep('login'); setError(null); }}>{t("Ortga")}</button>
        </>
      )}

      {step === 'verify-code' && (
        <>
          {info && <div className={styles.success}>{info}</div>}
          <div className={styles.field}>
            <label className={styles.label}>{t("Tasdiqlash kodi")}</label>
            <input className={styles.input} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" />
          </div>
          {error && <div className={styles.error}>{error}</div>}
          <button className={styles.submitBtn} disabled={submitting} onClick={handleVerifyCode}>
            {submitting ? 'Tekshirilmoqda...' : t("Tasdiqlash")}
          </button>
        </>
      )}

      {step === 'set-password' && (
        <>
          <div className={styles.field}>
            <label className={styles.label}>{t("Yangi parol")}</label>
            <input className={styles.input} type="password" value={newPassword} onChange={(e) => setNewPasswordValue(e.target.value)} />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>{t("Parolni tasdiqlang")}</label>
            <input className={styles.input} type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          </div>
          {error && <div className={styles.error}>{error}</div>}
          <button className={styles.submitBtn} disabled={submitting} onClick={handleSetPassword}>
            {submitting ? t("Saqlanmoqda...") : t("Parolni saqlash")}
          </button>
        </>
      )}

      <div className={styles.hint}>{t("Bu ilova asosan Telegram Mini App sifatida mo'ljallangan — to'liq tajriba uchun botdagi \"Yuk ilovasi\" tugmasidan foydalaning.")}</div>
      {showHomeLink && <Link className={styles.homeLink} to="/">{t("Bosh sahifaga qaytish")}</Link>}
    </main>
  );
}
