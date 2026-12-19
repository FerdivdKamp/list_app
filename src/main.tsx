import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { Workspace } from './app/Workspace';
import { useInstall } from './app/Pwa';
import { Brand } from './components/Brand';
import { authService } from './data/firebase';
import { SignIn } from './features/auth/SignIn';
import './styles/app.css';

function App() {
  const [user, setUser] = useState<User | null>();
  const install = useInstall();
  useEffect(() => authService.observe(setUser), []);
  if (user === undefined) return <main className="signin-layout"><div role="status"><Brand /><p>Opening Todo…</p></div></main>;
  return user ? <Workspace key={user.uid} user={user} install={install} /> : <SignIn />;
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>);
