import { randomUUID } from 'node:crypto';
import { ApiError } from '../http/api-error.mjs';
import { memoryStore } from '../store/memory-store.mjs';

const precision = Object.freeze({ IDR: 0, EUR: 2, SGD: 2 });

function normalizedAmount(amount, currency) {
  if (typeof amount !== 'string' || !/^\d+(?:\.\d+)?$/.test(amount) || !Object.hasOwn(precision, currency)) return null;
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > precision[currency]) return null;
  const normalizedFraction = (fraction + '0'.repeat(precision[currency])).slice(0, precision[currency]);
  return precision[currency] ? `${BigInt(whole)}.${normalizedFraction}` : `${BigInt(whole)}`;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function statementLeg(journal) {
  if (journal.type === 'settlement') return journal.entries.find(item => item.account === 'beneficiary-payable' && item.side === 'credit');
  if (journal.type === 'return-reversal') return journal.entries.find(item => item.account === 'target-settlement-clearing' && item.side === 'credit');
  return null;
}

function entryCandidates(entry, journals, excludedJournalIds = new Set()) {
  return journals.flatMap(journal => {
    const leg = statementLeg(journal);
    if (!leg || excludedJournalIds.has(journal.id) || leg.currency !== entry.currency || normalizedAmount(leg.amount, leg.currency) !== normalizedAmount(entry.amount, entry.currency)) return [];
    const referenceMatch = entry.reference === journal.paymentId;
    return [{ journalId: journal.id, paymentId: journal.paymentId, amount: leg.amount, currency: leg.currency, score: referenceMatch ? 100 : 70, reason: referenceMatch ? 'Exact payment reference, currency, and amount match.' : 'Currency and amount match; reference differs or is unavailable.' }];
  }).sort((a, b) => b.score - a.score || a.paymentId.localeCompare(b.paymentId));
}

export class ReconciliationService {
  constructor(store = memoryStore) { this.store = store; }

  ingest({ statementId, source, entries }) {
    if (typeof statementId !== 'string' || !/^[A-Za-z0-9._:-]{3,100}$/.test(statementId)) {
      throw ApiError.badRequest('statementId must contain 3–100 letters, digits, or . _ : - characters.', { field: 'statementId' });
    }
    if (typeof source !== 'string' || !source.trim() || source.trim().length > 120) {
      throw ApiError.badRequest('A statement source of 1–120 characters is required.', { field: 'source' });
    }
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > 500) {
      throw ApiError.badRequest('Statement entries must contain between 1 and 500 rows.', { field: 'entries' });
    }
    const normalized = entries.map((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw ApiError.badRequest(`Entry ${index + 1} must be an object.`, { field: `entries[${index}]` });
      }
      const entryId = entry?.entryId;
      const valueDate = entry?.valueDate;
      if (typeof entryId !== 'string' || !/^[A-Za-z0-9._:-]{1,100}$/.test(entryId)) {
        throw ApiError.badRequest(`Entry ${index + 1} has an invalid entryId.`, { field: `entries[${index}].entryId` });
      }
      if (typeof entry.reference !== 'string' || entry.reference.length > 150) {
        throw ApiError.badRequest(`Entry ${index + 1} requires a reference of at most 150 characters.`, { field: `entries[${index}].reference` });
      }
      const amount = normalizedAmount(entry.amount, entry.currency);
      if (!amount || BigInt(amount.replace('.', '')) <= 0n) {
        throw ApiError.badRequest(`Entry ${index + 1} has an invalid amount or unsupported currency precision.`, { field: `entries[${index}].amount`, allowedCurrencies: Object.keys(precision) });
      }
      if (entry.direction !== 'credit') {
        throw ApiError.badRequest(`Entry ${index + 1} must be a credit for this settlement matching workflow.`, { field: `entries[${index}].direction` });
      }
      if (!validDate(valueDate)) {
        throw ApiError.badRequest(`Entry ${index + 1} requires a valid YYYY-MM-DD valueDate.`, { field: `entries[${index}].valueDate` });
      }
      return { entryId, reference: entry.reference, amount, currency: entry.currency, direction: entry.direction, valueDate, status: 'unmatched', confirmedMatch: null };
    });
    if (new Set(normalized.map(entry => entry.entryId)).size !== normalized.length) {
      throw ApiError.badRequest('Statement entryId values must be unique within the statement.', { field: 'entries.entryId' });
    }
    const statement = this.store.createStatement({ statementId, source: source.trim(), importedAt: new Date().toISOString(), entries: normalized });
    if (!statement) throw ApiError.conflict('statement_already_imported', `Statement ${statementId} was already imported.`);
    return statement;
  }

  list() {
    const journals = this.store.listJournals();
    const matchedJournalIds = new Set(this.store.listStatements().flatMap(statement => statement.entries.filter(entry => entry.status === 'matched').map(entry => entry.confirmedMatch?.journalId)));
    return this.store.listStatements().map(statement => ({
      ...statement,
      entries: statement.entries.map(entry => ({ ...entry, candidates: entry.status === 'matched' ? [] : entryCandidates(entry, journals, matchedJournalIds) })),
    }));
  }

  generateFromJournals(actorId) {
    const journals = this.store.listJournals();
    if (!journals.length) throw ApiError.conflict('no_posted_journals', 'No posted settlement journals are available to generate a simulator statement.');
    const createdDate = new Date().toISOString().slice(0, 10);
    const statementId = `SIM-STMT-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const entries = journals.map(journal => {
      const leg = statementLeg(journal);
      return { entryId: `STMT-${journal.id}`, reference: journal.paymentId, amount: leg.amount, currency: leg.currency, direction: 'credit', valueDate: createdDate };
    });
    return { ...this.ingest({ statementId, source: `Local simulator · generated by ${actorId}`, entries }), generated: true };
  }

  confirm(statementId, entryId, journalId, actorId) {
    const statement = this.store.listStatements().find(item => item.statementId === statementId);
    if (!statement) throw ApiError.notFound(`Statement ${statementId} was not found.`);
    const entry = statement.entries.find(item => item.entryId === entryId);
    if (!entry) throw ApiError.notFound(`Statement entry ${entryId} was not found.`);
    if (entry.status === 'matched') throw ApiError.conflict('statement_entry_already_matched', 'This statement entry has already been reconciled.');
    const journals = this.store.listJournals();
    const matchedJournalIds = new Set(this.store.listStatements().flatMap(item => item.entries.filter(other => other.status === 'matched').map(other => other.confirmedMatch?.journalId)));
    const candidates = entryCandidates(entry, journals, matchedJournalIds);
    if (!candidates.some(candidate => candidate.journalId === journalId)) {
      throw ApiError.conflict('journal_not_a_match_candidate', 'The selected journal does not match this statement entry amount and currency.');
    }
    const alreadyMatched = this.store.listStatements().some(item => item.entries.some(other => other.status === 'matched' && other.confirmedMatch?.journalId === journalId));
    if (alreadyMatched) throw ApiError.conflict('journal_already_reconciled', 'This journal is already matched to a statement entry.');
    const match = { journalId, paymentId: candidates.find(candidate => candidate.journalId === journalId).paymentId, actorId, confirmedAt: new Date().toISOString() };
    return this.store.updateStatementEntry(statementId, entryId, { status: 'matched', confirmedMatch: match });
  }
}
