import { useEffect } from 'react';
import { createBrowserRouter, useRouteError } from 'react-router-dom';
import Shell from './components/Shell.jsx';
import { PageBones, Missing } from './components/States.jsx';
import Home from './pages/Home.jsx';

const page = (path, load) => ({ path, lazy: async () => ({ Component: (await load()).default }) });

/** A page crashed or its code didn't arrive (bad connection, or we just put out a new version). */
function Broken() {
  const error = useRouteError();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="missing on-red">
      <div>
        <h1 className="big">This page didn't load</h1>
        <p className="lead">Check your connection, then load it again.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => window.location.reload()}>Load it again</button>
          <a className="link" href="/">Go to the front page</a>
        </div>
      </div>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <Shell />, errorElement: <Broken />, hydrateFallbackElement: <PageBones />,
    children: [
      { path: '/', element: <Home /> },
      page('/v/:id', () => import('./pages/Watch.jsx')),
      page('/a/:handle', () => import('./pages/Artist.jsx')),
      page('/search', () => import('./pages/Search.jsx')),
      page('/arena', () => import('./pages/Arena.jsx')),
      page('/arena/c/:id', () => import('./pages/Contest.jsx')),
      page('/signup', () => import('./pages/SignUp.jsx')),
      page('/login', () => import('./pages/LogIn.jsx')),
      page('/forgot', () => import('./pages/Forgot.jsx')),
      page('/reset', () => import('./pages/Reset.jsx')),
      page('/studio/*', () => import('./pages/Studio.jsx')),
      page('/admin/*', () => import('./pages/Admin.jsx')),
      page('/numbers', () => import('./pages/Numbers.jsx')),
      page('/rules', () => import('./pages/Rules.jsx')),
      page('/report', () => import('./pages/Report.jsx')),
      page('/about', () => import('./pages/About.jsx')),
      page('/terms', () => import('./pages/Terms.jsx')),
      page('/privacy', () => import('./pages/Privacy.jsx')),
      { path: '*', element: <NotFound /> },
    ],
  },
  { ...page('/arena/play/:videoId', () => import('./pages/Play.jsx')), errorElement: <Broken />, hydrateFallbackElement: <PageBones /> },
]);

function NotFound() {
  useEffect(() => { document.title = 'Page not found | BlazeTV'; }, []);
  return <Missing />;
}
