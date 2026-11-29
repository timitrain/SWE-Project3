import type { z } from 'zod';
import type { registrationFieldsSchema } from '@/shared/schemas/pharmacy';

export const DOCUMENT_FIELD_NAME = 'licenseDocument';
export type RegistrationFields = z.infer<typeof registrationFieldsSchema>;
