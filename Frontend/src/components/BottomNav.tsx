import { translate as t, useLocale } from "../i18n/language";
import { NavLink } from 'react-router-dom';
import styles from './BottomNav.module.css';
import { HomeNavIcon, MapNavIcon, OrdersNavIcon, ProfileIcon } from './icons';

// Yordam chati (`/messages`) ATAYLAB bu yerda yo'q: unga kirish yuqori o'ng
// burchakdagi qo'ng'iroq tugmasi orqali beriladi (`TopBarActions`). Shu bilan
// haydovchi menyusi bilan ham bir xil bo'ladi — u yerda ham pastda "Xabarlar"
// yo'q (`DriverBottomNav.tsx`), murojaatlar profil ichidan ochiladi.
const ITEMS = [
  { to: '/', label: 'Asosiy', Icon: HomeNavIcon, exact: true },
  { to: '/orders', label: 'Buyurtmalar', Icon: OrdersNavIcon, exact: false },
  { to: '/map', label: 'Xarita', Icon: MapNavIcon, exact: false },
  { to: '/profile', label: 'Profil', Icon: ProfileIcon, exact: false },
];

export function BottomNav() {
  useLocale();
  return (
    <nav className={styles.nav} aria-label={t("Asosiy menyu")}>
      {ITEMS.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to} end={to === '/'} className={styles.item}>
          {({ isActive }) => (
            <>
              <Icon color={isActive ? 'var(--color-accent)' : 'var(--color-text-secondary)'} />
              <span className={isActive ? styles.labelActive : styles.label}>{t(label)}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
