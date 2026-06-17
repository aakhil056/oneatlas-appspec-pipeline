import { Job, StageProgress } from './types/schemas';

const globalForJobs = global as unknown as { jobsMap: Map<string, Job> };
export const jobsMap = globalForJobs.jobsMap || new Map<string, Job>();

if (process.env.NODE_ENV !== 'production') {
  globalForJobs.jobsMap = jobsMap;
}

export function createJob(prompt: string): Job {
  const jobId = Math.random().toString(36).substring(2, 15);
  const now = new Date().toISOString();
  
  const initialStage = (): StageProgress => ({
    status: 'pending',
    repairLogs: []
  });

  const job: Job = {
    id: jobId,
    prompt,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    stages: {
      intent_extraction: initialStage(),
      schema_generation: initialStage(),
      spec_generation: initialStage()
    },
    costBreakdown: {
      totalTokens: { input: 0, output: 0 },
      totalCostUsd: 0.0,
      stages: {}
    }
  };

  jobsMap.set(jobId, job);
  return job;
}

export function getJob(jobId: string): Job | undefined {
  return jobsMap.get(jobId);
}

export function saveJob(job: Job): void {
  job.updatedAt = new Date().toISOString();
  jobsMap.set(job.id, job);
}
