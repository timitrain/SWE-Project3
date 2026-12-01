import { api, ApiError } from '../api-client';

/**
 * Typed client for the public consumer routes (feature 003). Every call is a POST with a JSON body, so the
 * visitor's location and search words are never in a URL (FR-010). These types mirror
 * `specs/003-consumer-search-compare/contracts/openapi.yaml`; there is no business rule in this file.
 */
export interface TypedAddress {
  line1: string;
  city: string;
  state: string;
  postalCode: string;
}

export type OriginBody = { kind: 'coords'; lat: number; lng: number } | { kind: 'address'; address: TypedAddress };

export interface ResultLineData {
  catalogId: string;
  medicine: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  prescriptionOnly: boolean;
  prescriptionLabel: 'Prescription only' | 'Available without a prescription';
  stockStatus: 'In stock';
  price: string;
}

export interface PharmacyFieldsData {
  pharmacyId: string;
  name: string;
  address: TypedAddress;
  phone: string;
  contactEmail: string | null;
  distanceMiles: number | null;
  distanceText: string | null;
  verifiedBadge: 'Verified pharmacy';
  accessibility: { state: 'yes' | 'no' | null; text: 'Wheelchair accessible' | 'Not wheelchair accessible' | null };
  lastUpdated: string | null;
  stale: boolean;
  freshnessText: string;
}

export interface PharmacyGroupData extends PharmacyFieldsData {
  lines: ResultLineData[];
}

export interface SearchResponseData {
  outcome: 'results' | 'no_product_match' | 'none_in_stock' | 'none_accessible';
  message: string | null;
  origin: { lat: number; lng: number } | null;
  distanceAvailable: boolean;
  notices: string[];
  filter: { accessibleOnly: boolean; hiddenUnknownAccessibility: number };
  medicines: string[];
  page: number;
  pageSize: number;
  pageCount: number;
  totalPharmacies: number;
  pharmacies: PharmacyGroupData[];
}

export interface CompareItemData extends PharmacyFieldsData {
  line: ResultLineData;
}

export interface CompareResponseData {
  medicine: string;
  items: CompareItemData[];
}

export interface DetailsResponseData {
  pharmacy: PharmacyFieldsData;
  lines: ResultLineData[];
}

export type TravelMode = 'driving' | 'walking' | 'transit';

export interface DirectionsResponseData {
  outcome: 'route' | 'service_unavailable' | 'mode_unavailable';
  mode: TravelMode;
  url: string | null;
  address: TypedAddress;
  message: string | null;
}

export const searchPublic = (body: { term: string; origin?: OriginBody; accessibleOnly?: boolean; page?: number }) =>
  api<SearchResponseData>('/api/public/search', { method: 'POST', json: body });

export const comparePublic = (body: { items: Array<{ pharmacyId: string; catalogId: string }>; origin?: { kind: 'coords'; lat: number; lng: number }; purpose: 'select' | 'view' }) =>
  api<CompareResponseData>('/api/public/compare', { method: 'POST', json: body });

export const detailsPublic = (pharmacyId: string, body: { term: string; origin?: OriginBody }) =>
  api<DetailsResponseData>(`/api/public/pharmacies/${encodeURIComponent(pharmacyId)}`, { method: 'POST', json: body });

export const directionsPublic = (body: { pharmacyId: string; origin: OriginBody; mode?: TravelMode }) =>
  api<DirectionsResponseData>('/api/public/directions', { method: 'POST', json: body });

/** A plain-language description of a failed call, with what kind of failure it was. */
export function describeError(e: unknown): { message: string; offline: boolean; rateLimited: boolean } {
  if (e instanceof ApiError) {
    if (e.status === 0) return { message: 'You appear to be offline. Search again when your connection is back.', offline: true, rateLimited: false };
    if (e.code === 'rate_limited') {
      const wait = e.retryAfterSeconds ? ` Try again in about ${e.retryAfterSeconds} second${e.retryAfterSeconds === 1 ? '' : 's'}.` : '';
      return { message: `You have searched a lot in a short time.${wait}`, offline: false, rateLimited: true };
    }
    return { message: e.message, offline: false, rateLimited: false };
  }
  return { message: 'Something went wrong. Please try again.', offline: false, rateLimited: false };
}
