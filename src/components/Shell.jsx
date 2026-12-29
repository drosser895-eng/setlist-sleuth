import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate, useNavigation } from 'react-router-dom';
import { useAuth, withNext } from '../lib/auth.jsx';
import { Mark } from './Art.jsx';
import { ArenaIcon, HomeIcon, PersonIcon, SearchIcon, UploadIcon } from './Icons.jsx';
import { Toasts } from './Toast.jsx';

export default function Shell() {
  const { user } = useAuth();
  const location = useLocation();
  const main = useRef(null);
  const first = useRef(true);
  const busy = useNavigation().state !== 'idle';
  const here = location.pathname + location.search;
  const joining = /^\/(signup|login|forgot|reset)/.test(location.pathname);
  const you = user ? '/studio' : joining ? here : withNext('/signup', here);

  // After a page change, screen readers and the keyboard start at the new page.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <>
      <a className="skip" href="#main">Skip to the page</a>
      <div className="progress" data-on={busy || undefined} aria-hidden="true" />
      <header className="top">
        <Link to="/" className="logo"><Mark />BlazeTV</Link>
        <nav className="top-links" aria-label="Main">
          <NavLink to="/arena"><ArenaIcon />Arena</NavLink>
          <NavLink to="/numbers">Live numbers</NavLink>
        </nav>
        <TopSearch />
        <Link to="/studio/upload" className="btn btn-small top-upload"><UploadIcon size={20} />Upload</Link>
        {user === null && !joining && <Link className="link top-login" to={withNext('/login', here)}>Log in</Link>}
        {user && <Link className="link top-you" to="/studio">You</Link>}
      </header>
      <main id="main" ref={main} tabIndex={-1}><Outlet /></main>
      <Footer />
      <nav className="tabs" aria-label="Main">
        <NavLink to="/" end><HomeIcon />Home</NavLink>
        <NavLink to="/search"><SearchIcon />Search</NavLink>
        <NavLink to="/arena"><ArenaIcon />Arena</NavLink>
        <NavLink to={you} className={({ isActive }) => (isActive || joining ? 'active' : undefined)}><PersonIcon />{user === null ? 'Sign up' : 'You'}</NavLink>
      </nav>
      <Toasts />
      <ScrollRestoration getKey={(l) => (l.pathname === '/search' || l.key === 'default' ? l.pathname : l.key)} />
    </>
  );
}

function TopSearch() {
  const navigate = useNavigate();
  return (
    <form className="top-search" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(new FormData(e.currentTarget).get('q').trim())}`); }}>
      <SearchIcon size={20} />
      <input name="q" type="search" aria-label="Search songs and artists" placeholder="Search songs and artists" autoComplete="off" />
    </form>
  );
}

function Footer() {
  const { site } = useAuth();
  return (
    <footer className="footer on-ink band">
      <p className="footer-line title">Every tip goes to the artist.</p>
      <ul className="footer-links">
        <li><Link to="/about">About</Link></li>
        <li><Link to="/numbers">Live numbers</Link></li>
        <li><Link to="/arena">The Arena</Link></li>
        <li><Link to="/studio/upload">Upload a video</Link></li>
        <li><Link to="/rules">Arena rules</Link></li>
        <li><Link to="/report">Report something</Link></li>
        <li><Link to="/terms">Terms</Link></li>
        <li><Link to="/privacy">Privacy</Link></li>
      </ul>
      {site?.contactEmail && <p className="quiet">Questions? Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a></p>}
    </footer>
  );
}
