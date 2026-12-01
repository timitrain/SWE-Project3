/** Layer rules from research R-01. Paths are relative to pharmafind-app/. */
const L1 = '^src/(presentation|app/(?!api/))';
const API = '^src/app/api/';
const INTERFACE = '^src/interface/';
const LOGIC = '^src/logic/';
const DATA = '^src/data/';
const SHARED = '^src/shared/';
const COMPOSITION = '^src/composition/';

module.exports = {
  forbidden: [
    {
      name: 'l1-only-presentation-and-shared',
      comment: 'L1 reaches the backend only over HTTP: no imports of interface, logic, data, composition or api handlers.',
      severity: 'error',
      from: { path: L1 },
      to: { path: [INTERFACE, LOGIC, DATA, COMPOSITION, API] },
    },
    {
      name: 'interface-no-data-except-account-ports',
      comment: 'L2 may use data/db ports for accounts and security codes only (and shared types).',
      severity: 'error',
      from: { path: INTERFACE },
      to: {
        path: DATA,
        pathNot: ['^src/data/db/ports\\.ts$', '^src/data/db/entities\\.ts$'],
      },
    },
    {
      name: 'interface-no-upward',
      severity: 'error',
      from: { path: INTERFACE },
      to: { path: [L1, API, COMPOSITION] },
    },
    {
      name: 'logic-only-data-ports-and-shared',
      comment: 'L3 depends on L4 ports and entities, never on implementations; never upward.',
      severity: 'error',
      from: { path: LOGIC },
      to: {
        path: [INTERFACE, API, L1, COMPOSITION, '^src/data/db/memory/', '^src/data/storage/memory-storage', '^src/data/adapters/[^/]+/mock', '^src/data/db/seed'],
      },
    },
    {
      name: 'data-only-shared',
      comment: 'L4 imports only shared (and itself).',
      severity: 'error',
      from: { path: DATA },
      to: { path: [INTERFACE, LOGIC, API, L1, COMPOSITION] },
    },
    {
      name: 'shared-imports-nothing-above',
      severity: 'error',
      from: { path: SHARED },
      to: { path: [INTERFACE, LOGIC, DATA, API, L1, COMPOSITION] },
    },
    {
      name: 'csv-reader-only-in-feed-import',
      comment: 'Feed Import is the single entry for CSV and feed data: only logic/feed-import imports the CSV reader.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/logic/feed-import/' },
      to: { path: '^src/logic/feed-import/csv-format\\.ts$' },
    },
    {
      name: 'geo-only-in-search-and-listings',
      comment: 'Distance helpers are used only by consumer search and listing code.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/logic/search/', '^src/logic/listings/'] },
      to: { path: '^src/logic/search/geo\\.ts$' },
    },
    {
      name: 'composition-only-from-routes',
      comment: 'Composition is imported only by route handlers (and tests).',
      severity: 'error',
      from: { path: '^src/', pathNot: [API, COMPOSITION] },
      to: { path: COMPOSITION },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
