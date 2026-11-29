import type { Metadata } from 'next';
import { siteUrl } from '@/lib/site';
const description = 'Have an idea worth spreading? Apply to speak at TEDxGUC.';
export const metadata: Metadata = { title: 'Speak at TEDxGUC', description, ...(siteUrl('/speak') ? { alternates: { canonical: siteUrl('/speak') } } : {}), openGraph: { title: 'Speak at TEDxGUC', description }, twitter: { title: 'Speak at TEDxGUC', description } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
