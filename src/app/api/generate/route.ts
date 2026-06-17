import { NextRequest, NextResponse } from 'next/server';
import { createJob } from '@/lib/jobs';
import { runGenerationPipeline } from '@/lib/pipeline/runner';

export async function POST(req: NextRequest) {
  try {
    const { prompt } = await req.json();
    
    if (!prompt || typeof prompt !== 'string' || prompt.trim() === '') {
      return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
    }

    const job = createJob(prompt);
    
    // Fire-and-forget: run the pipeline asynchronously
    runGenerationPipeline(job.id);

    return NextResponse.json({ jobId: job.id });
  } catch (error: any) {
    console.error('API /api/generate error:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
