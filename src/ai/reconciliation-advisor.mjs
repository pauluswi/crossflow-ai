const MODEL_VERSION = 'reconciliation-suggestion-rules-v1.0.0';

function dayDifference(left, right) {
  if (!left || !right) return null;
  const a = Date.parse(`${left}T00:00:00.000Z`);
  const b = Date.parse(`${right}T00:00:00.000Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / 86_400_000 : null;
}

export class ReconciliationAdvisor {
  suggest(statements) {
    const suggestions = [];
    for (const statement of statements) {
      for (const entry of statement.entries.filter(item => item.status !== 'matched')) {
        const candidates = entry.candidates.map(candidate => {
          const days = dayDifference(entry.valueDate, candidate.journalDate);
          let confidence = 0.7;
          const reasons = ['Exact currency and amount match.'];
          if (candidate.exactReference) {
            confidence += 0.18;
            reasons.push('Statement reference matches the payment ID.');
          } else {
            reasons.push('Statement reference does not exactly match the payment ID.');
          }
          if (days !== null && days <= 1) {
            confidence += 0.1;
            reasons.push('Value date is within one day of the posted journal date.');
          } else if (days !== null && days <= 3) {
            confidence += 0.05;
            reasons.push(`Value date differs by ${days} days.`);
          } else if (days !== null) {
            confidence -= 0.1;
            reasons.push(`Value date differs by ${days} days; investigate timing.`);
          } else {
            reasons.push('Journal date is unavailable for comparison.');
          }
          return { ...candidate, confidence: Number(Math.max(0.5, Math.min(0.99, confidence)).toFixed(2)), reasons };
        }).sort((a, b) => b.confidence - a.confidence || a.paymentId.localeCompare(b.paymentId));
        suggestions.push({
          statementId: statement.statementId,
          entryId: entry.entryId,
          paymentReference: entry.reference,
          modelVersion: MODEL_VERSION,
          candidates,
          recommendedJournalId: candidates[0]?.journalId || null,
          advisoryOnly: true,
        });
      }
    }
    return { suggestions, modelVersion: MODEL_VERSION, sourceType: 'deterministic reconciliation evidence rules' };
  }
}
