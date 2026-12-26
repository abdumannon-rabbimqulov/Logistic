import { translate as t, useLocale } from "../i18n/language";
import { useEffect, useState } from 'react';
import { getMyDriverCabinetOrNull } from '../api/drivers';
import type { DriverCabinet } from '../types/api';
import styles from '../App.module.css';
import { DriverApp } from './DriverApp';
import { DriverProfileSetupPage } from './DriverProfileSetupPage';

/** role === 'driver' bo'lganda: profil hali yo'q bo'lsa setup forma, bo'lsa kabinet. */
export function DriverGate() {
  useLocale();
  const [cabinet, setCabinet] = useState<DriverCabinet | null | 'loading' | 'error'>('loading');

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setCabinet('loading');
    try {
      const result = await getMyDriverCabinetOrNull();
      setCabinet(result);
    } catch {
      setCabinet('error');
    }
  }

  if (cabinet === 'loading') {
    return (
      <div className={styles.centerScreen}>
        <div className={styles.spinner} />
      </div>
    );
  }

  if (cabinet === 'error') {
    return <div className={styles.centerScreen}><div className={styles.message} role="alert">{t("Haydovchi profili yuklanmadi. Internetni tekshiring.")}</div><button className={styles.retryBtn} onClick={() => void load()}>{t("Qayta urinish")}</button></div>;
  }

  if (cabinet === null) {
    return <DriverProfileSetupPage onCreated={load} />;
  }

  return <DriverApp initialCabinet={cabinet} />;
}
