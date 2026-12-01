/**
 * Demo seed constants for feature 002 (data-model.md "Seed data (demo)"). Pure data: which catalog
 * products each seeded pharmacy lists, how old their last update is, and the seeded feed settings.
 * Prices are integer cents. Catalog IDs come from reference version 1.
 */
export type SeedOwner = 'verifiedStaff' | 'verifiedStaff2' | 'pendingStaff';

export interface SeedListing {
  catalogId: string;
  stock: number;
  priceCents: number;
}

export const SEED_LISTINGS: Record<SeedOwner, SeedListing[]> = {
  verifiedStaff: [
    { catalogId: 'PF-000101', stock: 40, priceCents: 499 },
    { catalogId: 'PF-000102', stock: 12, priceCents: 799 },
    { catalogId: 'PF-000104', stock: 0, priceCents: 350 },
    { catalogId: 'PF-000107', stock: 18, priceCents: 625 },
    { catalogId: 'PF-000111', stock: 7, priceCents: 999 },
    { catalogId: 'PF-000201', stock: 30, priceCents: 1400 },
    { catalogId: 'PF-000205', stock: 22, priceCents: 1175 },
    { catalogId: 'PF-000208', stock: 5, priceCents: 1010 },
  ],
  verifiedStaff2: [
    { catalogId: 'PF-000101', stock: 15, priceCents: 529 },
    { catalogId: 'PF-000103', stock: 9, priceCents: 899 },
    { catalogId: 'PF-000105', stock: 33, priceCents: 649 },
    { catalogId: 'PF-000108', stock: 0, priceCents: 1099 },
    { catalogId: 'PF-000113', stock: 14, priceCents: 575 },
    { catalogId: 'PF-000115', stock: 20, priceCents: 850 },
    { catalogId: 'PF-000117', stock: 60, priceCents: 1250 },
    { catalogId: 'PF-000202', stock: 11, priceCents: 1999 },
    { catalogId: 'PF-000206', stock: 8, priceCents: 1225 },
    { catalogId: 'PF-000210', stock: 3, priceCents: 1599 },
  ],
  pendingStaff: [
    { catalogId: 'PF-000104', stock: 10, priceCents: 375 },
    { catalogId: 'PF-000119', stock: 6, priceCents: 899 },
    { catalogId: 'PF-000120', stock: 25, priceCents: 799 },
  ],
};

/** Age in hours of each seeded pharmacy's last counting update (a manual save). */
export const SEED_LAST_UPDATE_HOURS_AGO: Partial<Record<SeedOwner, number>> = {
  verifiedStaff: 2,
  verifiedStaff2: 30,
};

export const SEED_FEEDS: Partial<Record<SeedOwner, { address: string; intervalMinutes: number }>> = {
  verifiedStaff2: { address: 'https://pos.demo/feeds/lakeside', intervalMinutes: 60 },
};
