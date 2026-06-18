// Seed data for the mock ITSM. All identifiers (hostnames, certs, releases,
// engineer names) are invented and generic — safe for a public demo. Incident
// priorities are internally consistent with the standard impact×urgency matrix.

import type { Incident, RunbookEntry } from './types.js';

export const INCIDENTS: Incident[] = [
  {
    number: 'INC0010001',
    short_description: 'High CPU utilization on order-service host (sustained >90%)',
    description:
      "Sustained CPU utilization above 90% for over 15 minutes on host app-prod-07 running the order-service. Response times for the checkout API have degraded. Monitoring alert 'CPUSustainedHigh' fired at 09:38 UTC.",
    priority: 2,
    urgency: 1,
    impact: 2,
    category: 'infrastructure',
    subcategory: 'compute / CPU',
    assignment_group: 'Platform SRE',
    state: 2,
    cmdb_ci: 'app-prod-07 (order-service)',
    work_notes: [
      {
        created_on: '2026-06-15T09:40:00Z',
        created_by: 'Monitoring Bot',
        value: 'Auto-created from alert CPUSustainedHigh. 1-min load avg 14.2 on 4 vCPU host.',
      },
      {
        created_on: '2026-06-15T09:52:00Z',
        created_by: 'Priya Nair',
        value:
          'Top process is the order-service JVM. GC activity looks normal; no obvious leak. Suspect traffic spike — request rate up ~3x vs baseline. Scaling out to 4 replicas and monitoring.',
      },
    ],
  },
  {
    number: 'INC0010002',
    short_description: 'Memory pressure / OOM kills on payments worker pods',
    description:
      'Two payments-worker pods were OOMKilled in the last 30 minutes. Working set is climbing steadily after each restart, suggesting a memory leak or an undersized limit after the last release. Queue backlog is growing.',
    priority: 2,
    urgency: 1,
    impact: 2,
    category: 'infrastructure',
    subcategory: 'compute / memory',
    assignment_group: 'Platform SRE',
    state: 2,
    cmdb_ci: 'payments-worker (deployment)',
    work_notes: [
      {
        created_on: '2026-06-15T11:05:00Z',
        created_by: 'Monitoring Bot',
        value: 'Alert MemoryWorkingSetHigh + 2x OOMKilled events on payments-worker.',
      },
      {
        created_on: '2026-06-15T11:20:00Z',
        created_by: 'Tom Becker',
        value:
          'RSS grows ~40MB/min then OOMs at the 512Mi limit. Correlates with release v2.14.0 deployed this morning. Raising limit to 768Mi as a stopgap and opening a problem record to chase the leak.',
      },
    ],
  },
  {
    number: 'INC0010003',
    short_description: 'Disk space critically low on logging volume (/var/log at 96%)',
    description:
      'The /var/log volume on log-collector-02 reached 96% utilization. Unrotated application logs are the largest consumer. If the volume fills, log ingestion and dependent services may fail to write.',
    priority: 3,
    urgency: 2,
    impact: 2,
    category: 'infrastructure',
    subcategory: 'storage / disk',
    assignment_group: 'Infrastructure Operations',
    state: 6,
    cmdb_ci: 'log-collector-02 (/var/log)',
    work_notes: [
      {
        created_on: '2026-06-14T22:10:00Z',
        created_by: 'Monitoring Bot',
        value: 'Alert DiskUsageHigh: /var/log at 96% (only 1.8GB free).',
      },
      {
        created_on: '2026-06-14T22:35:00Z',
        created_by: 'Sarah Lin',
        value:
          'Old logs were not being rotated — logrotate config pointed at the wrong path after a package update. Compressed and archived logs older than 7 days, freed ~22GB (now 41%). Fixed logrotate path and verified the daily cron. Resolving.',
      },
    ],
  },
  {
    number: 'INC0010004',
    short_description: 'Failed production deployment of web-frontend v3.8.0 — rolled back',
    description:
      'Deployment of web-frontend v3.8.0 failed readiness checks: new pods returned HTTP 500 on the /healthz endpoint and never became ready. The rollout was automatically halted and rolled back to v3.7.2. No customer-facing impact observed during the window.',
    priority: 3,
    urgency: 2,
    impact: 3,
    category: 'application',
    subcategory: 'deployment / release',
    assignment_group: 'Web Platform',
    state: 6,
    cmdb_ci: 'web-frontend (deployment)',
    work_notes: [
      {
        created_on: '2026-06-13T16:02:00Z',
        created_by: 'CI/CD Pipeline',
        value:
          'Rollout of v3.8.0 stalled: 0/3 new pods ready after 5 min. Readiness probe on /healthz returning 500.',
      },
      {
        created_on: '2026-06-13T16:09:00Z',
        created_by: 'Dev On-Call',
        value:
          'Root cause: new build references an environment variable APP_CONFIG_URL that is not yet set in the prod config map. Rollback to v3.7.2 completed and traffic healthy. Will re-attempt after adding the config key. Resolving.',
      },
    ],
  },
  {
    number: 'INC0010005',
    short_description: 'Database connection pool exhausted — checkout requests timing out',
    description:
      "The primary application database connection pool is exhausted. New checkout requests are queuing and timing out with 'connection acquisition timeout' errors. Active connections are pinned at the configured maximum and not being released.",
    priority: 1,
    urgency: 1,
    impact: 1,
    category: 'database',
    subcategory: 'connectivity / pool',
    assignment_group: 'Database Engineering',
    state: 2,
    cmdb_ci: 'db-prod-primary (orders schema)',
    work_notes: [
      {
        created_on: '2026-06-16T13:14:00Z',
        created_by: 'Monitoring Bot',
        value:
          "Alert DBPoolExhausted: active connections 100/100 for 6 min. App logs show 'HikariPool-1 - Connection is not available, request timed out after 30000ms'.",
      },
      {
        created_on: '2026-06-16T13:21:00Z',
        created_by: 'Marco Díaz',
        value:
          "Confirmed pool maxed at 100. pg_stat_activity shows ~70 sessions 'idle in transaction' tied to the new reporting export job — it opens a transaction, runs a long aggregate, and never commits before iterating. These are holding connections.",
      },
      {
        created_on: '2026-06-16T13:33:00Z',
        created_by: 'Marco Díaz',
        value:
          'Disabled the reporting export job feature flag and terminated the idle-in-transaction sessions. Pool recovered to ~35/100, checkout latency back to normal. Keeping incident open to ship a fix that commits/closes per batch before re-enabling.',
      },
    ],
  },
  {
    number: 'INC0010006',
    short_description: 'TLS certificate for api.example-corp.internal expires in 48 hours',
    description:
      'Certificate monitoring flagged that the TLS certificate serving api.example-corp.internal expires in under 48 hours. Auto-renewal did not trigger. If the certificate lapses, clients will receive TLS handshake failures and API calls will fail.',
    priority: 2,
    urgency: 1,
    impact: 2,
    category: 'security',
    subcategory: 'certificates / TLS',
    assignment_group: 'Security Operations',
    state: 1,
    cmdb_ci: 'api-gateway-prod (TLS cert: api.example-corp.internal)',
    work_notes: [
      {
        created_on: '2026-06-17T08:00:00Z',
        created_by: 'Monitoring Bot',
        value:
          'Alert CertExpiringSoon: certificate notAfter 2026-06-19T07:45Z (~48h). Issuer is internal CA. Auto-renew status: not renewed.',
      },
    ],
  },
  {
    number: 'INC0010007',
    short_description: 'Spike in 5xx errors and p95 latency on public API gateway',
    description:
      'The public API gateway is returning an elevated rate of HTTP 502/503 responses and p95 latency has risen from ~180ms to ~3.5s over the last 10 minutes. Error rate is ~12% of requests. Upstream service health is being investigated.',
    priority: 1,
    urgency: 1,
    impact: 1,
    category: 'application',
    subcategory: 'api / availability',
    assignment_group: 'Web Platform',
    state: 2,
    cmdb_ci: 'api-gateway-prod',
    work_notes: [
      {
        created_on: '2026-06-16T19:02:00Z',
        created_by: 'Monitoring Bot',
        value: 'Alert HighErrorRate: 5xx rate 12% over 5 min; p95 latency 3.5s (baseline 180ms).',
      },
      {
        created_on: '2026-06-16T19:08:00Z',
        created_by: 'Aisha Khan',
        value:
          '502/503s trace back to the inventory-service upstream — its pods are failing readiness intermittently and the gateway returns 503 when no healthy backend is available. inventory-service is throwing connection errors to its cache.',
      },
      {
        created_on: '2026-06-16T19:15:00Z',
        created_by: 'Aisha Khan',
        value:
          'Cache node was unreachable (network blip in that AZ). Failed over inventory-service to the secondary cache and restarted the unhealthy pods. Error rate down to <0.5%, p95 back to ~210ms. Monitoring before resolving.',
      },
    ],
  },
];

export const RUNBOOKS: RunbookEntry[] = [
  {
    id: 'KB0001001',
    title: 'Triage: High CPU utilization on a host or pod',
    applies_to: ['high cpu', 'cpu saturation', 'sustained cpu', 'load average high', 'slow response high cpu'],
    steps: [
      'Confirm the alert is sustained, not a brief spike — check the last 15–30 minutes of the CPU graph.',
      'Identify the top CPU-consuming process (top/htop, container metrics, or APM).',
      'Determine if the cause is increased traffic (request rate vs baseline) or a runaway process / hot loop.',
      'If traffic-driven: scale out replicas or add capacity, then verify CPU and latency recover.',
      'If a single process is pinned: capture a profile/thread dump for later analysis before restarting it.',
      'Document the root cause; if recurring, open a problem record and consider autoscaling rules.',
    ],
  },
  {
    id: 'KB0001002',
    title: 'Triage: Memory pressure and OOM kills',
    applies_to: ['memory leak', 'oom', 'oomkilled', 'out of memory', 'working set high', 'rss climbing'],
    steps: [
      'Check whether memory grows steadily after each restart (leak) or spikes under load (undersized limit).',
      'Correlate the onset with recent deployments or config/limit changes.',
      'Inspect the largest memory consumers (process RSS, heap dump for managed runtimes).',
      'Short-term: raise the memory limit or restart the affected instances to restore service.',
      'If a leak is confirmed, open a problem record and attach the heap dump for engineering.',
      'Verify the working set stabilizes after remediation before resolving.',
    ],
  },
  {
    id: 'KB0001003',
    title: 'Remediate: Disk space critically low',
    applies_to: ['disk full', 'disk usage high', 'low disk space', '/var/log full', 'no space left on device'],
    steps: [
      'Identify the largest consumers on the affected volume (du -sh by directory).',
      'Look for unrotated or oversized logs, stale temp files, old artifacts, or core dumps.',
      'Safely compress/archive or delete reclaimable data to restore headroom (avoid deleting active data).',
      'Fix the underlying cause — e.g. correct log rotation config, add a cleanup cron, or expand the volume.',
      'Verify utilization is back to a safe threshold and that the fix persists across the next cycle.',
      'If recurring, add a forecasting alert or increase the volume size permanently.',
    ],
  },
  {
    id: 'KB0001004',
    title: 'Respond: Failed deployment and rollback',
    applies_to: ['failed deploy', 'deployment failed', 'rollout stalled', 'readiness probe failing', 'rollback'],
    steps: [
      'Confirm the rollout is halted and whether automatic rollback to the last good version completed.',
      'If not rolled back, roll back to the previous known-good release to restore service first.',
      'Inspect failing-pod logs and readiness/liveness probe responses to find the failure reason.',
      'Common causes: missing config/env var, bad migration, incompatible dependency, or a failing health endpoint.',
      'Fix the root cause in a non-prod environment and validate before re-attempting the release.',
      'Re-deploy with extra monitoring; capture lessons learned for the release runbook.',
    ],
  },
  {
    id: 'KB0001005',
    title: 'Remediate: Database connection pool exhaustion',
    applies_to: [
      'connection pool exhausted',
      'pool exhausted',
      'connection timeout',
      'idle in transaction',
      'too many connections',
      'could not acquire connection',
    ],
    steps: [
      'Confirm active connections are pinned at the maximum and requests are timing out acquiring a connection.',
      "Inspect active sessions on the database (pg_stat_activity / SHOW PROCESSLIST) for long-running or 'idle in transaction' sessions.",
      'Identify the offending workload — often a long query, a missing commit, an unclosed connection, or a new batch/reporting job.',
      'Mitigate: stop or throttle the offending job, terminate stuck sessions, and confirm the pool drains.',
      'Verify dependent services recover (latency/error rate back to baseline).',
      'Follow up: fix the leak (ensure transactions commit/close), right-size the pool, and add leak detection.',
    ],
  },
  {
    id: 'KB0001006',
    title: 'Renew: TLS certificate expiring or expired',
    applies_to: ['certificate expiry', 'cert expiring', 'tls expired', 'ssl handshake failure', 'certificate not renewed'],
    steps: [
      "Confirm the affected hostname and the certificate's notAfter date; gauge time remaining.",
      'Check why auto-renewal did not run (ACME client error, missing DNS/HTTP challenge, expired CA token, or manual cert).',
      'Issue or renew the certificate via the normal process (ACME automation or the internal CA request flow).',
      'Deploy the new certificate to all serving endpoints / load balancers and reload the service.',
      'Validate the new certificate is served and the chain is complete (openssl s_client or a TLS checker).',
      'Harden: ensure auto-renewal is fixed and an expiry alert fires with enough lead time (e.g. 30 days).',
    ],
  },
  {
    id: 'KB0001007',
    title: 'Respond: API latency / 5xx error spike',
    applies_to: ['5xx spike', '502', '503', 'high error rate', 'latency spike', 'api errors', 'gateway errors'],
    steps: [
      'Confirm the error rate and latency increase on the gateway/edge and scope which routes are affected.',
      'Determine whether errors originate at the gateway itself or from an upstream service (trace failing requests).',
      'Check upstream health: pod readiness, dependency availability (database, cache, third-party), and recent deploys.',
      'Mitigate the immediate cause — fail over a bad dependency, restart unhealthy backends, or shed/throttle load.',
      'Verify error rate and p95 latency return to baseline.',
      'Capture a timeline and open a problem record if a recurring dependency or capacity issue is implicated.',
    ],
  },
  {
    id: 'KB0001008',
    title: 'Generic incident triage and escalation',
    applies_to: ['unknown issue', 'service degraded', 'where do I start', 'general triage', 'escalation'],
    steps: [
      'Establish impact: who/what is affected and how severe (set impact, urgency, and the computed priority).',
      'Check recent changes — deployments, config changes, and infrastructure events in the last few hours.',
      'Review dashboards and alerts for correlated signals across the affected service and its dependencies.',
      'Match symptoms to a specific runbook (CPU, memory, disk, deploy, DB pool, TLS, 5xx) and follow it.',
      'If no runbook fits or impact is severe, engage the on-call for the owning team and declare an incident bridge.',
      'Record actions in work notes as you go, and resolve only after verifying the fix holds.',
    ],
  },
];
