import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { identifier?: string };
    const clean = String(body.identifier ?? '').trim();
    if (!clean) {
      return NextResponse.json({ email: null }, { status: 400 });
    }
    if (clean.includes('@')) {
      return NextResponse.json({ email: clean.toLowerCase() });
    }

    const adminClient = getSupabaseAdminClient();
    if (!adminClient) {
      return NextResponse.json({ email: `${clean.toLowerCase()}@casagrande.com.br` });
    }

    const { data, error } = await adminClient
      .from('profiles')
      .select('email')
      .ilike('matricula', clean)
      .eq('ativo', true)
      .maybeSingle();

    if (error || !data?.email) {
      return NextResponse.json({ email: `${clean.toLowerCase()}@casagrande.com.br` });
    }

    return NextResponse.json({ email: String(data.email).toLowerCase() });
  } catch {
    return NextResponse.json({ email: null }, { status: 500 });
  }
}
