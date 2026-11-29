'use client';

import Link from 'next/link';
import { useState } from 'react';
import { emailCodeSchema } from '@/shared/schemas/credentials';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { useApiForm } from '../useApiForm';

export function ConfirmEmailForm({ initialEmail }: { initialEmail: string }) {
  const form = useApiForm();
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [done, setDone] = useState(false);
  const [resent, setResent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResent(false);
    const data = form.validate(emailCodeSchema, { email, code });
    if (!data) return;
    await form.run(async () => {
      await api('/api/auth/confirm-email', { method: 'POST', json: data });
      setDone(true);
    });
  }

  async function resend() {
    setResent(false);
    await form.run(async () => {
      await api('/api/auth/resend-code', { method: 'POST', json: { email, purpose: 'confirm_email' } });
      setResent(true);
    });
  }

  if (done) {
    return (
      <>
        <Notice tone="success">Your email is confirmed.</Notice>
        <p className="mt-4">
          <Link href="/portal/login" className="pf-btn">
            Continue to log in
          </Link>
        </p>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="mb-4">Enter the 6-digit code we emailed to you. The code is valid for 15 minutes.</p>
      <ErrorSummary items={form.summary} />
      {resent ? <Notice tone="success">If your account needs confirming, a new code is on its way.</Notice> : null}
      <TextField id="email" label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.email} />
      <TextField
        id="code"
        label="6-digit code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={12}
        required
        value={code}
        onChange={(e) => setCode(e.target.value)}
        error={form.fields.code}
      />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="pf-btn" disabled={form.busy}>
          {form.busy ? 'Checking…' : 'Confirm email'}
        </button>
        <button type="button" className="pf-btn pf-btn-secondary" onClick={resend} disabled={form.busy || email.trim() === ''}>
          Send a new code
        </button>
      </div>
    </form>
  );
}
