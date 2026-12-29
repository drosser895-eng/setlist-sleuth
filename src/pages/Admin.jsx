import { NavLink, Route, Routes } from 'react-router-dom';
import '../styles/studio.css';
import '../styles/admin.css';
import { Missing, PageBones } from '../components/States.jsx';
import { useAuth } from '../lib/auth.jsx';
import Audit from './admin/Audit.jsx';
import Contests from './admin/Contests.jsx';
import Places from './admin/Places.jsx';
import Queue from './admin/Queue.jsx';
import Users from './admin/Users.jsx';

export default function Admin() {
  const { user } = useAuth();
  if (user === undefined) return <PageBones />;
  if (user?.role !== 'admin') return <Missing />;
  return (
    <>
      <header className="band on-ink studio-head">
        <p className="title">Admin</p>
        <nav className="chips" aria-label="Admin">
          <NavLink className="chip" end to="/admin">To check</NavLink>
          <NavLink className="chip" to="/admin/contests">Contests</NavLink>
          <NavLink className="chip" to="/admin/users">People</NavLink>
          <NavLink className="chip" to="/admin/audit">History</NavLink>
        </nav>
      </header>
      <div className="band admin">
        <Routes>
          <Route index element={<Queue />} />
          <Route path="contests" element={<Contests />} />
          <Route path="contests/:id" element={<Places />} />
          <Route path="users" element={<Users />} />
          <Route path="audit" element={<Audit />} />
          <Route path="*" element={<Missing />} />
        </Routes>
      </div>
    </>
  );
}
