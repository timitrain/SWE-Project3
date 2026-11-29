'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PASSWORD_RULE_TEXT, resetConfirmSchema } from '@/shared/schemas/credentials';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { Notice } from '../components/StatusText';
import { useApiForm } from '../useApiForm';

export function ResetPasswordForm({ initialEmail }: { initialEmail: string }) {
  const form = useApiForm();
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const data = form.validate(resetConfirmSchema, { email, code, newPassword });
    if (!data) return;
    await form.run(async () => {
      await api('/api/auth/password-reset/confirm', { method: 'POST', json: { email: data.email, code: data.code, newPassword } });
      setDone(true);
    });
  }

  if (done) {
    return (
      <>
        <Notice tone="success">Your password was changed. Any other sessions were logged out.</Notice>
        <p className="mt-4">
          <Link href="/portal/login" className="pf-btn">
            Log in
          </Link>
        </p>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <ErrorSummary items={form.summary} />
      <TextField id="email" label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.email} />
      <TextField id="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={12} required value={code} onChange={(e) => setCode(e.target.value)} error={form.fields.code} />
      <TextField id="newPassword" label="New password" type="password" autoComplete="new-password" required hint={PASSWORD_RULE_TEXT} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} error={form.fields.newPassword} />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Saving…' : 'Set new password'}
      </button>
    </form>
  );
}
