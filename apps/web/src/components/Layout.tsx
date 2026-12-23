import { NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import styles from './Layout.module.css';

const PATIENT_LINKS = [
  { to: '/slots', label: 'Find a slot' },
  { to: '/appointments', label: 'My appointments' },
];

const ADMIN_LINKS = [
  { to: '/admin/appointments', label: 'Appointments' },
  { to: '/admin/doctors', label: 'Doctors' },
];

function navLinkClass({ isActive }: { isActive: boolean }) {
  return isActive ? `${styles.navLink} ${styles.current}` : styles.navLink;
}

/** The frame around every logged-in page: clinic name, the role's pages, and log out. */
export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  // Set by a redirect, e.g. "You don't have access to that page."
  const notice = (location.state as { notice?: string } | null)?.notice;
  const links = user?.role === 'admin' ? ADMIN_LINKS : PATIENT_LINKS;

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className={styles.header}>
        <div className={styles.bar}>
          <p className={styles.wordmark}>Medical Center</p>

          <nav aria-label="Main" className={styles.nav}>
            <ul className={styles.navList}>
              {links.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} className={navLinkClass}>
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className={styles.account}>
            <span className={styles.userName}>{user?.displayName}</span>
            <button type="button" className="button-quiet" onClick={logout}>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className={styles.main}>
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        <Outlet />
      </main>
    </>
  );
}
