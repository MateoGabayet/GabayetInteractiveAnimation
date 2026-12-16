import { redirect } from 'next/navigation';

export default async function Home({ searchParams }: { searchParams: Promise<{ code?: string; error?: string }> }) {
    const params = await searchParams;
    if (typeof params.code === 'string') redirect(`/api/objects/auth/callback?code=${encodeURIComponent(params.code)}`);
    if (params.error) redirect('/objects/founder?signin=failed');
    redirect('/gallery');
}
