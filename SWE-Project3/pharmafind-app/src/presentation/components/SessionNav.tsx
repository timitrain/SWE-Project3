'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, getSession, type SessionInfo } from '../api-client';

/** Navigation that adapts to the session (reads /api/auth/session over HTTP; L1 never touches the backend directly). */
export function SessionNav() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    getSession()
      .then((s) => !cancelled && setSession(s))
      .catch(() => !cancelled && setSession({ role: 'anonymous' }));
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      setSession({ role: 'anonymous' });
      router.push('/');
      router.refresh();
    }
  }

  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Link href="/pharmacies">Verified pharmacies</Link>
      {session?.role === 'admin' ? (
        <Link href="/admin/requests">Review requests</Link>
      ) : session?.role === 'staff' ? (
        <>
          <Link href="/portal/pharmacy">My pharmacy</Link>
          <Link href="/portal/pharmacy/data">Data</Link>
        </>
      ) : (
        <>
          <Link href="/portal/login">Pharmacy staff log in</Link>
          <Link href="/admin/login">Administrator log in</Link>
        </>
      )}
      {session && session.role !== 'anonymous' ? (
        <button type="button" className="pf-btn pf-btn-secondary" onClick={logout}>
          Log out ({session.role === 'admin' ? 'administrator' : 'pharmacy staff'})
        </button>
      ) : null}
    </nav>
  );
}
