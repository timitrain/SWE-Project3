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
  | 'origin_required'
  | 'address_not_found'
  | 'compare_too_few'
  | 'compare_too_many'
  | 'compare_different_medicine'
  | 'compare_duplicate'
  | 'compare_item_unavailable'
  | 'pharmacy_unavailable'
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
/** Consumer search (feature 003): plain-language refusals the visitor can act on. */
export const originRequired = () =>
  new AppError('origin_required', 'Allow your current location or type an address so we can find pharmacies near you.');
export const addressNotFound = () =>
  new AppError('address_not_found', 'We could not find that address. Check it and type it again, or use your current location.');
export const compareTooFew = () => new AppError('compare_too_few', 'Select at least two results to compare.');
export const compareTooMany = (max: number) => new AppError('compare_too_many', `You can compare at most ${max} results at once. Remove one first.`);
export const compareDifferentMedicine = () =>
  new AppError('compare_different_medicine', 'Only results for the same medicine can be compared together. Your selection was not changed.');
export const compareDuplicate = () => new AppError('compare_duplicate', 'That result is already selected.');
export const compareItemUnavailable = () =>
  new AppError('compare_item_unavailable', 'One of the selected results is no longer available. Search again to see the latest results.');
/** Same body whether the pharmacy is not verified or does not exist, so the two cannot be told apart. */
export const pharmacyUnavailable = () => new AppError('pharmacy_unavailable', 'That pharmacy is no longer available.');
export const rateLimited = (retryAfterSeconds: number) =>
  new AppError('rate_limited', 'Too many attempts. Please wait and try again.', { retryAfterSeconds });
