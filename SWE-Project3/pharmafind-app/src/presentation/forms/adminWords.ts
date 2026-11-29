/** Words for statuses and kinds on admin screens (state is always stated in text). */
export const KIND_WORDS: Record<string, string> = {
  registration: 'New registration',
  resubmission: 'Resubmission after rejection',
  profile_change: 'Contact details change',
  accessibility_change: 'Wheelchair accessibility change',
};

export const STATUS_WORDS: Record<string, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const ACCESSIBILITY_WORDS: Record<string, string> = { yes: 'Yes', no: 'No', unknown: 'Unknown' };

export const REGISTRY_WORDS: Record<string, string> = {
  found: 'License found in the registry',
  not_found: 'License not found in the registry',
  unavailable: 'Registry result unavailable (the registry could not be reached)',
};

export const LOCATION_WORDS: Record<string, string> = {
  confirmed: 'Address confirmed',
  not_yet_confirmed: 'Address not yet confirmed (the address service was unavailable)',
  no_match: 'Address not found by the address service',
};
