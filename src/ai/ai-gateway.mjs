import { randomUUID } from 'node:crypto';
import { memoryStore } from '../store/memory-store.mjs';

export class AiGateway {
  constructor({ riskAssessmentProvider, insightsProvider, routeRecommendationProvider, reconciliationProvider, copilotProvider, store = memoryStore }) {
    this.providers = new Map([
      ['synthetic-anomaly-detection', riskAssessmentProvider],
      ['advisory-insights', insightsProvider],
      ['route-recommendation', routeRecommendationProvider],
      ['reconciliation-suggestions', reconciliationProvider],
      ['read-only-operations-copilot', copilotProvider],
    ]);
    this.store = store;
  }

  runRiskAssessments({ actorId, requestId = randomUUID(), refresh = false }) {
    const useCase = 'synthetic-anomaly-detection';
    const provider = this.providers.get(useCase);
    if (!provider) throw new Error(`No AI provider is registered for ${useCase}.`);
    const assessments = refresh ? provider.assessAll() : provider.list();
    const auditedAt = new Date().toISOString();
    for (const assessment of assessments) {
      this.store.appendAiAuditRecord({
        auditId: `AI-AUD-${randomUUID()}`,
        requestId,
        actorId,
        useCase,
        provider: 'local-deterministic-rules',
        model: 'synthetic-anomaly-scorer',
        modelVersion: assessment.modelVersion,
        templateVersion: assessment.featureSchemaVersion,
        paymentId: assessment.paymentId,
        inputReferences: assessment.inputReferences,
        output: { score: assessment.score, band: assessment.band, signals: assessment.signals },
        confidence: assessment.confidence,
        status: 'completed',
        createdAt: auditedAt,
      });
    }
    return {
      assessments,
      modelVersion: assessments[0]?.modelVersion || 'synthetic-anomaly-rules-v1.0.0',
      sourceType: 'deterministic synthetic rules',
      requestId,
    };
  }

  listInsights({ actorId, requestId = randomUUID() }) {
    const provider = this.providers.get('advisory-insights');
    if (!provider) throw new Error('No AI provider is registered for advisory-insights.');
    const insights = provider.listInsights();
    const createdAt = new Date().toISOString();
    for (const insight of insights) {
      const [model = 'local-insights-mock', version = 'unspecified'] = String(insight.model || '').split('·').map(part => part.trim());
      this.store.appendAiAuditRecord({
        auditId: `AI-AUD-${randomUUID()}`,
        requestId,
        actorId,
        useCase: `advisory-${String(insight.type || 'insight').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        provider: 'local-deterministic-mock',
        model,
        modelVersion: version,
        templateVersion: 'advisory-insights-v1',
        paymentId: insight.payment || null,
        inputReferences: insight.payment ? [insight.payment] : [],
        output: { title: insight.title, detail: insight.detail, action: insight.action },
        confidence: insight.confidence,
        status: 'completed',
        createdAt,
      });
    }
    return { insights, requestId };
  }

  recommendRoute({ evaluation, objective = 'balanced', actorId, requestId = randomUUID() }) {
    const provider = this.providers.get('route-recommendation');
    if (!provider) throw new Error('No AI provider is registered for route-recommendation.');
    const advice = provider.recommend(evaluation, objective);
    this.store.appendAiAuditRecord({
      auditId: `AI-AUD-${randomUUID()}`,
      requestId,
      actorId,
      useCase: 'route-recommendation',
      provider: 'local-deterministic-advisor',
      model: 'eligible-route-tradeoff-ranker',
      modelVersion: advice.modelVersion,
      templateVersion: 'route-objectives-v1',
      paymentId: evaluation.paymentId,
      inputReferences: [evaluation.paymentId, ...evaluation.candidates.map(route => route.id)],
      output: { objective: advice.objective, recommendation: advice.recommendation, explanation: advice.explanation, candidateScores: advice.candidateScores },
      confidence: advice.confidence ?? 0,
      status: 'completed',
      createdAt: new Date().toISOString(),
    });
    return { ...advice, requestId };
  }

  suggestReconciliation({ statements, actorId, requestId = randomUUID() }) {
    const provider = this.providers.get('reconciliation-suggestions');
    if (!provider) throw new Error('No provider is registered for reconciliation-suggestions.');
    const result = provider.suggest(statements);
    const createdAt = new Date().toISOString();
    for (const suggestion of result.suggestions) {
      const best = suggestion.candidates[0];
      this.store.appendAiAuditRecord({
        auditId: `AI-AUD-${randomUUID()}`,
        requestId,
        actorId,
        useCase: 'reconciliation-suggestions',
        provider: 'local-deterministic-advisor',
        model: 'statement-match-evidence-ranker',
        modelVersion: suggestion.modelVersion,
        templateVersion: 'reconciliation-features-v1',
        paymentId: best?.paymentId || null,
        inputReferences: [suggestion.statementId, suggestion.entryId, ...suggestion.candidates.map(candidate => candidate.journalId)],
        output: { recommendedJournalId: suggestion.recommendedJournalId, candidates: suggestion.candidates },
        confidence: best?.confidence ?? 0,
        status: 'completed',
        createdAt,
      });
    }
    return { ...result, requestId };
  }

  askCopilot({ query, actor, requestId = randomUUID() }) {
    const provider = this.providers.get('read-only-operations-copilot');
    if (!provider) throw new Error('No provider is registered for read-only-operations-copilot.');
    const result = provider.answer({ query, actor });
    this.store.appendAiAuditRecord({
      auditId: `AI-AUD-${randomUUID()}`,
      requestId,
      actorId: actor.id,
      useCase: 'read-only-operations-copilot',
      provider: result.provider,
      model: 'local-retrieval-template',
      modelVersion: result.modelVersion,
      templateVersion: result.templateVersion,
      inputReferences: result.citations.map(citation => citation.id),
      output: { answer: result.answer, facts: result.facts, inferences: result.inferences },
      confidence: result.confidence,
      status: 'completed',
      createdAt: new Date().toISOString(),
    });
    return { ...result, requestId };
  }

  auditLog() { return this.store.listAiAuditLog(); }
}
