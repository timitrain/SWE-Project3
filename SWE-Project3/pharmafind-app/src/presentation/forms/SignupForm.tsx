'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { credentialsSchema, PASSWORD_RULE_TEXT } from '@/shared/schemas/credentials';
import { api } from '../api-client';
import { ErrorSummary } from '../components/ErrorSummary';
import { TextField } from '../components/FormField';
import { useApiForm } from '../useApiForm';

export function SignupForm() {
  const router = useRouter();
  const form = useApiForm();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailFailed, setEmailFailed] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEmailFailed(false);
    const data = form.validate(credentialsSchema, { email, password });
    if (!data) return;
    await form.run(async () => {
      try {
        await api('/api/auth/signup', { method: 'POST', json: { email: data.email, password } });
      } catch (err) {
        if ((err as { code?: string }).code === 'email_not_sent') setEmailFailed(true);
        throw err;
      }
      router.push(`/portal/confirm-email?email=${encodeURIComponent(data.email)}`);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-describedby="signup-intro">
      <p id="signup-intro" className="mb-4">
        Create an account for your pharmacy. We will email you a 6-digit code to confirm your email address.
      </p>
      <ErrorSummary items={form.summary} />
      {emailFailed ? (
        <p className="mb-4">
          Your account was created, but the email could not be sent. <Link href={`/portal/confirm-email?email=${encodeURIComponent(email.trim().toLowerCase())}`}>Request a new code</Link>.
        </p>
      ) : null}
      <TextField id="email" label="Email address" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} error={form.fields.email} />
      <TextField
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        hint={PASSWORD_RULE_TEXT}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={form.fields.password}
      />
      <button type="submit" className="pf-btn" disabled={form.busy}>
        {form.busy ? 'Creating account…' : 'Create account'}
      </button>
      <p className="mt-4">
        Already have an account? <Link href="/portal/login">Log in</Link>
      </p>
    </form>
  );
}
