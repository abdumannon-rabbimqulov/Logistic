import { translate as t, useLocale } from "../i18n/language";
import { LanguageSelect } from '../components/LanguageSelect';
import { SupportBellButton } from '../components/SupportBellButton';
import { LogoutButton } from '../components/LogoutButton';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRightIcon,
  MessagesNavIcon,
  ShieldIcon,
  StarIcon,
  UserLineIcon,
} from '../components/icons';
import { AccountSettingsSection } from '../components/AccountSettingsSection';
import { BalanceCard } from '../components/BalanceCard';
import { DriverBottomNav } from '../components/DriverBottomNav';
import { useDriverCabinet } from './DriverCabinetContext';
import styles from './DriverProfilePage.module.css';

export function DriverProfilePage() {
  useLocale();
  const navigate = useNavigate();
  const { cabinet } = useDriverCabinet();
  const reliability = Math.round(cabinet.on_time_percent);
  const initials = cabinet.name?.trim().charAt(0).toUpperCase() || 'H';

  return (
    <div className={styles.page}>
      <div className={styles.scroll}>
        <div className={styles.titleRow}><div className={styles.title}>{t("Profil")}</div><SupportBellButton /></div>

        {/* Bosh karta: avatar, ism, reyting */}
        <div className={styles.headerCard}>
          <div className={styles.avatar}>{initials}</div>
          <div className={styles.headerInfo}>
            <div className={styles.name}>{cabinet.name}</div>
            <div className={styles.ratingRow}>
              <StarIcon size={14} /> {cabinet.rating.toFixed(1)}
              <span className={styles.trips}>· {cabinet.total_trips}{" "}{t("safar")}</span>
            </div>
          </div>
        </div>

        {/* Balans va harakatlar tarixi (ilgari bosh sahifada edi) */}
        <BalanceCard balance={cabinet.balance_amount} currency={cabinet.currency} />

        {/* Mashina kartasi */}
        <div className={styles.sectionTitle}>{t("Transport")}</div>
        <div className={styles.truckCard}>
          <div className={styles.truckRow}>
            <span className={styles.truckLabel}>{t("Turi")}</span>
            <span className={styles.truckValue}>{cabinet.truck_type_name ?? '—'}</span>
          </div>
          <div className={styles.truckRow}>
            <span className={styles.truckLabel}>{t("Davlat raqami")}</span>
            <span className={styles.truckValue}>{cabinet.truck_number}</span>
          </div>
          <div className={styles.truckRow}>
            <span className={styles.truckLabel}>{t("Ishlab chiqarilgan yili")}</span>
            <span className={styles.truckValue}>{cabinet.truck_year ?? '—'}</span>
          </div>
        </div>

        {/* Ishonchlilik balli */}
        <div className={styles.reliabilityCard}>
          <div className={styles.reliabilityHead}>
            <span className={styles.reliabilityTitle}>
              <ShieldIcon size={17} />{" "}{t("Ishonchlilik balli")}</span>
            <span className={styles.reliabilityValue}>{reliability}%</span>
          </div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${Math.min(100, reliability)}%` }} />
          </div>
          <div className={styles.reliabilityHint}>{t("Vaqtida yetkazish")}{" "}{reliability}{t("% · yuqori ball ko'proq buyurtma olishga yordam beradi.")}</div>
        </div>

        {/* Qatorlar (keyingi bosqich uchun) */}
        <div className={styles.rows}>
          <div className={styles.row}>
            <span className={styles.rowIcon}><UserLineIcon /></span>
            <span className={styles.rowText}>
              <span className={styles.rowTitle}>{t("Telefon raqami")}</span>
              <span className={styles.rowSub}>{cabinet.phone_number ?? t("Telefon qo‘shilmagan")}</span>
            </span>
          </div>
          {/* Haydovchi pastki menyusida "Xabarlar" yo'q (4 ta bo'lim to'la), shuning
              uchun yordam chatiga kirish shu yerdan beriladi. */}
          <button className={styles.row} onClick={() => navigate('/messages')}>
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

      <DriverBottomNav />
    </div>
  );
}
