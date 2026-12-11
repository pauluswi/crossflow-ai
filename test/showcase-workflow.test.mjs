import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { createApp } from '../src/http/app.mjs';
import { assertJournalBalanced } from '../src/ledger/ledger-service.mjs';
import { memoryStore } from '../src/store/memory-store.mjs';

const app = createApp();
let idempotencySequence = 0;

beforeEach(() => memoryStore.reset());

async function request(path, { method = 'GET', actor = 'USR-MAKER-01', body, key } = {}) {
  const headers = { 'x-demo-actor': actor };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['idempotency-key'] = key || `showcase-test-${++idempotencySequence}`;
  const serializedBody = body === undefined ? '' : JSON.stringify(body);
  const responseState = { status: 0, headers: {}, body: '' };
  const mockRequest = {
    url: path,
    method,
    headers,
    async *[Symbol.asyncIterator]() {
      if (serializedBody) yield Buffer.from(serializedBody);
    },
  };
  const mockResponse = {
    writeHead(status, responseHeaders) {
      responseState.status = status;
      responseState.headers = responseHeaders;
    },
    end(payload = '') { responseState.body = String(payload); },
  };
  await app(mockRequest, mockResponse);
  let payload;
  try { payload = JSON.parse(responseState.body); } catch { payload = responseState.body; }
  return { status: responseState.status, headers: responseState.headers, payload };
}

async function expectStatus(path, options, expectedStatus) {
  const result = await request(path, options);
  assert.equal(result.status, expectedStatus, `${options?.method || 'GET'} ${path}: ${JSON.stringify(result.payload)}`);
  return result.payload;
}

function instruction(overrides = {}) {
  return {
    corridor: 'ID → EU',
    amount: '125000000',
    debtor: 'Showcase Demo Sender',
    creditor: 'Showcase Demo Beneficiary',
    debtorAccount: 'ID-DEMO-123456',
    creditorAccount: 'EU-DEMO-654321',
    debtorInstitution: 'Jakarta Demo Bank',
    creditorInstitution: 'Europe Demo Bank',
    purpose: 'SUPP',
    requestedExecutionDate: new Date().toISOString().slice(0, 10),
    remittance: 'Showcase workflow test',
    ...overrides,
  };
}

async function createAndSubmit(overrides = {}) {
  const created = await expectStatus('/api/payments', { method: 'POST', body: instruction(overrides) }, 201);
  const paymentId = created.payment.id;
  const submitted = await expectStatus(`/api/payments/${paymentId}/submit`, { method: 'POST', body: {} }, 200);
  return { paymentId, payment: submitted };
}

async function routePayment(paymentId) {
  const evaluation = await expectStatus(`/api/payments/${paymentId}/routes`, undefined, 200);
  const selected = await expectStatus(`/api/payments/${paymentId}/route`, {
    method: 'POST', actor: 'USR-OPS-01', body: { routeId: evaluation.recommendedRouteId, reason: '' },
  }, 200);
  return { evaluation, selected };
}

test('showcase payment can settle, reconcile, and return with balanced journals', async () => {
  const { paymentId, payment: submitted } = await createAndSubmit();
  assert.equal(submitted.status, 'Ready for routing');

  const { evaluation, selected } = await routePayment(paymentId);
  assert.ok(evaluation.recommendedRouteId);
  assert.equal(selected.routeSelection.routeId, evaluation.recommendedRouteId);

  const settled = await expectStatus(`/api/payments/${paymentId}/dispatch`, {
    method: 'POST', actor: 'USR-OPS-01', body: { scenarioKey: 'settled' },
  }, 200);
  assert.equal(settled.status, 'Settled');
  assert.match(settled.networkInstruction.message.xml, /pacs\.008\.001\.08/);

  const ledger = await expectStatus('/api/ledger/journals', { actor: 'USR-OPS-01' }, 200);
  const settlement = ledger.journals.find(journal => journal.paymentId === paymentId && journal.type === 'settlement');
  assert.ok(settlement, 'settlement journal should be posted');
  assert.equal(assertJournalBalanced(settlement), true);

  const generated = await expectStatus('/api/reconciliation/statements/generate', {
    method: 'POST', actor: 'USR-OPS-01', body: {},
  }, 201);
  const statements = await expectStatus('/api/reconciliation/statements', { actor: 'USR-OPS-01' }, 200);
  const entry = statements.find(statement => statement.statementId === generated.statementId)
    ?.entries.find(candidate => candidate.reference === paymentId);
  assert.ok(entry, 'generated statement should contain the payment');
  assert.ok(entry.candidates.some(candidate => candidate.journalId === settlement.id && candidate.exactReference));

  const match = await expectStatus(`/api/reconciliation/statements/${generated.statementId}/entries/${entry.entryId}/confirm`, {
    method: 'POST', actor: 'USR-OPS-01', body: { journalId: settlement.id },
  }, 200);
  assert.equal(match.status, 'matched');
  assert.equal(match.confirmedMatch.actorId, 'USR-OPS-01');

  const returned = await expectStatus(`/api/payments/${paymentId}/return`, {
    method: 'POST', actor: 'USR-OPS-01', body: { reason: 'Synthetic beneficiary return' },
  }, 200);
  assert.equal(returned.status, 'Returned');
  assert.equal(memoryStore.listJournals().length, 2);
  const reversal = memoryStore.listJournals().find(journal => journal.type === 'return-reversal');
  assert.equal(reversal.reversesJournalId, settlement.id);
  assert.equal(assertJournalBalanced(reversal), true);
  assert.deepEqual(reversal.entries, settlement.entries.map(entry => ({
    ...entry,
    side: entry.side === 'debit' ? 'credit' : 'debit',
  })));
  assert.equal(memoryStore.listOutbox().length, 2);
});

test('maker-checker and screening controls block routing until an authorized decision', async () => {
  const approval = await createAndSubmit({ amount: '2000000000' });
  assert.equal(approval.payment.status, 'Approval required');
  await expectStatus(`/api/payments/${approval.paymentId}/routes`, undefined, 409);
  const makerApproval = await expectStatus(`/api/payments/${approval.paymentId}/approval`, {
    method: 'POST', actor: 'USR-MAKER-01', body: { decision: 'approve', reason: 'Attempted self approval' },
  }, 403);
  assert.equal(makerApproval.error.code, 'forbidden');
  const checkerDecision = await expectStatus(`/api/payments/${approval.paymentId}/approval`, {
    method: 'POST', actor: 'USR-CHECKER-01', body: { decision: 'approve', reason: 'Reviewed large payment' },
  }, 200);
  assert.equal(checkerDecision.status, 'Ready for routing');

  const screening = await createAndSubmit({ creditor: 'Watchlist Demo Beneficiary' });
  assert.equal(screening.payment.status, 'Screening review');
  await expectStatus(`/api/payments/${screening.paymentId}/routes`, undefined, 409);
  const disposition = await expectStatus(`/api/payments/${screening.paymentId}/screening-disposition`, {
    method: 'POST', actor: 'USR-COMPLIANCE-01', body: { decision: 'clear', reason: 'Reviewed synthetic alert' },
  }, 200);
  assert.equal(disposition.status, 'Ready for routing');
  const { selected } = await routePayment(screening.paymentId);
  assert.ok(selected.routeSelection.routeId);
});

test('ambiguous timeout keeps its reference and cannot be blindly dispatched again', async () => {
  const { paymentId } = await createAndSubmit();
  await routePayment(paymentId);
  const timedOut = await expectStatus(`/api/payments/${paymentId}/dispatch`, {
    method: 'POST', actor: 'USR-OPS-01', body: { scenarioKey: 'timeout' },
  }, 200);
  assert.equal(timedOut.status, 'Network pending');
  assert.equal(timedOut.networkInstruction.networkStatus, 'unknown');
  assert.match(timedOut.caseId, /TIMEOUT$/);

  const query = await expectStatus(`/api/payments/${paymentId}/network-status`, undefined, 200);
  assert.equal(query.networkReference, timedOut.networkReference);
  assert.equal(query.automaticResubmission, false);
  const replay = await expectStatus(`/api/payments/${paymentId}/dispatch`, {
    method: 'POST', actor: 'USR-OPS-01', body: { scenarioKey: 'settled' },
  }, 409);
  assert.equal(replay.error.code, 'network_already_dispatched');
  assert.equal(memoryStore.listOutbox().length, 1);
  assert.equal(memoryStore.listJournals().length, 0);
});

test('payment creation idempotency replays the original and rejects a changed request', async () => {
  const key = `create-idempotency-${++idempotencySequence}`;
  const first = await expectStatus('/api/payments', { method: 'POST', key, body: instruction() }, 201);
  const replay = await expectStatus('/api/payments', { method: 'POST', key, body: instruction() }, 201);
  assert.equal(replay.payment.id, first.payment.id);
  assert.equal(memoryStore.listPayments().filter(payment => payment.id === first.payment.id).length, 1);

  const conflict = await expectStatus('/api/payments', {
    method: 'POST', key, body: instruction({ remittance: 'Changed request' }),
  }, 409);
  assert.equal(conflict.error.code, 'idempotency_conflict');
});

test('operations can investigate reconciliation exceptions and move a failed outbox event to dead letter', async () => {
  const { paymentId } = await createAndSubmit();
  await routePayment(paymentId);
  const settled = await expectStatus(`/api/payments/${paymentId}/dispatch`, {
    method: 'POST', actor: 'USR-OPS-01', body: { scenarioKey: 'settled' },
  }, 200);
  const generated = await expectStatus('/api/reconciliation/statements/generate', {
    method: 'POST', actor: 'USR-OPS-01', body: {},
  }, 201);
  const queue = await expectStatus('/api/reconciliation/exceptions', { actor: 'USR-OPS-01' }, 200);
  const entryException = queue.exceptions.find(exception => exception.statementId === generated.statementId);
  assert.ok(entryException);

  const noted = await expectStatus(`/api/reconciliation/exceptions/${entryException.exceptionId}/note`, {
    method: 'POST', actor: 'USR-OPS-01', body: { note: 'Reviewed the bank statement reference.', assignedTo: 'USR-COMPLIANCE-01' },
  }, 200);
  assert.equal(noted.assignedTo, 'USR-COMPLIANCE-01');
  const resolved = await expectStatus(`/api/reconciliation/exceptions/${entryException.exceptionId}/resolve`, {
    method: 'POST', actor: 'USR-OPS-01', body: { reason: 'Investigation documented for follow-up.' },
  }, 200);
  assert.equal(resolved.status, 'resolved');
  const stillUnmatched = (await expectStatus('/api/reconciliation/statements', { actor: 'USR-OPS-01' }, 200))
    .find(statement => statement.statementId === generated.statementId).entries[0];
  assert.equal(stillUnmatched.status, 'unmatched', 'closing an investigation must not confirm a statement match');

  const outbox = await expectStatus('/api/operations/outbox', { actor: 'USR-OPS-01' }, 200);
  const event = outbox.events.find(item => item.payload.networkReference === settled.networkReference);
  assert.ok(event);
  let attempt;
  for (let attemptNumber = 1; attemptNumber <= 3; attemptNumber += 1) {
    attempt = await expectStatus(`/api/operations/outbox/${event.eventId}/attempt`, {
      method: 'POST', actor: 'USR-OPS-01', body: { outcome: 'transient_failure' },
    }, 200);
    assert.equal(attempt.attempts, attemptNumber);
  }
  assert.equal(attempt.status, 'dead-letter');
});
