import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 4173);

const seedPayments = () => [
  { id: 'CF-2026-00841', debtor: 'Nusantara Industrial Group', creditor: 'Meridian Components GmbH', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: 2485000000, status: 'Settled', updated: '2 min ago', risk: 'Low', route: 'Correspondent + SEPA', scenario: 'success' },
  { id: 'CF-2026-00840', debtor: 'Garuda Digital Ventures', creditor: 'Lion City Technologies Pte Ltd', corridor: 'ID → SG', source: 'IDR', target: 'SGD', amount: 875000000, status: 'Screening review', updated: '8 min ago', risk: 'Review', route: 'Singapore local rail', scenario: 'review' },
  { id: 'CF-2026-00839', debtor: 'Archipelago Renewables', creditor: 'Helios Energy SAS', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: 6120000000, status: 'Network pending', updated: '14 min ago', risk: 'Low', route: 'Correspondent + SEPA', scenario: 'pending' },
  { id: 'CF-2026-00838', debtor: 'Merlion Trade Partners', creditor: 'Jakarta Foods Export', corridor: 'SG → ID', source: 'SGD', target: 'IDR', amount: 186000, status: 'Reconciliation', updated: '21 min ago', risk: 'Low', route: 'Singapore local rail', scenario: 'reconciliation' },
  { id: 'CF-2026-00837', debtor: 'Bumi Medika', creditor: 'Alpine Pharma AG', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: 425000000, status: 'Approval required', updated: '32 min ago', risk: 'Elevated', route: 'Awaiting approval', scenario: 'approval' },
  { id: 'CF-2026-00836', debtor: 'Rhein Capital Services', creditor: 'Cendana Consumer Group', corridor: 'EU → ID', source: 'EUR', target: 'IDR', amount: 94000, status: 'Settled', updated: '48 min ago', risk: 'Low', route: 'Correspondent banking', scenario: 'success' },
  { id: 'CF-2026-00835', debtor: 'Sagara Maritime', creditor: 'Pacific Marine Supply', corridor: 'ID → SG', source: 'IDR', target: 'SGD', amount: 1940000000, status: 'Returned', updated: '1 hr ago', risk: 'Low', route: 'Singapore local rail', scenario: 'returned' },
  { id: 'CF-2026-00834', debtor: 'Lion City Technologies Pte Ltd', creditor: 'Kreuzberg Software GmbH', corridor: 'SG → EU', source: 'SGD', target: 'EUR', amount: 312000, status: 'Settled', updated: '1 hr ago', risk: 'Low', route: 'Correspondent + SEPA', scenario: 'success' },
];
let payments = seedPayments();

const insights = [
  { type: 'Anomaly signal', title: 'Unusual payment pattern detected', payment: 'CF-2026-00837', detail: 'Amount is 3.2× the sender’s 90-day median and was initiated outside the usual time window.', confidence: 0.91, tone: 'amber', model: 'Risk Signals · v0.8.2', action: 'Review signals' },
  { type: 'Delay prediction', title: 'Settlement may miss the expected window', payment: 'CF-2026-00839', detail: 'Intermediary hand-off is pending near the simulated EUR cut-off. Estimated delay: 2–4 hours.', confidence: 0.84, tone: 'blue', model: 'Corridor Delay · v0.4.1', action: 'View timeline' },
  { type: 'Reconciliation assist', title: 'Possible statement match found', payment: 'CF-2026-00838', detail: 'Reference and amount match. Value date differs by one business day; analyst confirmation is needed.', confidence: 0.78, tone: 'violet', model: 'Match Assist · v0.3.0', action: 'Compare entries' },
];

function dashboard() {
  const settled = payments.filter(p => p.status === 'Settled').length;
  return {
    totals: { processed: '1,284', value: 'IDR 42.8B', settled: `${settled} of ${payments.length}`, successRate: '98.4%', medianTime: '2h 18m' },
    corridors: [
      { name: 'Indonesia ↔ Europe', value: 'IDR 18.6B', count: 426, share: 44, color: '#5268d9' },
      { name: 'Indonesia ↔ Singapore', value: 'IDR 15.2B', count: 391, share: 36, color: '#29a38a' },
      { name: 'Other reverse flows', value: 'IDR 9.0B', count: 267, share: 20, color: '#a184d6' },
    ],
    volumes: [24, 38, 31, 52, 44, 64, 55, 72, 62, 86, 70, 92],
    queues: [
      { label: 'Pending approval', count: 12, tone: 'blue', href: 'approvals' },
      { label: 'Screening review', count: 4, tone: 'amber', href: 'compliance' },
      { label: 'Delayed payments', count: 7, tone: 'rose', href: 'payments' },
      { label: 'Reconciliation items', count: 9, tone: 'violet', href: 'reconciliation' },
    ],
    payments: payments.slice(0, 5),
  };
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const send = (status, body, type = 'application/json; charset=utf-8') => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(type.startsWith('application/json') ? JSON.stringify(body) : body); };
  if (req.method === 'GET' && url.pathname === '/api/health') return send(200, { status: 'ok', mode: 'local-simulation' });
  if (req.method === 'GET' && url.pathname === '/api/dashboard') return send(200, dashboard());
  if (req.method === 'GET' && url.pathname === '/api/payments') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const status = url.searchParams.get('status');
    return send(200, payments.filter(p => (!q || `${p.id} ${p.debtor} ${p.creditor} ${p.corridor}`.toLowerCase().includes(q)) && (!status || p.status === status)));
  }
  if (req.method === 'GET' && url.pathname === '/api/ai/insights') return send(200, insights);
  if (req.method === 'POST' && url.pathname === '/api/demo/reset') { payments = seedPayments(); return send(200, { ok: true, dashboard: dashboard() }); }
  if (req.method === 'GET') {
    const relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const target = normalize(join(root, 'public', relative));
    if (!target.startsWith(join(root, 'public'))) return send(403, { error: 'forbidden' });
    try { return send(200, await readFile(target), mime[extname(target)] || 'application/octet-stream'); }
    catch { return send(404, 'Not found', 'text/plain; charset=utf-8'); }
  }
  send(404, { error: 'not_found' });
});

server.listen(port, '127.0.0.1', () => console.log(`CrossFlow AI local simulation: http://127.0.0.1:${port}`));
