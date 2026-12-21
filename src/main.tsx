import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { Workspace } from './app/Workspace';
import { useInstall } from './app/Pwa';
import { Brand } from './components/Brand';
import { authService } from './data/firebase';
import { AccessGate } from './features/auth/AccessGate';
import { AccessReview } from './features/auth/AccessReview';
import { SignIn } from './features/auth/SignIn';
import './styles/app.css';

function App() {
  const [user, setUser] = useState<User | null>();
  const install = useInstall();
  const { pathname } = useLocation();
  useEffect(() => authService.observe(setUser), []);
  if (user === undefined) return <main className="signin-layout"><div role="status"><Brand /><p>Opening Todo…</p></div></main>;
  if (!user) return <SignIn />;
  if (pathname === '/access-requests') return <AccessReview key={user.uid} uid={user.uid} />;
  return <AccessGate key={user.uid} user={user}><Workspace user={user} install={install} /></AccessGate>;
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>);
