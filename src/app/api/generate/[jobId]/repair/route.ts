import { NextRequest, NextResponse } from 'next/server';
import { runManualRepair } from '@/lib/pipeline/runner';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await context.params;
    const { stage, errorHint } = await req.json();

    if (!stage || !['intent_extraction', 'schema_generation', 'spec_generation'].includes(stage)) {
      return NextResponse.json({ error: 'Valid stage is required.' }, { status: 400 });
    }

    const repairedOutput = runManualRepair(jobId, stage, errorHint);
    
    return NextResponse.json({ success: true, repairedOutput });
  } catch (error: any) {
    console.error('API POST /api/generate/[jobId]/repair error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
export const dynamic = 'force-dynamic';
