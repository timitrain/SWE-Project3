'use client';

import Link from 'next/link';
import { useState } from 'react';
import { resetRequestSchema } from '@/shared/schemas/credentials';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { useApiForm } from '../useApiForm';

export function ForgotPasswordForm() {
  const form = useApiForm();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = form.validate(resetRequestSchema, { email });
    if (!data) return;
    await form.run(async () => {
      await api('/api/auth/password-reset/request', { method: 'POST', json: data });
      setSentTo(data.email);
    });
  }

  if (sentTo) {
    return (
      <>
        <Notice tone="success">If an account exists for that email, we sent a 6-digit code. It is valid for 15 minutes.</Notice>
        <p className="mt-4">
          <Link href={`/portal/reset-password?email=${encodeURIComponent(sentTo)}`} className="pf-btn">
            Enter the code
          </Link>
        </p>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="mb-4">Enter your email address and we will send you a code to set a new password.</p>
      <ErrorSummary items={form.summary} />
      <TextField id="email" label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.email} />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Sending…' : 'Send code'}
      </button>
    </form>
  );
}
