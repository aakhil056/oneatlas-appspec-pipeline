import { NextResponse } from 'next/server';
import { INTEGRATION_REGISTRY } from '@/lib/integrations/registry';

export async function GET() {
  return NextResponse.json(INTEGRATION_REGISTRY);
}
export const dynamic = 'force-dynamic';
