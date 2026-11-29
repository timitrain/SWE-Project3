/** Persistent pharmacist notice (constitution Principle VIII; plan T044). Shown in the root layout on every page. */
export function Disclaimer() {
  return (
    <aside aria-label="Important notice" className="pf-notice" data-testid="disclaimer">
      <p className="m-0">
        <strong>Important:</strong> Pharmafind shows what pharmacies report. It is not medical advice. Information may not reflect the
        current stock, and prices are listed retail prices that may not reflect insurance or discounts. Always consult a pharmacist or
        healthcare professional about your medicine.
      </p>
    </aside>
  );
}
