import { NextRequest } from 'next/server';
import { getJob } from '@/lib/jobs';
import { getJobStreamEvents, subscribeToPipeline } from '@/lib/pipeline/runner';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const job = getJob(jobId);

  if (!job) {
    return new Response('Job not found', { status: 404 });
  }

  const encoder = new TextEncoder();

  const customStream = new ReadableStream({
    start(controller) {
      // 1. Replay historical events for reconnection support
      const pastEvents = getJobStreamEvents(job);
      pastEvents.forEach(evt => {
        const message = `event: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`;
        controller.enqueue(encoder.encode(message));
      });

      // If job is already resolved, close the stream
      if (job.status === 'completed' || job.status === 'failed') {
        controller.close();
        return;
      }

      // 2. Subscribe to live pipeline broadcasts
      const unsubscribe = subscribeToPipeline((broadcastJobId, event, payload) => {
        if (broadcastJobId !== jobId) return;

        const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
        controller.enqueue(encoder.encode(message));

        if (event === 'generation_complete') {
          unsubscribe();
          try {
            controller.close();
          } catch (e) {
            // ignore if already closed
          }
        }
      });

      // 3. Handle stream close/abort by client
      req.signal.addEventListener('abort', () => {
        unsubscribe();
      });
    }
  });

  return new Response(customStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    }
  });
}
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const preferredRegion = 'auto';
