import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '../styles/studio.css';
import { PageBones } from '../components/States.jsx';
import { useAuth, withNext } from '../lib/auth.jsx';
import Account from './studio/Account.jsx';
import Looks from './studio/Looks.jsx';
import Profile from './studio/Profile.jsx';
import Tips from './studio/Tips.jsx';
import Upload from './studio/Upload.jsx';
import Videos from './studio/Videos.jsx';

export default function Studio() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  if (user === undefined) return <PageBones />;
  if (!user) return <Navigate to={withNext('/signup', pathname + search)} replace />;
  return (
    <>
      <header className="band on-pink studio-head">
        <p className="title">{user.displayName}</p>
        <nav className="chips" aria-label="Your studio">
          <NavLink className="chip" end to="/studio">Videos</NavLink>
          <NavLink className="chip" to="/studio/tips">Tip links</NavLink>
          <NavLink className="chip" to="/studio/profile">Your page</NavLink>
          <NavLink className="chip" to="/studio/looks">Arena looks</NavLink>
          <NavLink className="chip" to="/studio/account">Account</NavLink>
          {user.role === 'admin' && <NavLink className="chip" to="/admin">Admin</NavLink>}
        </nav>
      </header>
      <div className="band studio">
        <Routes>
          <Route index element={<Videos />} />
          <Route path="upload" element={<Upload />} />
          <Route path="tips" element={<Tips />} />
          <Route path="profile" element={<Profile />} />
          <Route path="looks" element={<Looks />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<Navigate to="/studio" replace />} />
        </Routes>
      </div>
    </>
  );
}
