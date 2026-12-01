/** Typed application errors (plan T015); L2 maps them to HTTP statuses. */
export type ErrorCode =
  | 'validation'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'email_taken'
  | 'bad_code'
  | 'email_not_sent'
  | 'unsupported_media'
  | 'no_pharmacy'
  | 'import_failed'
  | 'catalog_unknown'
  | 'product_discontinued'
  | 'internal';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly fields?: Record<string, string>;
  readonly retryAfterSeconds?: number;

  constructor(code: ErrorCode, message: string, opts: { fields?: Record<string, string>; retryAfterSeconds?: number } = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.fields = opts.fields;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

export const validationError = (message: string, fields?: Record<string, string>) =>
  new AppError('validation', message, { fields });
export const unauthenticated = (message = 'Please log in.') => new AppError('unauthenticated', message);
export const forbidden = (message = 'You do not have permission to do that.') => new AppError('forbidden', message);
export const notFound = (message = 'Not found.') => new AppError('not_found', message);
export const conflict = (message: string) => new AppError('conflict', message);
export const noPharmacy = () => new AppError('no_pharmacy', 'Register your pharmacy first.');
export const importFailed = () =>
  new AppError('import_failed', 'Something went wrong while saving your file. Nothing was changed. You can upload the file again.');
export const catalogUnknown = () => new AppError('catalog_unknown', 'That product is not in the Pharmafind catalog.');
export const productDiscontinued = () =>
  new AppError('product_discontinued', 'That product is discontinued and can no longer be listed or changed.');
export const rateLimited = (retryAfterSeconds: number) =>
  new AppError('rate_limited', 'Too many attempts. Please wait and try again.', { retryAfterSeconds });
