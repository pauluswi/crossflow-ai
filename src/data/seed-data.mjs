/** @returns {import('../contracts.mjs').Payment[]} Fresh repeatable demo payments. */
export function createSeedPayments() {
  const payments = [
    { id: 'CF-2026-00841', debtor: 'Nusantara Industrial Group', creditor: 'Meridian Components GmbH', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: '2485000000', status: 'Settled', updated: '2 min ago', createdAt: '2026-11-27T09:42:00.000Z', updatedAt: '2026-11-27T11:42:00.000Z', risk: 'Low', route: 'Correspondent + SEPA', scenario: 'success' },
    { id: 'CF-2026-00840', debtor: 'Garuda Digital Ventures', creditor: 'Lion City Technologies Pte Ltd', corridor: 'ID → SG', source: 'IDR', target: 'SGD', amount: '875000000', status: 'Screening review', updated: '8 min ago', createdAt: '2026-11-27T09:18:00.000Z', updatedAt: '2026-11-27T11:36:00.000Z', risk: 'Review', route: 'Singapore local rail', scenario: 'review', screeningStatus: 'review', approvalStatus: 'not_required', screening: { provider: 'Local screening mock', version: 'screening-v1', signals: ['Synthetic beneficiary pattern match'], checkedAt: '2026-11-27T09:33:00.000Z' }, caseId: 'CASE-CF-2026-00840', createdBy: 'USR-MAKER-01' },
    { id: 'CF-2026-00839', debtor: 'Archipelago Renewables', creditor: 'Helios Energy SAS', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: '6120000000', status: 'Network pending', updated: '14 min ago', createdAt: '2026-11-27T08:53:00.000Z', updatedAt: '2026-11-27T11:30:00.000Z', risk: 'Low', route: 'Correspondent + SEPA', scenario: 'pending' },
    { id: 'CF-2026-00838', debtor: 'Merlion Trade Partners', creditor: 'Jakarta Foods Export', corridor: 'SG → ID', source: 'SGD', target: 'IDR', amount: '186000', status: 'Reconciliation', updated: '21 min ago', createdAt: '2026-11-27T08:21:00.000Z', updatedAt: '2026-11-27T11:23:00.000Z', risk: 'Low', route: 'Singapore local rail', scenario: 'reconciliation' },
    { id: 'CF-2026-00837', debtor: 'Bumi Medika', creditor: 'Alpine Pharma AG', corridor: 'ID → EU', source: 'IDR', target: 'EUR', amount: '425000000', status: 'Approval required', updated: '32 min ago', createdAt: '2026-11-27T07:45:00.000Z', updatedAt: '2026-11-27T11:12:00.000Z', risk: 'Elevated', route: 'Awaiting approval', scenario: 'approval', approvalRequired: true, approvalStatus: 'pending', screeningStatus: 'clear', createdBy: 'USR-MAKER-01' },
    { id: 'CF-2026-00836', debtor: 'Rhein Capital Services', creditor: 'Cendana Consumer Group', corridor: 'EU → ID', source: 'EUR', target: 'IDR', amount: '94000', status: 'Settled', updated: '48 min ago', createdAt: '2026-11-27T06:50:00.000Z', updatedAt: '2026-11-27T10:56:00.000Z', risk: 'Low', route: 'Correspondent banking', scenario: 'success' },
    { id: 'CF-2026-00835', debtor: 'Sagara Maritime', creditor: 'Pacific Marine Supply', corridor: 'ID → SG', source: 'IDR', target: 'SGD', amount: '1940000000', status: 'Returned', updated: '1 hr ago', createdAt: '2026-11-27T05:22:00.000Z', updatedAt: '2026-11-27T10:43:00.000Z', risk: 'Low', route: 'Singapore local rail', scenario: 'returned' },
    { id: 'CF-2026-00834', debtor: 'Rhein Capital Services', creditor: 'Cendana Consumer Group', corridor: 'EU → ID', source: 'EUR', target: 'IDR', amount: '312000', status: 'Settled', updated: '1 hr ago', createdAt: '2026-11-27T04:32:00.000Z', updatedAt: '2026-11-27T10:30:00.000Z', risk: 'Low', route: 'Correspondent banking', scenario: 'success' },
  ];
  return payments.map((payment, index) => ({
    ...payment,
    debtorAccount: `•••• ${String(1100 + index).slice(-4)}`,
    creditorAccount: `•••• ${String(8800 + index).slice(-4)}`,
    debtorInstitution: payment.corridor.startsWith('ID') ? 'Nusantara Correspondent Bank' : 'Configured originating institution',
    creditorInstitution: payment.target === 'EUR' ? 'European Beneficiary Bank' : payment.target === 'SGD' ? 'Singapore Receiving Bank' : 'Indonesian Beneficiary Bank',
  }));
}

export function createSeedDashboardMetrics() {
  return {
    processed: '1,284',
    value: 'IDR 42.8B',
    successRate: '98.4%',
    medianTime: '2h 18m',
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
  };
}

export function createSeedInsights() {
  return [
    { type: 'Anomaly signal', title: 'Unusual payment pattern detected', payment: 'CF-2026-00837', detail: 'Amount is 3.2× the sender’s 90-day median and was initiated outside the usual time window.', confidence: 0.91, tone: 'amber', model: 'Risk Signals · v0.8.2', action: 'Review signals' },
    { type: 'Delay prediction', title: 'Settlement may miss the expected window', payment: 'CF-2026-00839', detail: 'Intermediary hand-off is pending near the simulated EUR cut-off. Estimated delay: 2–4 hours.', confidence: 0.84, tone: 'blue', model: 'Corridor Delay · v0.4.1', action: 'View timeline' },
    { type: 'Reconciliation assist', title: 'Possible statement match found', payment: 'CF-2026-00838', detail: 'Reference and amount match. Value date differs by one business day; analyst confirmation is needed.', confidence: 0.78, tone: 'violet', model: 'Match Assist · v0.3.0', action: 'Compare entries' },
  ];
}
