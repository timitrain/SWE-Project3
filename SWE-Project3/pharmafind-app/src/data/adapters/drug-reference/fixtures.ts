import type { ReferenceProduct } from './port';

/**
 * Mock drug-reference data in three versions (research R-04). Already in Pharmafind's standard format
 * and catalog IDs. `generalInfo` is neutral product information, never dosing or clinical advice.
 * v2 adds products, changes one presentation and one Rx flag, and removes some; v3 removes more.
 */
const p = (
  n: number,
  brandName: string,
  genericName: string,
  dosageForm: string,
  strength: string,
  packSize: string,
  prescriptionOnly: boolean,
  generalInfo: string,
): ReferenceProduct => ({
  catalogId: `PF-${String(n).padStart(6, '0')}`,
  brandName,
  genericName,
  dosageForm,
  strength,
  packSize,
  prescriptionOnly,
  generalInfo,
});

const INFO_OTC = 'Over-the-counter product. Read the label and ask a pharmacist if you have questions.';
const INFO_RX = 'Prescription-only product. Dispensed only with a valid prescription; ask a pharmacist or your prescriber.';

export const REFERENCE_V1: ReferenceProduct[] = [
  p(101, 'Painease', 'ibuprofen', 'tablet', '200 mg', '24 tablets', false, INFO_OTC),
  p(102, 'Painease', 'ibuprofen', 'tablet', '400 mg', '24 tablets', false, INFO_OTC),
  p(103, 'Painease Extra', 'ibuprofen', 'capsule', '400 mg', '20 capsules', false, INFO_OTC),
  p(104, 'Calmol', 'paracetamol', 'tablet', '500 mg', '16 tablets', false, INFO_OTC),
  p(105, 'Calmol', 'paracetamol', 'tablet', '500 mg', '32 tablets', false, INFO_OTC),
  p(106, 'Calmol Junior', 'paracetamol', 'oral suspension', '120 mg/5 mL', '100 mL bottle', false, INFO_OTC),
  p(107, 'Allerclear', 'cetirizine', 'tablet', '10 mg', '14 tablets', false, INFO_OTC),
  p(108, 'Allerclear', 'cetirizine', 'tablet', '10 mg', '30 tablets', false, INFO_OTC),
  p(109, 'Allerclear Kids', 'cetirizine', 'oral solution', '5 mg/5 mL', '75 mL bottle', false, INFO_OTC),
  p(110, 'Cetirex', 'cetirizine', 'tablet', '10 mg', '30 tablets', false, INFO_OTC),
  p(111, 'Gastrosoothe', 'omeprazole', 'capsule', '20 mg', '14 capsules', false, INFO_OTC),
  p(112, 'Gastrosoothe', 'omeprazole', 'capsule', '40 mg', '28 capsules', true, INFO_RX),
  p(113, 'Acidoff', 'famotidine', 'tablet', '10 mg', '30 tablets', false, INFO_OTC),
  p(114, 'Acidoff Max', 'famotidine', 'tablet', '20 mg', '30 tablets', false, INFO_OTC),
  p(115, 'Coughease', 'dextromethorphan', 'syrup', '15 mg/5 mL', '120 mL bottle', false, INFO_OTC),
  p(116, 'Coughease Night', 'dextromethorphan', 'syrup', '15 mg/5 mL', '240 mL bottle', false, INFO_OTC),
  p(117, 'Vitaboost D', 'cholecalciferol', 'softgel', '1000 IU', '90 softgels', false, INFO_OTC),
  p(118, 'Vitaboost D', 'cholecalciferol', 'softgel', '2000 IU', '90 softgels', false, INFO_OTC),
  p(119, 'Ironwell', 'ferrous sulfate', 'tablet', '325 mg', '100 tablets', false, INFO_OTC),
  p(120, 'Hydrasalt', 'oral rehydration salts', 'powder', '4.1 g', '10 sachets', false, INFO_OTC),
  p(201, 'Cardiostat', 'atorvastatin', 'tablet', '10 mg', '30 tablets', true, INFO_RX),
  p(202, 'Cardiostat', 'atorvastatin', 'tablet', '40 mg', '30 tablets', true, INFO_RX),
  p(203, 'Cardiostat', 'atorvastatin', 'tablet', '40 mg', '90 tablets', true, INFO_RX),
  p(204, 'Lipitrol', 'simvastatin', 'tablet', '20 mg', '30 tablets', true, INFO_RX),
  p(205, 'Pressurex', 'lisinopril', 'tablet', '10 mg', '30 tablets', true, INFO_RX),
  p(206, 'Pressurex', 'lisinopril', 'tablet', '20 mg', '30 tablets', true, INFO_RX),
  p(207, 'Pressurex Plus', 'lisinopril and hydrochlorothiazide', 'tablet', '20 mg/12.5 mg', '30 tablets', true, INFO_RX),
  p(208, 'Glucotrol Lite', 'metformin', 'tablet', '500 mg', '60 tablets', true, INFO_RX),
  p(209, 'Glucotrol Lite', 'metformin', 'tablet', '850 mg', '60 tablets', true, INFO_RX),
  p(210, 'Glucotrol XR', 'metformin', 'extended-release tablet', '500 mg', '60 tablets', true, INFO_RX),
  p(211, 'Thyrolev', 'levothyroxine', 'tablet', '50 mcg', '90 tablets', true, INFO_RX),
  p(212, 'Thyrolev', 'levothyroxine', 'tablet', '75 mcg', '90 tablets', true, INFO_RX),
  p(213, 'Breathewell', 'salbutamol', 'inhaler', '100 mcg/dose', '200 doses', true, INFO_RX),
  p(214, 'Amoxiclear', 'amoxicillin', 'capsule', '500 mg', '21 capsules', true, INFO_RX),
  p(215, 'Amoxiclear', 'amoxicillin', 'oral suspension', '250 mg/5 mL', '100 mL bottle', true, INFO_RX),
  p(216, 'Sleepwell', 'melatonin', 'tablet', '3 mg', '60 tablets', false, INFO_OTC),
  p(217, 'Eyemoist', 'carboxymethylcellulose', 'eye drops', '0.5 %', '10 mL bottle', false, INFO_OTC),
  p(218, 'Dermacalm', 'hydrocortisone', 'cream', '1 %', '30 g tube', false, INFO_OTC),
  p(219, 'Dermacalm Rx', 'hydrocortisone', 'cream', '2.5 %', '30 g tube', true, INFO_RX),
  p(220, 'Nasalfree', 'oxymetazoline', 'nasal spray', '0.05 %', '15 mL bottle', false, INFO_OTC),
];

/** v2: three new products, a changed presentation (PF-000106), a changed Rx flag (PF-000112), three removed. */
export const REFERENCE_V2: ReferenceProduct[] = [
  ...REFERENCE_V1.filter((x) => !['PF-000110', 'PF-000204', 'PF-000220'].includes(x.catalogId)).map((x) =>
    x.catalogId === 'PF-000106'
      ? { ...x, packSize: '150 mL bottle' }
      : x.catalogId === 'PF-000112'
        ? { ...x, prescriptionOnly: false, generalInfo: INFO_OTC }
        : x,
  ),
  p(121, 'Painease Rapid', 'ibuprofen', 'liquid capsule', '200 mg', '20 capsules', false, INFO_OTC),
  p(221, 'Cardiostat', 'rosuvastatin', 'tablet', '10 mg', '30 tablets', true, INFO_RX),
  p(222, 'Pressurex', 'amlodipine', 'tablet', '5 mg', '30 tablets', true, INFO_RX),
];

/** v3: v2 with five more products removed. */
export const REFERENCE_V3: ReferenceProduct[] = REFERENCE_V2.filter(
  (x) => !['PF-000101', 'PF-000115', 'PF-000203', 'PF-000209', 'PF-000216'].includes(x.catalogId),
);

export const REFERENCE_VERSIONS: Record<1 | 2 | 3, ReferenceProduct[]> = { 1: REFERENCE_V1, 2: REFERENCE_V2, 3: REFERENCE_V3 };
export type ReferenceVersion = 1 | 2 | 3;
