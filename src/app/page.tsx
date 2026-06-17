'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Play, RotateCcw, AlertTriangle, CheckCircle, Clock, DollarSign, Database, FileText, ArrowRight, ShieldAlert, Cpu, Layers } from 'lucide-react';

// Predefined Evaluation Prompts for ease of review
const STANDARD_PROMPTS = [
  { label: '1. Real Estate CRM (WhatsApp)', text: 'Build a CRM for a real estate agency. Agents manage leads, properties, and deals. Admin sees analytics. WhatsApp notifications when a deal closes.' },
  { label: '2. Engineering Task Manager (Slack)', text: 'Task manager for an engineering team. Tasks have due dates, assignees, priorities, and status. Team lead gets a Slack message when a task is overdue.' },
  { label: '3. Warehouse Inventory (Gmail)', text: 'Inventory system for a warehouse. Products, stock movements, suppliers. Low stock triggers an email alert.' },
  { label: '4. HR Leave approvals (Slack)', text: 'HR tool for a 50-person company. Track employees, leave requests, and performance reviews. Notify manager on Slack when leave is approved.' },
  { label: '5. E-commerce + Stripe Payments', text: 'E-commerce backend. Products, orders, customers, payments via Stripe. Order confirmation sent via Gmail.' },
  { label: '6. Event Check-in (WhatsApp)', text: 'Event management platform. Organizers create events, attendees register, QR check-in at the door. Confirmation via WhatsApp.' },
  { label: '7. Project tracker to Jira/Sheets', text: 'Project tracker. Projects, milestones, tasks. Sync tasks to Jira. Update a Google Sheet with weekly progress.' }
];

const EDGE_CASE_PROMPTS = [
  { label: '8. Graceful Short Prompt ("An app.")', text: 'An app.' },
  { label: '9. Notion for Doctors (Ambiguity/Assumptions)', text: 'Build something like Notion for doctors.' },
  { label: '10. Overscoped Platform (MVP Compromise)', text: 'A platform with login, payments, roles, real-time chat, file uploads, native mobile, analytics, and a marketplace.' },
  { label: '11. Conflicting Domains (CRM + PM + Invoicing)', text: 'A CRM but also a project manager but also an invoicing tool.' },
  { label: '12. Vague Smart Task Manager', text: 'Task manager, but make it smart.' }
];

export default function PipelineDashboard() {
  const [prompt, setPrompt] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'schema' | 'appspec' | 'workflows' | 'errors' | 'integrations' | 'json'>('schema');
  
  // SSE logging
  const [logs, setLogs] = useState<string[]>([]);
  const logEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Manual repair form
  const [repairStage, setRepairStage] = useState<'intent_extraction' | 'schema_generation' | 'spec_generation'>('intent_extraction');
  const [repairHint, setRepairHint] = useState('');
  const [repairLoading, setRepairLoading] = useState(false);
  
  // Integrations registry Cache
  const [registry, setRegistry] = useState<any>({});

  // Auto-scroll logic for micro-terminal logs
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Fetch Integrations Registry
  useEffect(() => {
    fetch('/api/integrations')
      .then(res => res.json())
      .then(data => setRegistry(data))
      .catch(err => console.error('Failed to load integrations registry', err));
  }, []);

  // Poll Job data to ensure sync
  const refreshJob = async (idToRefresh: string) => {
    try {
      const res = await fetch(`/api/generate/${idToRefresh}`);
      if (res.ok) {
        const updated = await res.json();
        setJob(updated);
      }
    } catch (e) {
      console.error('Error refreshing job status:', e);
    }
  };

  // Connect Client to SSE updates
  const connectSSE = (id: string) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
    }

    setLogs([`[System] Initializing connection stream for job: ${id}...`]);
    const es = new EventSource(`/api/generate/${id}/stream`);
    eventSourceRef.current = es;

    es.addEventListener('stage_start', (e: any) => {
      const data = JSON.parse(e.data);
      setLogs(prev => [...prev, `[${data.stage.toUpperCase()}] Started at ${new Date(data.timestamp).toLocaleTimeString()}`]);
      refreshJob(id);
    });

    es.addEventListener('stage_complete', (e: any) => {
      const data = JSON.parse(e.data);
      setLogs(prev => [
        ...prev, 
        `[${data.stage.toUpperCase()}] Complete! Latency: ${data.latencyMs}ms, Cost: $${data.costUsd?.toFixed(4) || '0.00'}`
      ]);
      if (data.repairLogs?.length > 0) {
        data.repairLogs.forEach((log: any) => {
          setLogs(prev => [...prev, ` -> [REPAIR] Strategy: ${log.strategy}, Outcome: ${log.outcome}`]);
        });
      }
      refreshJob(id);
    });

    es.addEventListener('stage_failed', (e: any) => {
      const data = JSON.parse(e.data);
      setLogs(prev => [
        ...prev, 
        `[${data.stage.toUpperCase()}] FAILED: ${data.error}`
      ]);
      refreshJob(id);
    });

    es.addEventListener('generation_complete', (e: any) => {
      const data = JSON.parse(e.data);
      if (data.error) {
        setLogs(prev => [...prev, `[System] Pipeline halted with error: ${data.error}`]);
      } else {
        setLogs(prev => [...prev, `[System] Application specs successfully generated!`]);
      }
      refreshJob(id);
      setLoading(false);
      es.close();
    });

    es.onerror = () => {
      // Stream closed or error
      es.close();
    };
  };

  // Submit Prompt to API
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    setJobId(null);
    setJob(null);
    setLogs([]);

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });

      if (!res.ok) {
        throw new Error('Failed to create generation task');
      }

      const { jobId: newJobId } = await res.json();
      setJobId(newJobId);
      
      // Connect to SSE stream
      connectSSE(newJobId);
      
      // Initial status load
      await refreshJob(newJobId);

    } catch (err: any) {
      setLogs(prev => [...prev, `[API Error] ${err.message}`]);
      setLoading(false);
    }
  };

  // Trigger manual repair pass
  const handleManualRepair = async () => {
    if (!jobId) return;
    setRepairLoading(true);

    try {
      const res = await fetch(`/api/generate/${jobId}/repair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: repairStage, errorHint: repairHint })
      });

      if (res.ok) {
        setLogs(prev => [...prev, `[Manual Repair] Dispatched repair pass on ${repairStage.toUpperCase()}...`]);
        await refreshJob(jobId);
        setRepairHint('');
      } else {
        const data = await res.json();
        setLogs(prev => [...prev, `[Repair Error] ${data.error || 'Failed to apply repair'}`]);
      }
    } catch (e: any) {
      setLogs(prev => [...prev, `[Repair Error] ${e.message}`]);
    } finally {
      setRepairLoading(false);
    }
  };

  // Helper status color mapping
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1"><CheckCircle className="w-3 animate-pulse" /> Completed</span>;
      case 'running':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center gap-1"><Cpu className="w-3 animate-spin" /> Running</span>;
      case 'failed':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center gap-1"><AlertTriangle className="w-3" /> Failed</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700 flex items-center gap-1"><Clock className="w-3" /> Pending</span>;
    }
  };

  return (
    <main className="flex-1 bg-[#0a0a0d] text-zinc-100 font-sans p-6 min-h-screen flex flex-col gap-6">
      
      {/* HEADER */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-sky-400" /> OneAtlas AppSpec Pipeline Gateway
          </h1>
          <p className="text-xs text-zinc-400">Multi-Stage Spec Builder: Intent extraction → Relational Schema → AppSpec Compilation</p>
        </div>
        
        {job && (
          <div className="flex items-center gap-4 bg-zinc-900/50 border border-zinc-800 p-2.5 rounded-lg text-xs">
            <div className="flex flex-col">
              <span className="text-zinc-500 uppercase tracking-widest text-[9px]">Job ID</span>
              <span className="font-mono text-zinc-300 font-bold">{job.id}</span>
            </div>
            <div className="h-6 w-px bg-zinc-800" />
            <div className="flex flex-col">
              <span className="text-zinc-500 uppercase tracking-widest text-[9px]">Pipeline Status</span>
              <span>{getStatusBadge(job.status)}</span>
            </div>
            <div className="h-6 w-px bg-zinc-800" />
            <div className="flex flex-col">
              <span className="text-zinc-500 uppercase tracking-widest text-[9px]">Accrued Cost</span>
              <span className="font-semibold text-amber-400 flex items-center"><DollarSign className="w-3" /> {job.costBreakdown?.totalCostUsd?.toFixed(4) || '0.0000'}</span>
            </div>
          </div>
        )}
      </header>

      {/* WORKSPACE CONTENT */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* LEFT COLUMN: Input prompt + stage status progress */}
        <section className="lg:col-span-5 flex flex-col gap-6">
          
          {/* Prompt Form */}
          <div className="bg-zinc-950/70 border border-zinc-800/80 p-5 rounded-xl flex flex-col gap-4">
            <h2 className="text-sm font-semibold tracking-wide text-zinc-300 uppercase">Input Requirements Prompt</h2>
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <textarea
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                placeholder="Type application requirements details..."
                className="w-full h-32 px-3.5 py-3 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-sky-500 font-sans"
              />
              <button
                type="submit"
                disabled={loading || !prompt.trim()}
                className={`w-full py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition ${
                  loading || !prompt.trim()
                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    : 'bg-sky-500 text-white hover:bg-sky-600'
                }`}
              >
                <Play className="w-3.5 fill-current" /> Generate Application Spec
              </button>
            </form>

            {/* Prompt presets */}
            <div className="flex flex-col gap-2.5 mt-2 pt-3 border-t border-zinc-900">
              <span className="text-[10px] text-zinc-500 font-semibold uppercase">Standard Prompts</span>
              <div className="flex flex-wrap gap-1.5">
                {STANDARD_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => setPrompt(p.text)}
                    className="text-[10px] bg-zinc-900 border border-zinc-800 px-2 py-1.5 rounded hover:border-sky-500/50 hover:bg-zinc-800/50 text-zinc-300 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <span className="text-[10px] text-zinc-500 font-semibold uppercase mt-1">Edge Case Prompts</span>
              <div className="flex flex-wrap gap-1.5">
                {EDGE_CASE_PROMPTS.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => setPrompt(p.text)}
                    className="text-[10px] bg-zinc-900 border border-zinc-800 px-2 py-1.5 rounded hover:border-sky-500/50 hover:bg-zinc-800/50 text-zinc-300 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Real-time Stage Progress Tracker */}
          <div className="bg-zinc-950/70 border border-zinc-800/80 p-5 rounded-xl flex flex-col gap-4">
            <h2 className="text-sm font-semibold tracking-wide text-zinc-300 uppercase">Stage Progress Indicator</h2>
            
            <div className="flex flex-col gap-3">
              {['intent_extraction', 'schema_generation', 'spec_generation'].map((stageKey) => {
                const sProgress = job?.stages?.[stageKey];
                const stageLabel = stageKey.replace('_', ' ').toUpperCase();
                
                return (
                  <div key={stageKey} className={`border p-3.5 rounded-lg text-xs flex flex-col gap-2 ${
                    sProgress?.status === 'running' ? 'bg-sky-500/5 border-sky-500/30' :
                    sProgress?.status === 'completed' ? 'bg-emerald-500/5 border-emerald-500/20' :
                    sProgress?.status === 'failed' ? 'bg-rose-500/5 border-rose-500/20' : 'bg-zinc-900/40 border-zinc-900'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-300">{stageLabel}</span>
                      <span>{getStatusBadge(sProgress?.status || 'pending')}</span>
                    </div>

                    {sProgress && sProgress.status !== 'pending' && (
                      <div className="grid grid-cols-2 gap-y-1 text-[10px] text-zinc-400 pt-1 mt-1 border-t border-zinc-900/60 font-mono">
                        <div className="flex items-center gap-1"><Clock className="w-3 text-zinc-500" /> Latency:</div>
                        <div className="text-right text-zinc-200">{sProgress.latencyMs ? `${sProgress.latencyMs}ms` : '—'}</div>
                        <div className="flex items-center gap-1"><Database className="w-3 text-zinc-500" /> Tokens:</div>
                        <div className="text-right text-zinc-200">
                          {sProgress.tokensUsed ? `I: ${sProgress.tokensUsed.input} / O: ${sProgress.tokensUsed.output}` : '—'}
                        </div>
                        <div className="flex items-center gap-1"><DollarSign className="w-3 text-zinc-500" /> Cost:</div>
                        <div className="text-right text-amber-500 font-bold">${sProgress.costUsd?.toFixed(4) || '0.0000'}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* SSE Logs Output Micro Terminal */}
          <div className="bg-black border border-zinc-900 p-4 rounded-xl flex-1 min-h-48 flex flex-col gap-2">
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider font-mono flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" /> Connection Stream SSE Logs
            </span>
            <div className="flex-1 overflow-y-auto text-[10px] font-mono text-zinc-400 flex flex-col gap-1.5 max-h-56">
              {logs.map((log, idx) => (
                <div key={idx} className={log.includes('FAILED') ? 'text-rose-400' : log.includes('REPAIR') ? 'text-amber-400' : 'text-zinc-400'}>
                  {log}
                </div>
              ))}
              {logs.length === 0 && <div className="text-zinc-600 italic">Logs terminal idle...</div>}
              <div ref={logEndRef} />
            </div>
          </div>

        </section>

        {/* RIGHT COLUMN: Output Specs Panel Tabs */}
        <section className="lg:col-span-7 flex flex-col bg-zinc-950/70 border border-zinc-800/80 rounded-xl overflow-hidden min-h-[500px]">
          
          {/* TABS CONTAINER */}
          <div className="flex flex-wrap border-b border-zinc-800 bg-zinc-950 px-2 pt-2 gap-1">
            {[
              { id: 'schema', label: '1. Data Schema' },
              { id: 'appspec', label: '2. Pages & APIs' },
              { id: 'workflows', label: '3. Workflows & Hooks' },
              { id: 'errors', label: '4. Repair & Error Console' },
              { id: 'integrations', label: 'Integrations Registry' },
              { id: 'json', label: 'Raw AppSpec' }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition border-t border-x cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-zinc-900 border-zinc-800 text-sky-400 border-b-zinc-900'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900/30'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB DISPLAY WORKSPACE */}
          <div className="flex-1 p-5 overflow-y-auto text-xs">
            
            {/* T1: SCHEMA DISPLAY */}
            {activeTab === 'schema' && (
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                  <h3 className="text-sm font-semibold text-white">Relational Data Schema ({job?.stages?.schema_generation?.output?.length || 0} Entities)</h3>
                  <span className="text-[10px] text-zinc-500 font-mono">Stage 2 Output</span>
                </div>

                {!job?.stages?.schema_generation?.output ? (
                  <div className="text-zinc-500 italic py-8 text-center">Schema not generated yet. Submit a prompt to start.</div>
                ) : (
                  <div className="flex flex-col gap-6">
                    {job.stages.schema_generation.output.map((entity: any, eIdx: number) => (
                      <div key={eIdx} className="bg-zinc-900/40 border border-zinc-900 rounded-lg p-4 flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-sky-400">{entity.name}</span>
                            <span className="text-[10px] text-zinc-500 font-mono">({entity.tableName})</span>
                          </div>
                        </div>

                        {/* Fields List */}
                        <div className="flex flex-col gap-1.5">
                          <span className="text-[10px] text-zinc-500 uppercase font-semibold">Fields Matrix</span>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {entity.fields?.map((field: any, fIdx: number) => (
                              <div key={fIdx} className="bg-zinc-950/60 p-2 rounded border border-zinc-900/60 flex items-center justify-between text-[11px]">
                                <span className="font-mono text-zinc-300 font-semibold">{field.name}</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] text-sky-500 bg-sky-500/10 px-1.5 py-0.5 rounded font-mono font-bold uppercase">{field.type}</span>
                                  {field.isPrimary && <span className="text-[9px] bg-amber-500/10 text-amber-500 border border-amber-500/20 px-1 py-0.2 rounded font-mono uppercase font-bold">PK</span>}
                                  {field.isUnique && <span className="text-[9px] bg-violet-500/10 text-violet-400 border border-violet-500/20 px-1 py-0.2 rounded font-mono uppercase font-bold">UQ</span>}
                                  {field.nullable && <span className="text-[9px] bg-zinc-800 text-zinc-500 px-1 py-0.2 rounded font-mono uppercase">NULL</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Relations List */}
                        {entity.relations?.length > 0 && (
                          <div className="flex flex-col gap-1.5 pt-2 border-t border-zinc-900/40">
                            <span className="text-[10px] text-zinc-500 uppercase font-semibold">Relations Map</span>
                            <div className="flex flex-col gap-1.5">
                              {entity.relations.map((rel: any, rIdx: number) => (
                                <div key={rIdx} className="text-[11px] bg-zinc-950/40 p-2 border border-zinc-900/60 rounded flex items-center gap-2">
                                  <span className="text-purple-400 font-semibold">{entity.name}</span>
                                  <span className="text-zinc-500 font-mono text-[9px] border border-zinc-800 px-1.5 py-0.5 rounded uppercase font-semibold">{rel.type}</span>
                                  <span className="text-sky-400 font-semibold">{rel.target}</span>
                                  <span className="text-zinc-500 font-mono text-[10px]">via `{rel.foreignKey}`</span>
                                  <span className="ml-auto text-[10px] text-zinc-500">Delete: <span className="font-semibold text-zinc-400">{rel.onDelete}</span></span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* T2: PAGES & APIS */}
            {activeTab === 'appspec' && (
              <div className="flex flex-col gap-6">
                
                {/* Pages Section */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                    <h3 className="text-sm font-semibold text-white">Application Pages ({job?.finalAppSpec?.pages?.length || 0})</h3>
                    <span className="text-[10px] text-zinc-500 font-mono">Stage 3 Spec</span>
                  </div>

                  {!job?.finalAppSpec?.pages ? (
                    <div className="text-zinc-500 italic py-4 text-center">AppSpec not generated yet.</div>
                  ) : (
                    <div className="overflow-x-auto border border-zinc-900 rounded-lg">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400">
                            <th className="p-2.5 font-bold uppercase tracking-wider">Page Name</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Route Path</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Layout Style</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Bound Entity</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Layout Elements</th>
                          </tr>
                        </thead>
                        <tbody>
                          {job.finalAppSpec.pages.map((page: any, pIdx: number) => (
                            <tr key={pIdx} className="border-b border-zinc-900 hover:bg-zinc-900/10">
                              <td className="p-2.5 font-semibold text-zinc-200">{page.name}</td>
                              <td className="p-2.5 font-mono text-zinc-400">{page.route}</td>
                              <td className="p-2.5 text-zinc-300">
                                <span className="bg-purple-900/20 text-purple-400 px-2 py-0.5 rounded border border-purple-500/10 uppercase tracking-wider text-[9px] font-bold">{page.layout}</span>
                              </td>
                              <td className="p-2.5 font-semibold text-sky-400">{page.boundEntity}</td>
                              <td className="p-2.5">
                                <div className="flex gap-1">
                                  {page.components?.map((comp: string, cIdx: number) => (
                                    <span key={cIdx} className="bg-zinc-800 text-zinc-400 border border-zinc-700/60 px-1.5 py-0.5 rounded text-[9px] font-mono">{comp}</span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* API Endpoints Section */}
                <div className="flex flex-col gap-3 mt-4">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                    <h3 className="text-sm font-semibold text-white">Route handlers & API Endpoints ({job?.finalAppSpec?.apiEndpoints?.length || 0})</h3>
                  </div>

                  {!job?.finalAppSpec?.apiEndpoints ? (
                    <div className="text-zinc-500 italic py-4 text-center">Endpoints not loaded.</div>
                  ) : (
                    <div className="overflow-x-auto border border-zinc-900 rounded-lg">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-zinc-900 border-b border-zinc-800 text-zinc-400">
                            <th className="p-2.5 font-bold uppercase tracking-wider">Method</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Endpoint Path</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Handler Description</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Bound Entity</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Auth</th>
                            <th className="p-2.5 font-bold uppercase tracking-wider">Rate Limit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {job.finalAppSpec.apiEndpoints.map((api: any, aIdx: number) => {
                            const methodColors: Record<string, string> = {
                              GET: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                              POST: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
                              PUT: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                              DELETE: 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                            };

                            return (
                              <tr key={aIdx} className="border-b border-zinc-900 hover:bg-zinc-900/10">
                                <td className="p-2.5">
                                  <span className={`px-2 py-0.5 rounded border text-[9px] font-bold font-mono ${methodColors[api.method] || 'bg-zinc-800'}`}>
                                    {api.method}
                                  </span>
                                </td>
                                <td className="p-2.5 font-mono text-zinc-200">{api.path}</td>
                                <td className="p-2.5 text-zinc-400 italic">{api.handlerDescription}</td>
                                <td className="p-2.5 text-sky-400 font-semibold">{api.boundEntity}</td>
                                <td className="p-2.5">
                                  {api.authRequired === 'Y' 
                                    ? <span className="text-zinc-300 font-semibold bg-zinc-800/80 px-2 py-0.5 rounded">YES</span> 
                                    : <span className="text-zinc-600 bg-zinc-950 px-2 py-0.5 rounded">NO</span>}
                                </td>
                                <td className="p-2.5">
                                  {api.rateLimitFlag 
                                    ? <span className="text-amber-400 font-semibold bg-amber-500/5 px-2 py-0.5 rounded border border-amber-500/10 text-[9px]">ACTIVE</span> 
                                    : <span className="text-zinc-600">—</span>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* T3: WORKFLOWS & HOOKS */}
            {activeTab === 'workflows' && (
              <div className="flex flex-col gap-6">
                
                {/* Workflow Stubs */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                    <h3 className="text-sm font-semibold text-white">Workflow Automation Stubs ({job?.finalAppSpec?.workflowStubs?.length || 0})</h3>
                    <span className="text-[10px] text-zinc-500 font-mono">Triggers & Action Mappings</span>
                  </div>

                  {!job?.finalAppSpec?.workflowStubs ? (
                    <div className="text-zinc-500 italic py-4 text-center">Workflows not generated yet.</div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {job.finalAppSpec.workflowStubs.map((wf: any, wIdx: number) => (
                        <div key={wIdx} className="bg-zinc-900/30 border border-zinc-900 p-4 rounded-lg flex flex-col gap-3">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-zinc-200 text-xs">{wf.name}</span>
                            <span className="text-[10px] text-sky-400 font-mono uppercase bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">{wf.integration}</span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] font-sans">
                            {/* Trigger details */}
                            <div className="bg-zinc-950/60 p-3 rounded border border-zinc-900">
                              <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold block mb-1">Trigger Event</span>
                              <div className="flex flex-col gap-1 text-zinc-300">
                                <div>Entity: <span className="text-sky-400 font-semibold">{wf.trigger.entity}</span></div>
                                <div>Event: <span className="text-purple-400 font-semibold">{wf.trigger.event}</span></div>
                                {wf.trigger.condition && (
                                  <div className="mt-1 pt-1 border-t border-zinc-900 text-[10px]">
                                    Condition: <code className="bg-zinc-900 text-amber-500 px-1 py-0.5 rounded">{wf.trigger.condition}</code>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Action mapping details */}
                            <div className="bg-zinc-950/60 p-3 rounded border border-zinc-900">
                              <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold block mb-1">Action to Call</span>
                              <div className="flex flex-col gap-1 text-zinc-300">
                                <div>Action ID: <span className="text-violet-400 font-semibold">{wf.action}</span></div>
                                <div className="mt-1">
                                  <span className="text-[10px] text-zinc-500 block mb-0.5">Payload Template:</span>
                                  <pre className="bg-zinc-900 p-1.5 rounded text-[9px] font-mono text-zinc-400 overflow-x-auto max-h-24">
                                    {JSON.stringify(wf.payload, null, 2)}
                                  </pre>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                      {job.finalAppSpec.workflowStubs.length === 0 && (
                        <div className="text-zinc-600 italic py-4 text-center">No automation workflows triggered.</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Integration Hooks */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                    <h3 className="text-sm font-semibold text-white">Spec Registered Integration Hooks ({job?.finalAppSpec?.integrationHooks?.length || 0})</h3>
                  </div>

                  {!job?.finalAppSpec?.integrationHooks ? (
                    <div className="text-zinc-500 italic py-4 text-center">Hooks list not loaded.</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {job.finalAppSpec.integrationHooks.map((hook: any, hIdx: number) => (
                        <div key={hIdx} className="bg-zinc-900/40 p-2.5 border border-zinc-900 rounded-lg flex items-center justify-between">
                          <div className="flex flex-col">
                            <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">{hook.integrationId}</span>
                            <span className="text-zinc-300 font-semibold text-[11px] mt-0.5">{hook.action}</span>
                          </div>
                          <span className="text-[9px] bg-zinc-800 text-zinc-400 px-1.5 py-0.5 rounded font-mono uppercase">{hook.trigger}</span>
                        </div>
                      ))}
                      {job.finalAppSpec.integrationHooks.length === 0 && (
                        <div className="text-zinc-600 italic py-4 text-center col-span-full">No active hooks declared in spec.</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* T4: ERROR & REPAIR CONSOLE */}
            {activeTab === 'errors' && (
              <div className="flex flex-col gap-6">
                
                {/* 1. Validation Failures Panel */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between pb-1.5 border-b border-zinc-900">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" /> Active Validation Errors
                    </h3>
                  </div>

                  {job?.stages ? (
                    (() => {
                      const errorsList: any[] = [];
                      Object.keys(job.stages).forEach(stageName => {
                        const prog = job.stages[stageName];
                        if (prog.error) {
                          errorsList.push({ stage: stageName, message: prog.error });
                        }
                      });

                      return errorsList.length > 0 ? (
                        <div className="flex flex-col gap-2">
                          {errorsList.map((err, idx) => (
                            <div key={idx} className="bg-rose-500/5 border border-rose-500/20 p-3 rounded-lg text-xs text-rose-300 flex items-start gap-2">
                              <span className="font-mono bg-rose-500/10 text-rose-400 border border-rose-500/20 px-1.5 py-0.5 rounded uppercase font-bold text-[9px]">{err.stage}</span>
                              <p className="flex-1 mt-0.5">{err.message}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-emerald-400 bg-emerald-500/5 border border-emerald-500/10 p-3 rounded-lg flex items-center gap-2">
                          <CheckCircle className="w-4 text-emerald-400" />
                          <span>No active validation errors! The current structures are fully consistent.</span>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="text-zinc-500 italic py-2 text-center">No active job task.</div>
                  )}
                </div>

                {/* 2. Programmatic Repair Engine Logs */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between pb-1.5 border-b border-zinc-900">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 animate-pulse" /> Repair Engine Attempt History
                    </h3>
                  </div>

                  {job?.stages ? (
                    (() => {
                      const allRepairLogs: any[] = [];
                      Object.keys(job.stages).forEach(stageName => {
                        const prog = job.stages[stageName];
                        if (prog.repairLogs?.length > 0) {
                          prog.repairLogs.forEach((rl: any) => {
                            allRepairLogs.push({ ...rl, stageName });
                          });
                        }
                      });

                      return allRepairLogs.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {allRepairLogs.map((log, idx) => (
                            <div key={idx} className="bg-zinc-900/40 border border-zinc-800 p-3.5 rounded-lg flex flex-col gap-2">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-zinc-200 text-xs">Strategy: <span className="text-amber-400 font-mono">{log.strategy}</span></span>
                                <span className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                                  log.outcome === 'repaired' 
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                                }`}>
                                  {log.outcome.toUpperCase()}
                                </span>
                              </div>
                              
                              <div className="text-[10px] text-zinc-400 font-sans">
                                <div>Stage: <span className="text-zinc-200 uppercase font-semibold">{log.stage}</span></div>
                                <div className="mt-1">Action: <span className="text-zinc-300 italic">{log.details}</span></div>
                                <div className="mt-1.5">
                                  <span className="text-[9px] text-zinc-500 block mb-0.5 uppercase">Error Trigger Context:</span>
                                  <code className="bg-zinc-950 p-1.5 rounded block text-[9px] text-rose-300 overflow-x-auto max-h-16 font-mono whitespace-pre-wrap">
                                    {log.errorInput}
                                  </code>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-zinc-500 italic py-4 text-center">No repair actions have been necessary or triggered yet.</div>
                      );
                    })()
                  ) : (
                    <div className="text-zinc-500 italic py-2 text-center">No active job history.</div>
                  )}
                </div>

                {/* 3. Manual Repair Console */}
                <div className="bg-zinc-900/20 border border-zinc-850 p-4 rounded-xl flex flex-col gap-3 mt-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">Test Repair Engine Manually</h4>
                  <p className="text-[10px] text-zinc-400">Trigger programmatic repairs manually on current stage outcomes using custom error constraints (useful for evaluating validation fail-safes).</p>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] text-zinc-500 font-semibold uppercase">Stage target</label>
                      <select
                        value={repairStage}
                        onChange={e => setRepairStage(e.target.value as any)}
                        className="bg-zinc-900 border border-zinc-800 rounded p-1.5 text-xs text-zinc-300 focus:outline-none focus:border-sky-500 cursor-pointer"
                      >
                        <option value="intent_extraction">Stage 1: Intent Extraction</option>
                        <option value="schema_generation">Stage 2: Schema Generation</option>
                        <option value="spec_generation">Stage 3: App Spec Generation</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2 flex flex-col gap-1.5">
                      <label className="text-[10px] text-zinc-500 font-semibold uppercase">Error Mock Hint</label>
                      <input
                        type="text"
                        value={repairHint}
                        onChange={e => setRepairHint(e.target.value)}
                        placeholder="e.g. Missing tenantId field inside Lead schema"
                        className="bg-zinc-900 border border-zinc-800 rounded p-1.5 text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleManualRepair}
                    disabled={repairLoading || !jobId}
                    className={`self-end py-1.5 px-4 rounded text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                      repairLoading || !jobId
                        ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                        : 'bg-amber-500 hover:bg-amber-600 text-black'
                    }`}
                  >
                    {repairLoading ? 'Executing Repair...' : 'Inject Error & Repair'} <ArrowRight className="w-3.5" />
                  </button>
                </div>

              </div>
            )}

            {/* T5: INTEGRATIONS REGISTRY */}
            {activeTab === 'integrations' && (
              <div className="flex flex-col gap-5">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                  <h3 className="text-sm font-semibold text-white">Service Integration Templates & Schema Registry</h3>
                  <span className="text-[10px] text-zinc-500 font-mono">Standardized Layer Registry</span>
                </div>

                <div className="flex flex-col gap-4">
                  {Object.keys(registry).map((key) => {
                    const int = registry[key];
                    return (
                      <div key={key} className="bg-zinc-900/30 border border-zinc-900 p-4 rounded-lg flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-zinc-200 text-xs">{int.displayName}</span>
                            <span className="font-mono text-[9px] text-zinc-500">({int.id})</span>
                          </div>
                          
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded font-mono font-bold uppercase border border-purple-500/15">
                              Auth: {int.authType}
                            </span>
                            <span className={`text-[9px] px-2 py-0.5 rounded font-bold border ${
                              int.isImplemented 
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20' 
                                : 'bg-zinc-800 text-zinc-500 border-zinc-700/60'
                            }`}>
                              {int.isImplemented ? 'IMPLEMENTED' : 'STUBBED'}
                            </span>
                          </div>
                        </div>

                        {/* Actions */}
                        {int.actions?.length > 0 && (
                          <div className="flex flex-col gap-2 pt-2 border-t border-zinc-900/40">
                            <span className="text-[9px] text-zinc-500 uppercase tracking-wider font-semibold">Registered REST Actions</span>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {int.actions.map((act: any, aIdx: number) => (
                                <div key={aIdx} className="bg-zinc-950/60 p-2.5 rounded border border-zinc-900/60 flex flex-col gap-1.5">
                                  <span className="font-semibold text-zinc-300 font-mono text-[10px] text-sky-400">{act.displayName}</span>
                                  <p className="text-[10px] text-zinc-400 italic font-sans">{act.description}</p>
                                  <div className="mt-1 font-mono text-[9px]">
                                    <span className="text-zinc-500 block mb-0.5 font-bold uppercase tracking-widest text-[8px]">Input Payload Spec:</span>
                                    <div className="flex flex-col gap-0.5 text-zinc-500">
                                      {Object.keys(act.inputSchema || {}).map((paramName) => {
                                        const param = act.inputSchema[paramName];
                                        return (
                                          <div key={paramName} className="flex justify-between pl-1">
                                            <span>{paramName}{param.required ? '*' : ''}:</span>
                                            <span className="text-zinc-400 text-[8px]">{param.type} ({param.description})</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Triggers */}
                        {int.triggers?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1 pt-2 border-t border-zinc-900/40">
                            <span className="text-[9px] text-zinc-500 uppercase tracking-wider font-semibold w-full">Triggers Captured</span>
                            {int.triggers.map((trig: any, tIdx: number) => (
                              <span key={tIdx} className="bg-zinc-950 text-zinc-400 border border-zinc-900/80 px-2 py-0.5 rounded text-[10px] font-mono" title={trig.description}>
                                {trig.displayName}
                              </span>
                            ))}
                          </div>
                        )}

                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* T6: RAW JSON */}
            {activeTab === 'json' && (
              <div className="flex flex-col gap-3 h-full">
                <div className="flex items-center justify-between pb-2 border-b border-zinc-900">
                  <h3 className="text-sm font-semibold text-white">Full Generated AppSpec Object JSON</h3>
                  <button
                    onClick={() => {
                      if (job?.finalAppSpec) {
                        navigator.clipboard.writeText(JSON.stringify(job.finalAppSpec, null, 2));
                        alert('Copied to clipboard!');
                      }
                    }}
                    disabled={!job?.finalAppSpec}
                    className="text-[10px] text-sky-400 hover:text-sky-300 font-semibold cursor-pointer disabled:text-zinc-600 disabled:cursor-not-allowed"
                  >
                    Copy Spec JSON
                  </button>
                </div>

                {!job?.finalAppSpec ? (
                  <div className="text-zinc-500 italic py-8 text-center">AppSpec not generated yet.</div>
                ) : (
                  <pre className="bg-zinc-950 p-4 border border-zinc-900 rounded-lg text-[10px] font-mono text-emerald-400 overflow-auto max-h-[500px] whitespace-pre-wrap">
                    {JSON.stringify(job.finalAppSpec, null, 2)}
                  </pre>
                )}
              </div>
            )}

          </div>

        </section>

      </div>

    </main>
  );
}
