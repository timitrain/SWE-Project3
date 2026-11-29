/**
 * Status shown as words first (plan T044, constitution Principle VII): the status is never conveyed by
 * colour, icon or position alone. The tone only adds a border/background; the text always carries the meaning.
 */
export type Tone = 'neutral' | 'success' | 'warning' | 'error';

const toneClass: Record<Tone, string> = {
  neutral: 'pf-notice',
  success: 'pf-notice pf-notice-success',
  warning: 'pf-notice pf-notice-warning',
  error: 'pf-notice pf-notice-error',
};

export function StatusText({ label, value, tone = 'neutral', children, testId }: { label: string; value: string; tone?: Tone; children?: React.ReactNode; testId?: string }) {
  return (
    <div className={toneClass[tone]} data-testid={testId}>
      <p className="m-0">
        <span className="font-semibold">{label}: </span>
        <strong>{value}</strong>
      </p>
      {children ? <div className="mt-1">{children}</div> : null}
    </div>
  );
}

export function Notice({ tone = 'neutral', children, testId }: { tone?: Tone; children: React.ReactNode; testId?: string }) {
  const prefix = tone === 'error' ? 'Error: ' : tone === 'success' ? 'Success: ' : tone === 'warning' ? 'Please note: ' : '';
  return (
    <div className={toneClass[tone]} data-testid={testId} role={tone === 'error' ? 'alert' : 'status'}>
      {prefix ? <strong>{prefix}</strong> : null}
      {children}
    </div>
  );
}
