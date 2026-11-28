/** Deterministic synthetic screening fixture. It is not a sanctions service. */
export class MockScreeningProvider {
  screen({ creditor, creditorAccount, now = new Date() }) {
    const signals = [];
    if (/\b(flagged|watchlist|screening review)\b/i.test(creditor)) signals.push('Synthetic beneficiary name pattern matched');
    if (/9999$/.test(String(creditorAccount).replace(/\s/g, ''))) signals.push('Synthetic account suffix pattern matched');
    return {
      status: signals.length ? 'review' : 'clear',
      provider: 'Local screening mock',
      version: 'screening-v1',
      signals,
      checkedAt: now.toISOString(),
    };
  }
}
