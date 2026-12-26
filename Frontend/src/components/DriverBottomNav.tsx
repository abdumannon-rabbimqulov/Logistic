import { translate as t, useLocale } from "../i18n/language";
import { NavLink } from 'react-router-dom';
import styles from './BottomNav.module.css';
import { EarningsNavIcon, HomeNavIcon, MapNavIcon, OrdersNavIcon, ProfileIcon } from './icons';

const ITEMS = [
  { to: '/', label: 'Asosiy', Icon: HomeNavIcon },
  { to: '/orders', label: 'Buyurtmalar', Icon: OrdersNavIcon },
  { to: '/map', label: 'Xarita', Icon: MapNavIcon },
  { to: '/earnings', label: 'Daromad', Icon: EarningsNavIcon },
  { to: '/profile', label: 'Profil', Icon: ProfileIcon },
];

export function DriverBottomNav() {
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
