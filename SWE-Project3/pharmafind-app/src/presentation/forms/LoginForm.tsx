'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { loginSchema } from '@/shared/schemas/credentials';
import { api, ApiError } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { useApiForm } from '../useApiForm';

export function LoginForm({ audience }: { audience: 'staff' | 'admin' }) {
  const router = useRouter();
  const form = useApiForm();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = form.validate(loginSchema, { email, password });
    if (!data) return;
    await form.run(async () => {
      const res = await api<{ role: 'staff' | 'admin' }>('/api/auth/login', { method: 'POST', json: { email: data.email, password } });
      if (audience === 'admin' && res.role !== 'admin') {
        await api('/api/auth/logout', { method: 'POST' });
        throw new ApiError(401, 'unauthenticated', 'The email or password is not correct.');
      }
      router.push(res.role === 'admin' ? '/admin/requests' : '/portal/pharmacy');
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary items={form.summary} />
      <TextField id="email" label="Email address" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.email} />
      <TextField id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} error={form.fields.password} />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Logging in…' : 'Log in'}
      </button>
      <p className="mt-4">
        <Link href="/portal/forgot-password">Forgot your password?</Link>
        {audience === 'staff' ? (
          <>
            {' '}
            · <Link href="/portal/signup">Create an account</Link>
          </>
        ) : null}
      </p>
    </form>
  );
}
