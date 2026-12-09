import { ApiError } from '../http/api-error.mjs';

const MODEL_VERSION = 'route-advisor-rules-v1.0.0';
const OBJECTIVES = Object.freeze({
  balanced: { label: 'Balanced', fee: 0.4, time: 0.35, fx: 0.25 },
  lowest_cost: { label: 'Lowest cost', fee: 0.7, time: 0.15, fx: 0.15 },
  fastest: { label: 'Fastest settlement', fee: 0.15, time: 0.7, fx: 0.15 },
  lowest_fx: { label: 'Lowest FX impact', fee: 0.15, time: 0.15, fx: 0.7 },
});

function feeMinorUnits(value, currency) {
  const scale = currency === 'IDR' ? 0 : 2;
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt((fraction + '0'.repeat(scale)).slice(0, scale) || '0');
}

function settlementHours(value) {
  const match = String(value).match(/(\d+)\s*[–-]\s*(\d+)\s*hours?/i);
  return match ? (Number(match[1]) + Number(match[2])) / 2 : Number.MAX_SAFE_INTEGER;
}

function quality(values, value) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return max === min ? 1 : 1 - (value - min) / (max - min);
}

export class RouteAdvisor {
  recommend(evaluation, objective = 'balanced') {
    const profile = OBJECTIVES[objective];
    if (!profile) throw ApiError.badRequest('Route objective is not supported.', { field: 'objective', allowedValues: Object.keys(OBJECTIVES) });
    const eligible = evaluation.candidates.filter(route => route.eligible);
    if (!eligible.length) {
      return { paymentId: evaluation.paymentId, objective, objectiveLabel: profile.label, recommendation: null, candidateScores: [], excludedRoutes: evaluation.candidates.map(route => ({ routeId: route.id, reasons: route.reasonCodes })), modelVersion: MODEL_VERSION, advisoryOnly: true };
    }
    const fees = eligible.map(route => Number(feeMinorUnits(route.feeAmount, route.feeCurrency)));
    const times = eligible.map(route => settlementHours(route.estimatedSettlement));
    const fx = eligible.map(route => route.fxImpactBps);
    const candidateScores = eligible.map((route, index) => {
      const components = {
        fee: quality(fees, fees[index]),
        time: quality(times, times[index]),
        fx: quality(fx, fx[index]),
      };
      const score = Number(((components.fee * profile.fee + components.time * profile.time + components.fx * profile.fx) * 100).toFixed(1));
      return { routeId: route.id, routeName: route.name, score, components, feeAmount: route.feeAmount, feeCurrency: route.feeCurrency, fxImpactBps: route.fxImpactBps, estimatedSettlement: route.estimatedSettlement };
    }).sort((a, b) => b.score - a.score || a.routeId.localeCompare(b.routeId));
    const best = candidateScores[0];
    return {
      paymentId: evaluation.paymentId,
      corridor: evaluation.corridor,
      objective,
      objectiveLabel: profile.label,
      recommendation: best,
      candidateScores,
      excludedRoutes: evaluation.candidates.filter(route => !route.eligible).map(route => ({ routeId: route.id, reasons: route.reasonCodes })),
      explanation: `${best.routeName} has the highest weighted score for the ${profile.label.toLowerCase()} objective, balancing eligible-route fee, settlement-time, and FX-impact trade-offs.`,
      confidence: 0.78,
      modelVersion: MODEL_VERSION,
      advisoryOnly: true,
      selectionRequired: true,
    };
  }
}

