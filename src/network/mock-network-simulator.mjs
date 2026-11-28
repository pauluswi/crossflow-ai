import { createHash } from 'node:crypto';
import { ApiError } from '../http/api-error.mjs';
import { createIndicativeQuote } from '../fx/mock-fx-provider.mjs';

const scenarioOutcomes = Object.freeze({
  accepted: { networkStatus: 'accepted', paymentStatus: 'Network pending', label: 'Accepted · settlement pending', reason: 'Simulator accepted the instruction; a settlement event has not arrived.' },
  pending: { networkStatus: 'pending', paymentStatus: 'Network pending', label: 'Pending acknowledgement', reason: 'Simulator returned a pending acknowledgement.' },
  timeout: { networkStatus: 'unknown', paymentStatus: 'Network pending', label: 'Timed out · outcome unknown', reason: 'Dispatch timed out after hand-off. The instruction reference is retained; do not resubmit blindly.' },
  rejected: { networkStatus: 'rejected', paymentStatus: 'Rejected', label: 'Rejected by simulator', reason: 'Configured simulator scenario rejected the instruction.' },
  returned: { networkStatus: 'returned', paymentStatus: 'Returned', label: 'Returned by simulator', reason: 'Simulator accepted and then returned the instruction.' },
  settled: { networkStatus: 'settled', paymentStatus: 'Settled', label: 'Settlement confirmed', reason: 'Configured simulator settlement event received.' },
});

function xmlEscape(value) {
  return String(value ?? '').replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]));
}

function buildPacs008(payment, quote, messageId, createdAt) {
  const endToEndId = `E2E-${payment.id}`;
  const amount = quote.targetAmount;
  const currency = quote.targetCurrency;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pacs.008.001.08">\n  <FIToFICstmrCdtTrf>\n    <GrpHdr><MsgId>${xmlEscape(messageId)}</MsgId><CreDtTm>${xmlEscape(createdAt)}</CreDtTm><NbOfTxs>1</NbOfTxs></GrpHdr>\n    <CdtTrfTxInf>\n      <PmtId><InstrId>${xmlEscape(payment.id)}</InstrId><EndToEndId>${xmlEscape(endToEndId)}</EndToEndId><TxId>${xmlEscape(messageId)}</TxId></PmtId>\n      <IntrBkSttlmAmt Ccy="${xmlEscape(currency)}">${xmlEscape(amount)}</IntrBkSttlmAmt>\n      <Dbtr><Nm>${xmlEscape(payment.debtor)}</Nm></Dbtr><DbtrAcct><Id><Othr><Id>${xmlEscape(payment.debtorAccount)}</Id></Othr></Id></DbtrAcct>\n      <DbtrAgt><FinInstnId><Nm>${xmlEscape(payment.debtorInstitution || 'Simulated debtor institution')}</Nm></FinInstnId></DbtrAgt>\n      <CdtrAgt><FinInstnId><Nm>${xmlEscape(payment.creditorInstitution || 'Simulated creditor institution')}</Nm></FinInstnId></CdtrAgt>\n      <Cdtr><Nm>${xmlEscape(payment.creditor)}</Nm></Cdtr><CdtrAcct><Id><Othr><Id>${xmlEscape(payment.creditorAccount)}</Id></Othr></Id></CdtrAcct>\n      <Purp><Prtry>${xmlEscape(payment.purpose || 'OTHR')}</Prtry></Purp><RmtInf><Ustrd>${xmlEscape(payment.remittance || payment.id)}</Ustrd></RmtInf>\n    </CdtTrfTxInf>\n  </FIToFICstmrCdtTrf>\n</Document>`;
}

export class MockNetworkSimulator {
  static scenarios() { return Object.keys(scenarioOutcomes); }

  dispatch(payment, scenarioKey, now = new Date()) {
    const outcome = scenarioOutcomes[scenarioKey];
    if (!outcome) throw ApiError.badRequest('Network scenario is not recognized.', { field: 'scenarioKey', allowedValues: MockNetworkSimulator.scenarios() });
    const routeId = payment.routeSelection.routeId;
    const referenceHash = createHash('sha256').update(`${payment.id}|${routeId}`).digest('hex').slice(0, 12).toUpperCase();
    const networkReference = `SIM-NET-${referenceHash}`;
    const messageId = `MSG-PACS008-${payment.id.slice(-6)}`;
    const quote = payment.quote || createIndicativeQuote(payment.corridor, payment.amount, now);
    const xml = buildPacs008(payment, quote, messageId, now.toISOString());
    return {
      scenarioKey,
      networkReference,
      networkStatus: outcome.networkStatus,
      paymentStatus: outcome.paymentStatus,
      label: outcome.label,
      reason: outcome.reason,
      acknowledgedAt: now.toISOString(),
      message: { type: 'pacs.008', messageId, status: 'Generated · representative XML', xml },
    };
  }
}
