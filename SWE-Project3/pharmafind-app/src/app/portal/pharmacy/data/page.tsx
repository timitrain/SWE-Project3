import type { Metadata } from 'next';
import { DataNav } from '@/presentation/components/DataNav';
import { DashboardScreen } from '@/presentation/forms/Dashboard';

export const metadata: Metadata = { title: 'Data dashboard' };

export default function DataDashboardPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Data dashboard</h1>
      <DataNav />
      <DashboardScreen />
    </>
  );
}
