import { validationError } from '@/shared/errors';
import { registrationFieldsSchema } from '@/shared/schemas/pharmacy';
import { DOCUMENT_FIELD_NAME, type RegistrationFields } from './pharmacy-form-types';
import { formString, issuesToFields, readForm } from './validate';

/**
 * Parses the multipart registration/resubmission form (plan T076): text fields (the address arrives as a
 * JSON string) plus the license document. All problems are reported together, per field.
 */
export async function parseRegistrationForm(req: Request): Promise<{ fields: RegistrationFields; file: File }> {
  const form = await readForm(req);
  const problems: Record<string, string> = {};

  let address: unknown;
  const rawAddress = formString(form, 'address');
  if (rawAddress) {
    try {
      address = JSON.parse(rawAddress);
    } catch {
      problems.address = 'The address could not be read.';
    }
  }

  const parsed = registrationFieldsSchema.safeParse({
    name: formString(form, 'name'),
    phone: formString(form, 'phone'),
    contactEmail: formString(form, 'contactEmail'),
    address,
    licenseNumber: formString(form, 'licenseNumber'),
    accessibility: formString(form, 'accessibility'),
  });
  if (!parsed.success) Object.assign(problems, issuesToFields(parsed.error.issues as never), problems);

  const file = form.get(DOCUMENT_FIELD_NAME);
  if (!(file instanceof File)) problems[DOCUMENT_FIELD_NAME] = 'Choose your license document (PDF, JPG or PNG).';

  if (Object.keys(problems).length > 0 || !parsed.success || !(file instanceof File)) {
    throw validationError('Some details are not valid. Check the highlighted fields.', problems);
  }
  return { fields: parsed.data, file };
}
