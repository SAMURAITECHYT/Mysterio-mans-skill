import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccessForm } from './access-form';

export const metadata: Metadata = { title: 'Unlock ContentSkills' };

export default function AccessPage() {
  return (
    <Suspense>
      <AccessForm />
    </Suspense>
  );
}
