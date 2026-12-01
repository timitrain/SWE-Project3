import Link from 'next/link';

export default function HomePage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">Find a pharmacy you can trust</h1>
      <p className="mb-6">
        Pharmafind lists pharmacies that have been checked and verified. Pharmacy staff can register their pharmacy, and administrators
        verify it before it is shown to the public.
      </p>
      <ul className="grid list-none gap-4 p-0 sm:grid-cols-3">
        <li className="pf-card">
          <h2 className="mb-1 text-lg font-bold">For the public</h2>
          <p className="mb-3">Search for a medicine near you and see which verified pharmacies have it in stock. No account needed.</p>
          <Link href="/pharmacies" className="pf-btn">
            Find medicine
          </Link>
        </li>
        <li className="pf-card">
          <h2 className="mb-1 text-lg font-bold">For pharmacy staff</h2>
          <p className="mb-3">Create an account, register your pharmacy and follow its status.</p>
          <Link href="/portal/login" className="pf-btn">
            Staff log in
          </Link>{' '}
          <Link href="/portal/signup" className="pf-btn pf-btn-secondary">
            Create account
          </Link>
        </li>
        <li className="pf-card">
          <h2 className="mb-1 text-lg font-bold">For administrators</h2>
          <p className="mb-3">Review registrations and decide whether to verify them.</p>
          <Link href="/admin/login" className="pf-btn">
            Administrator log in
          </Link>
        </li>
      </ul>
      <p className="mt-6">
        Demo: <Link href="/demo">demo controls</Link> · <Link href="/demo/mailbox">demo mailbox</Link>
      </p>
    </>
  );
}
