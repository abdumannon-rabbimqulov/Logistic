import { translate as t, useLocale } from "../i18n/language";
import { LogoutButton } from '../components/LogoutButton';
import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { createDriverProfile } from '../api/drivers';
import { listTruckTypes } from '../api/truckTypes';
import type { TruckType } from '../types/api';
import styles from './DriverProfileSetupPage.module.css';

interface Props {
  onCreated: () => void;
}

// Backend `POST /drivers/profile` (driver/schemas.py DriverCreate) talab qiladigan
// maydonlarni to'plovchi forma — dizaynda yo'q, lekin haydovchi ro'yxatdan o'tishni
// yakunlashi uchun zarur (aks holda profil yo'q holatda qoladi).
export function DriverProfileSetupPage({ onCreated }: Props) {
  useLocale();
  const [truckTypes, setTruckTypes] = useState<TruckType[]>([]);
  const [truckTypeId, setTruckTypeId] = useState<number | null>(null);
  const [truckNumber, setTruckNumber] = useState('');
  const [truckYear, setTruckYear] = useState('');
  const [region, setRegion] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTruckTypes()
      .then((types) => {
        setTruckTypes(types);
        setTruckTypeId((prev) => prev ?? types[0]?.id ?? null);
      })
      .catch(() => setTruckTypes([]));
  }, []);

  async function handleSubmit() {
    if (!truckTypeId) {
      setError(t("Mashina turini tanlang"));
      return;
    }
    if (!truckNumber.trim()) {
      setError(t("Davlat raqamini kiriting"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createDriverProfile({
        truck_type_id: truckTypeId,
        truck_number: truckNumber.trim(),
        truck_year: truckYear ? Number(truckYear) : undefined,
        // Shahar so'ralmaydi — joylashuv liniyaga chiqqanda jonli GPS orqali aniqlanadi.
        current_region: region.trim() || undefined,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Profil yaratilmadi"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.title}>{t("Haydovchi profili")}</div>
      <div className={styles.subtitle}>{t("Mashinangiz haqida ma'lumot kiriting — bu buyurtma takliflarini olish uchun kerak.")}</div>

      <div className={styles.field}>
        <label className={styles.label}>{t("Mashina turi")}</label>
        <select className={styles.select} value={truckTypeId ?? ''} onChange={(e) => setTruckTypeId(Number(e.target.value))}>
          {truckTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.row}>
        <div className={styles.field}>
          <label className={styles.label}>{t("Davlat raqami")}</label>
          <input className={styles.input} value={truckNumber} onChange={(e) => setTruckNumber(e.target.value)} placeholder="01A123BC" />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>{t("Ishlab chiqarilgan yili")}</label>
          <input className={styles.input} value={truckYear} onChange={(e) => setTruckYear(e.target.value)} placeholder="2020" inputMode="numeric" />
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label}>{t("Viloyat (ixtiyoriy)")}</label>
        <input className={styles.input} value={region} onChange={(e) => setRegion(e.target.value)} placeholder={t("Toshkent viloyati")} />
      </div>

      {error && <div className={styles.error}>{error}</div>}

      <button className={styles.submitBtn} disabled={submitting} onClick={handleSubmit}>
        {submitting ? t("Yuborilmoqda...") : t("Profilni yaratish")}
      </button>
      <LogoutButton />
    </div>
  );
}
