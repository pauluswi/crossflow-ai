const pageContent = document.querySelector('#page-content');
const navLinks = [...document.querySelectorAll('[data-page]')];
const pageNames = { overview: 'Overview', payments: 'Payments', approvals: 'Approvals', compliance: 'Compliance', routing: 'FX & routing', reconciliation: 'Reconciliation', operations: 'Operations cases', 'ai-insights': 'AI insights', copilot: 'Operations copilot', administration: 'Administration' };
const paymentStatuses = ['Draft', 'Submitted', 'Ready for routing', 'Approval required', 'Screening review', 'Rejected', 'Settled', 'Network pending', 'Reconciliation', 'Returned'];
const corridors = ['ID → EU', 'EU → ID', 'ID → SG', 'SG → ID'];
const demoActors = {
  'USR-MAKER-01': { name: 'Aditya Rahman', initials: 'AR', role: 'Payment maker' },
  'USR-CHECKER-01': { name: 'Nadia Putri', initials: 'NP', role: 'Payment checker' },
  'USR-COMPLIANCE-01': { name: 'Rina Kusuma', initials: 'RK', role: 'Compliance analyst' },
  'USR-OPS-01': { name: 'Dimas Santoso', initials: 'DS', role: 'Payment operations' },
};
let paymentPage = 1;
let paymentRequestSequence = 0;
let currentQuote = null;
let quoteRequestSequence = 0;

const money = (value, currency = 'IDR') => new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: currency === 'IDR' ? 0 : 2, maximumFractionDigits: currency === 'IDR' ? 0 : 2 }).format(value);
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const statusClass = status => ({ 'Settled': 'settled', 'Screening review': 'review', 'Network pending': 'pending', 'Reconciliation': 'reconciliation', 'Approval required': 'approval', 'Returned': 'returned', 'Draft': 'draft', 'Submitted': 'submitted', 'Ready for routing': 'ready', 'Rejected': 'returned' }[status] || 'pending');
const toast = message => { document.querySelector('.toast')?.remove(); const node = document.createElement('div'); node.className = 'toast'; node.textContent = message; document.body.append(node); setTimeout(() => node.remove(), 2600); };

async function get(path) {
  const response = await fetch(path, { headers: { 'X-Demo-Actor': selectedActorId() } });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || 'Unable to load local simulation data.');
  return payload;
}

async function post(path, body, idempotencyKey) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': idempotencyKey, 'X-Demo-Actor': selectedActorId() },
    body: JSON.stringify(body || {}),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || 'Unable to complete this payment action.');
  return payload;
}

function selectedActorId() {
  const actorId = localStorage.getItem('crossflow-demo-actor') || 'USR-MAKER-01';
  return demoActors[actorId] ? actorId : 'USR-MAKER-01';
}

function selectedActor() { return demoActors[selectedActorId()]; }

function heading(title, subtitle, actions = '') {
  return `<div class="page-heading"><div><div class="eyebrow">PAYMENT OPERATIONS</div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div><div class="heading-actions">${actions}</div></div>`;
}

function paymentRows(rows) {
  if (!rows.length) return '<tr><td colspan="8"><div class="table-empty"><strong>No payments match these filters</strong><span>Adjust your search or clear one or more filters.</span></div></td></tr>';
  return rows.map(payment => `<tr>
    <td><button class="payment-id table-id-button" data-action="payment-detail" data-id="${escapeHtml(payment.id)}">${escapeHtml(payment.id)}</button></td>
    <td class="party-cell"><strong>${escapeHtml(payment.debtor)}</strong><small>to ${escapeHtml(payment.creditor)}</small></td>
    <td>${escapeHtml(payment.corridor)}</td><td>${money(payment.amount, payment.source)}</td>
    <td><span class="status ${statusClass(payment.status)}">${escapeHtml(payment.status)}</span></td>
    <td class="risk-${payment.risk.toLowerCase()}">${escapeHtml(payment.risk)}</td><td>${escapeHtml(payment.updated)}</td>
    <td><button class="panel-link" data-action="payment-detail" data-id="${escapeHtml(payment.id)}">View ↗</button></td>
  </tr>`).join('');
}

function paymentTable(rows, compact = false) {
  return `<div class="card table-card"><div class="panel-head"><div><div class="panel-title">${compact ? 'Recent payments' : 'Payment activity'}</div><div class="panel-subtitle">${compact ? 'Latest payment instructions across all corridors' : 'Payment instructions matching your filters'}</div></div>${compact ? '<button class="filter-button" data-page-link="payments">View all →</button>' : ''}</div>
    <table class="data-table"><thead><tr><th>Payment ID</th><th>Parties</th><th>Corridor</th><th>Amount</th><th>Status</th><th>Risk</th><th>Updated</th><th></th></tr></thead><tbody>${paymentRows(rows)}</tbody></table>
    ${compact ? '<div class="table-footer"><span>Synthetic payment sample</span><span>Local simulation</span></div>' : ''}</div>`;
}

function insightMarkup(item, showAction = true) {
  const symbol = item.tone === 'amber' ? '⌁' : item.tone === 'blue' ? '◷' : '⟲';
  return `<div class="insight-row"><div class="insight-icon ${item.tone}">${symbol}</div><div class="insight-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.detail)}</small><small><span class="payment-id">${escapeHtml(item.payment)}</span> · ${escapeHtml(item.model)}</small></div><span class="confidence">${Math.round(item.confidence * 100)}% confidence</span>${showAction ? `<button class="panel-link" data-action="ai-action" data-label="${escapeHtml(item.action)}">↗</button>` : ''}</div>`;
}

function bars(values) {
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${100 - value}`).join(' ');
  const area = `0,100 ${points} 100,100`;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Daily payment volume trend"><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#6174dc" stop-opacity=".22"/><stop offset="100%" stop-color="#6174dc" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#chartFill)"/><polyline points="${points}" fill="none" stroke="#586ed7" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${values.map((value, index) => `<circle cx="${(index / (values.length - 1)) * 100}" cy="${100 - value}" r="1.4" fill="#fff" stroke="#586ed7" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`;
}

async function renderOverview() {
  const [data, ai] = await Promise.all([get('/api/dashboard'), get('/api/ai/insights')]);
  pageContent.innerHTML = `${heading('Good morning, Aditya', 'Here’s what’s happening across your payment operations today.', '<button class="button" data-action="export">↓ &nbsp;Export report</button><button class="button primary" data-action="new-payment"><span class="plus">＋</span>New payment</button>')}
    <section class="kpi-grid"><article class="card kpi-card"><div class="kpi-top">Payments processed <span class="kpi-symbol">⇄</span></div><div class="kpi-value">${data.totals.processed}</div><div class="kpi-foot"><span class="positive">↗ 12.8%</span> vs. previous period</div></article><article class="card kpi-card"><div class="kpi-top">Total payment value <span class="kpi-symbol">◈</span></div><div class="kpi-value">${data.totals.value}</div><div class="kpi-foot"><span class="positive">↗ 8.2%</span> vs. previous period</div></article><article class="card kpi-card"><div class="kpi-top">Successful settlement <span class="kpi-symbol">✓</span></div><div class="kpi-value">${data.totals.successRate}</div><div class="kpi-foot"><span class="positive">↗ 0.6%</span> settlement success rate</div></article><article class="card kpi-card"><div class="kpi-top">Median processing time <span class="kpi-symbol">◷</span></div><div class="kpi-value">${data.totals.medianTime}</div><div class="kpi-foot">Across all active corridors</div></article></section>
    <section class="dashboard-grid"><article class="card panel"><div class="panel-head"><div><div class="panel-title">Payment volume</div><div class="panel-subtitle">Daily processed value · last 30 days</div></div><div class="chart-legend"><span><i class="legend-dot" style="background:#586ed7"></i>Volume</span><span><i class="legend-dot" style="background:#d9ddf4"></i>Previous</span></div></div><div class="chart-wrap">${bars(data.volumes)}</div><div class="chart-labels"><span>Oct 28</span><span>Nov 03</span><span>Nov 09</span><span>Nov 15</span><span>Nov 21</span><span>Nov 27</span></div></article>
      <article class="card panel"><div class="panel-head"><div><div class="panel-title">Corridor distribution</div><div class="panel-subtitle">Payment value by destination corridor</div></div><button class="panel-link" data-page-link="payments">Details →</button></div>${data.corridors.map(corridor => `<div class="corridor-row"><div><div class="corridor-name">${escapeHtml(corridor.name)}</div><div class="corridor-stat"><strong>${escapeHtml(corridor.value)}</strong> · ${corridor.count} payments</div></div><div class="corridor-share">${corridor.share}%</div><div class="progress"><span style="width:${corridor.share}%;background:${corridor.color}"></span></div></div>`).join('')}</article></section>
    <section class="dashboard-grid"><article class="card panel"><div class="panel-head"><div><div class="panel-title">Needs your attention</div><div class="panel-subtitle">Items across operational queues</div></div><button class="panel-link" data-page-link="operations">View all queues →</button></div><div class="queue-grid">${data.queues.map(queue => `<a class="queue-tile" href="#${queue.href}" data-page-link="${queue.href}"><span class="mini-arrow">↗</span><div class="queue-label">${escapeHtml(queue.label)}</div><div class="queue-count tone-${queue.tone}">${queue.count}</div></a>`).join('')}</div></article><article class="card panel"><div class="panel-head"><div><div class="panel-title">AI operational signals</div><div class="panel-subtitle">Advisory insights · human review required</div></div><button class="panel-link" data-page-link="ai-insights">All insights →</button></div>${ai.slice(0, 2).map(item => insightMarkup(item, false)).join('')}</article></section>
    ${paymentTable(data.payments, true)}`;
}

function paymentFilterMarkup() {
  return `<form class="payment-filter-bar" id="payment-filters"><label class="search-box">⌕ <input id="filter-query" name="q" placeholder="Search ID, company, route" aria-label="Search payments"></label>
    <select class="select-control" id="filter-corridor" name="corridor"><option value="">All corridors</option>${corridors.map(corridor => `<option value="${escapeHtml(corridor)}">${escapeHtml(corridor)}</option>`).join('')}</select>
    <select class="select-control" id="filter-status" name="status"><option value="">All statuses</option>${paymentStatuses.map(status => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join('')}</select>
    <label class="date-filter">From <input type="date" name="from" aria-label="From date"></label><label class="date-filter">To <input type="date" name="to" aria-label="To date"></label>
    <button class="filter-button" type="button" data-action="clear-payment-filters">Clear filters</button></form>`;
}

async function loadPaymentResults(page = 1) {
  paymentPage = page;
  const form = document.querySelector('#payment-filters');
  const params = new URLSearchParams(new FormData(form));
  params.set('page', String(page));
  params.set('pageSize', '5');
  const sequence = ++paymentRequestSequence;
  const results = document.querySelector('#payment-results');
  results.innerHTML = '<div class="card table-card table-state">Loading payments…</div>';
  try {
    const result = await get(`/api/payments?${params}`);
    if (sequence !== paymentRequestSequence) return;
    results.innerHTML = renderPaymentResults(result);
  } catch (error) {
    if (sequence !== paymentRequestSequence) return;
    results.innerHTML = `<div class="card table-state error-state"><strong>Could not load payments</strong><span>${escapeHtml(error.message)}</span><button class="button" data-action="retry-payments">Try again</button></div>`;
  }
}

function renderPaymentResults(result) {
  const first = result.total ? (result.page - 1) * result.pageSize + 1 : 0;
  const last = Math.min(result.page * result.pageSize, result.total);
  const pageButtons = `<button class="page-button" data-action="payment-page" data-page="${Math.max(1, result.page - 1)}" ${result.page <= 1 ? 'disabled' : ''}>‹</button><span>Page ${result.page} of ${Math.max(result.totalPages, 1)}</span><button class="page-button" data-action="payment-page" data-page="${Math.min(result.totalPages, result.page + 1)}" ${result.page >= result.totalPages ? 'disabled' : ''}>›</button>`;
  return `<div class="card table-card"><div class="panel-head"><div><div class="panel-title">Payment activity</div><div class="panel-subtitle">Payment instructions matching your filters</div></div>${selectedActor().role === 'Payment operations' ? '<button class="filter-button" data-action="reset-demo">↻ Reset demo</button>' : ''}</div>
    <table class="data-table"><thead><tr><th>Payment ID</th><th>Parties</th><th>Corridor</th><th>Amount</th><th>Status</th><th>Risk</th><th>Updated</th><th></th></tr></thead><tbody>${paymentRows(result.items)}</tbody></table>
    <div class="table-footer"><span>Showing ${first}–${last} of ${result.total} payments · Synthetic dataset</span><div class="pagination">${pageButtons}</div></div></div>`;
}

async function renderPayments() {
  pageContent.innerHTML = `${heading('Payments', 'Search, monitor, and investigate payment instructions across every corridor.', '<button class="button" data-action="export">↓ &nbsp;Export</button><button class="button primary" data-action="new-payment"><span class="plus">＋</span>New payment</button>')}${paymentFilterMarkup()}<div id="payment-results"></div>`;
  await loadPaymentResults(1);
}

const corridorCurrencies = { 'ID → EU': ['IDR', 'EUR'], 'EU → ID': ['EUR', 'IDR'], 'ID → SG': ['IDR', 'SGD'], 'SG → ID': ['SGD', 'IDR'] };

function renderPaymentInitiation() {
  currentQuote = null;
  const today = new Date().toISOString().slice(0, 10);
  pageContent.innerHTML = `${heading('New cross-border payment', 'Enter payment details, review the simulated quote, then save a draft or submit for processing.', '<button class="button" data-page-link="payments">Cancel</button>')}
    <div class="init-steps"><span class="step active"><b>1</b> Payment details</span><i></i><span class="step"><b>2</b> Review quote</span><i></i><span class="step"><b>3</b> Submit</span></div>
    <div class="init-grid"><form id="payment-init-form" class="init-form">
      <section class="card detail-card"><div class="panel-title">Payment route</div><div class="panel-subtitle">Choose one of the four configured corridor directions.</div><div class="form-grid one-col"><label class="form-field"><span>Corridor <em>*</em></span><select name="corridor" id="init-corridor" required>${corridors.map((corridor,index)=>`<option value="${corridor}" ${index===0?'selected':''}>${corridor} · ${corridorCurrencies[corridor][0]} to ${corridorCurrencies[corridor][1]}</option>`).join('')}</select></label><div class="currency-hint" id="currency-hint">Source currency <strong>IDR</strong><span>→</span> Beneficiary currency <strong>EUR</strong></div></div></section>
      <section class="card detail-card"><div class="panel-title">Payment parties</div><div class="panel-subtitle">Use synthetic names and account references for this local demo.</div><div class="form-grid"><label class="form-field"><span>Debtor name <em>*</em></span><input name="debtor" maxlength="120" required placeholder="Company or organization"></label><label class="form-field"><span>Creditor name <em>*</em></span><input name="creditor" maxlength="120" required placeholder="Beneficiary name"><small>Type “watchlist” or use account suffix 9999 to demonstrate screening review.</small></label><label class="form-field"><span>Debtor account reference <em>*</em></span><input name="debtorAccount" required minlength="6" maxlength="34" placeholder="Synthetic account or IBAN"></label><label class="form-field"><span>Creditor account reference <em>*</em></span><input name="creditorAccount" required minlength="6" maxlength="34" placeholder="Synthetic account or IBAN"></label><label class="form-field"><span>Debtor institution <em>*</em></span><input name="debtorInstitution" maxlength="120" required placeholder="Sending institution"></label><label class="form-field"><span>Creditor institution <em>*</em></span><input name="creditorInstitution" maxlength="120" required placeholder="Receiving institution"></label></div></section>
      <section class="card detail-card"><div class="panel-title">Transfer details</div><div class="panel-subtitle">Corridor limits and currency precision are validated when you request a quote. Large payments may require checker approval.</div><div class="form-grid"><label class="form-field"><span>Sender amount <em>*</em></span><div class="input-with-suffix"><input name="amount" id="init-amount" inputmode="decimal" required placeholder="0.00"><span id="amount-currency">IDR</span></div><small id="amount-limit">Minimum IDR 1,000,000</small></label><label class="form-field"><span>Purpose code <em>*</em></span><select name="purpose" required><option value="GDDS">GDDS · Goods</option><option value="SUPP">SUPP · Supplier payment</option><option value="SALA">SALA · Salary</option><option value="INTC">INTC · Intra-company</option><option value="OTHR">OTHR · Other</option></select></label><label class="form-field"><span>Requested execution date <em>*</em></span><input type="date" name="requestedExecutionDate" min="${today}" value="${today}" required></label><label class="form-field"><span>Remittance information</span><input name="remittance" maxlength="140" placeholder="Invoice or payment reference"><small>Up to 140 characters</small></label></div></section>
      <div class="form-error" id="init-error" role="alert" hidden></div><div class="init-actions"><button type="button" class="button" data-action="save-draft">Save draft</button><button type="button" class="button primary" data-action="submit-new-payment">Submit payment →</button></div>
    </form><aside class="init-side"><section class="card detail-card quote-card"><div class="quote-heading"><span class="quote-icon">◈</span><div><div class="panel-title">Simulated FX quote</div><div class="panel-subtitle">Indicative · non-executable</div></div><span class="quote-state" id="quote-state">Updating</span></div><div id="quote-content" class="quote-content"><div class="quote-skeleton">Enter an amount to calculate a local quote.</div></div><button class="button quote-refresh" data-action="request-quote">↻ &nbsp;Get simulated quote</button><div class="quote-disclaimer">Rates and fees are synthetic examples. No live market data or liquidity provider is used.</div></section><section class="card detail-card"><div class="panel-title">Before you submit</div><ul class="checklist"><li>Payment fields and account formats are checked.</li><li>Account references are masked in stored demo records.</li><li>Submitting records your instruction for the next workflow stage.</li><li>This local slice does not dispatch funds.</li></ul></section></aside></div>`;
  updateCurrencyLabels();
  requestQuote();
}

function updateCurrencyLabels() {
  const corridor = document.querySelector('#init-corridor')?.value;
  if (!corridor) return;
  const [source, target] = corridorCurrencies[corridor];
  document.querySelector('#currency-hint').innerHTML = `Source currency <strong>${source}</strong><span>→</span> Beneficiary currency <strong>${target}</strong>`;
  document.querySelector('#amount-currency').textContent = source;
  document.querySelector('#init-amount').placeholder = source === 'IDR' ? '250000000' : '1,250.00';
  document.querySelector('#amount-limit').textContent = `Minimum ${source} ${source === 'IDR' ? '1,000,000' : source === 'EUR' ? '1.00' : '10.00'}`;
}

function currentQuoteParams() {
  const corridor = document.querySelector('#init-corridor').value;
  const amount = document.querySelector('#init-amount').value.trim();
  return { corridor, amount };
}

async function requestQuote() {
  const { corridor, amount } = currentQuoteParams();
  const state = document.querySelector('#quote-state');
  const content = document.querySelector('#quote-content');
  const button = document.querySelector('[data-action="request-quote"]');
  const requestSequence = ++quoteRequestSequence;
  currentQuote = null;
  if (!amount) {
    button.disabled = false;
    state.textContent = 'Amount required';
    content.innerHTML = '<div class="quote-skeleton">Enter an amount to calculate fees and beneficiary value.</div>';
    return;
  }
  state.textContent = 'Calculating';
  button.disabled = true;
  try {
    const params = new URLSearchParams({ corridor, amount });
    const result = await get(`/api/fx/quote?${params}`);
    if (requestSequence !== quoteRequestSequence) return;
    currentQuote = result.quote;
    state.textContent = 'Quote ready';
    content.innerHTML = `<div class="quote-amount"><span>Beneficiary receives</span><strong>${money(currentQuote.targetAmount, currentQuote.targetCurrency)}</strong><small>${currentQuote.targetCurrency}</small></div><div class="quote-line"><span>Sender amount</span><strong>${money(currentQuote.sourceAmount, currentQuote.sourceCurrency)}</strong></div><div class="quote-line"><span>Transfer fee</span><strong>${money(currentQuote.feeAmount, currentQuote.sourceCurrency)}</strong></div><div class="quote-line total"><span>Total debit</span><strong>${money(currentQuote.totalDebit, currentQuote.sourceCurrency)}</strong></div><div class="quote-rate"><span>Indicative rate</span><strong>1 ${currentQuote.sourceCurrency} = ${currentQuote.rate} ${currentQuote.targetCurrency}</strong></div><div class="quote-expiry">${escapeHtml(currentQuote.quoteId)} · valid until ${escapeHtml(formatDateTime(currentQuote.validUntil))}</div>`;
  } catch (error) {
    if (requestSequence !== quoteRequestSequence) return;
    state.textContent = 'Quote unavailable';
    content.innerHTML = `<div class="quote-error">${escapeHtml(error.message)}</div>`;
  } finally {
    if (requestSequence === quoteRequestSequence) button.disabled = false;
  }
}

async function createPaymentDraft(submitAfterCreate) {
  const form = document.querySelector('#payment-init-form');
  if (!form.reportValidity()) return;
  const payload = Object.fromEntries(new FormData(form));
  const quoteParams = currentQuoteParams();
  if (!currentQuote || normalizeAmountForComparison(currentQuote.sourceAmount) !== normalizeAmountForComparison(quoteParams.amount) || currentQuote.sourceCurrency !== corridorCurrencies[quoteParams.corridor][0]) {
    await requestQuote();
    if (!currentQuote) return;
  }
  const error = document.querySelector('#init-error');
  error.hidden = true;
  document.querySelectorAll('.init-actions button').forEach(button => { button.disabled = true; });
  try {
    const created = await post('/api/payments', payload, `create:${crypto.randomUUID()}`);
    let payment = created.payment;
    if (submitAfterCreate) {
      payment = await post(`/api/payments/${encodeURIComponent(payment.id)}/submit`, {}, `submit:${crypto.randomUUID()}`);
      toast('Payment submitted. It remains in the local simulation.');
    } else toast('Payment draft saved.');
    location.hash = `payments/${encodeURIComponent(payment.id)}`;
  } catch (requestError) {
    error.textContent = requestError.message;
    error.hidden = false;
  } finally {
    document.querySelectorAll('.init-actions button').forEach(button => { button.disabled = false; });
  }
}

function normalizeAmountForComparison(value) {
  if (!value.includes('.')) return value.replace(/^0+(?=\d)/, '');
  return value.replace(/0+$/, '').replace(/\.$/, '').replace(/^0+(?=\d)/, '');
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value)) + ' UTC';
}

function renderPaymentDetailView(payment) {
  const amount = money(payment.amount, payment.source);
  const canReturn = payment.status === 'Settled' && Boolean(payment.settlementJournalId) && selectedActor().role === 'Payment operations';
  const detailActions = payment.status === 'Draft' && selectedActorId() === payment.createdBy
    ? `<button class="button" data-action="refresh-payment-quote" data-id="${escapeHtml(payment.id)}">↻ &nbsp;Refresh quote</button><button class="button primary" data-action="submit-existing-payment" data-id="${escapeHtml(payment.id)}">Submit draft →</button>`
    : `${canReturn ? `<button class="button" data-action="open-return-dialog">Process return</button>` : ''}<button class="button" data-page-link="payments">← &nbsp;Back to payments</button>`;
  const timeline = payment.timeline.map(event => `<li class="timeline-item"><span class="timeline-marker"></span><div class="timeline-event"><div class="timeline-event-top"><strong>${escapeHtml(event.label)}</strong><time>${escapeHtml(formatDateTime(event.occurredAt))}</time></div><p>${escapeHtml(event.reason)}</p><div class="timeline-meta">${escapeHtml(event.actorId)} · ${escapeHtml(event.correlationId)}</div></div></li>`).join('');
  const messages = payment.messages.map(message => `<div class="message-row"><div class="message-type">${escapeHtml(message.type)}</div><div class="message-details"><strong>${escapeHtml(message.messageId)}</strong><small>${escapeHtml(message.direction)} · ${escapeHtml(message.status)}${message.networkReference ? ` · ${escapeHtml(message.networkReference)}` : ''}</small></div><span class="message-badge">SIM</span></div>`).join('');
  pageContent.innerHTML = `${heading(payment.id, `${payment.corridor} · Updated ${escapeHtml(payment.updated)}`, detailActions)}
    <div class="detail-status-banner"><div><span class="status ${statusClass(payment.status)}">${escapeHtml(payment.status)}</span><span class="detail-banner-copy">Payment instruction · <strong>${escapeHtml(payment.networkInstruction?.scenarioKey || payment.scenario)} scenario</strong></span></div><span class="simulation-tag"><i></i> SIMULATED PAYMENT</span></div>
    <div class="detail-grid"><div class="detail-main">
      <section class="card detail-card"><div class="detail-section-heading"><div><div class="panel-title">Payment overview</div><div class="panel-subtitle">Instruction and party information</div></div><span class="detail-risk risk-${payment.risk.toLowerCase()}">● &nbsp;${escapeHtml(payment.risk)} risk</span></div>
        <div class="amount-block"><span>Sender amount</span><strong>${escapeHtml(amount)}</strong><small>Beneficiary currency: ${escapeHtml(payment.target)}${payment.quote ? ` · receives ${money(payment.quote.targetAmount, payment.quote.targetCurrency)}` : ''}</small></div>
        <div class="party-grid"><div class="party-card"><span class="detail-label">FROM · DEBTOR</span><strong>${escapeHtml(payment.debtor)}</strong><small>${escapeHtml(payment.debtorAccount || 'Account masked')} · ${escapeHtml(payment.debtorInstitution || payment.source)}</small></div><div class="party-card"><span class="detail-label">TO · CREDITOR</span><strong>${escapeHtml(payment.creditor)}</strong><small>${escapeHtml(payment.creditorAccount || 'Account masked')} · ${escapeHtml(payment.creditorInstitution || payment.target)}</small></div></div>
        <div class="detail-fields"><div><span class="detail-label">PAYMENT ID</span><strong>${escapeHtml(payment.id)}</strong></div><div><span class="detail-label">CORRIDOR</span><strong>${escapeHtml(payment.corridor)}</strong></div><div><span class="detail-label">CREATED</span><strong>${escapeHtml(formatDateTime(payment.createdAt))}</strong></div><div><span class="detail-label">LAST UPDATED</span><strong>${escapeHtml(formatDateTime(payment.updatedAt))}</strong></div></div>
      </section>
      <section class="card detail-card"><div class="detail-section-heading"><div><div class="panel-title">Payment timeline</div><div class="panel-subtitle">Recorded lifecycle events for this deterministic scenario</div></div><span class="timeline-count">${payment.timeline.length} events</span></div><ol class="timeline">${timeline}</ol></section>
    </div><aside class="detail-side">
      ${payment.quote ? `<section class="card detail-card"><div class="panel-title">FX quote snapshot</div><div class="panel-subtitle">Simulated indicative quote · ${escapeHtml(payment.quote.quoteId)}</div><div class="quote-line"><span>Transfer fee</span><strong>${money(payment.quote.feeAmount, payment.quote.sourceCurrency)}</strong></div><div class="quote-line"><span>Total debit</span><strong>${money(payment.quote.totalDebit, payment.quote.sourceCurrency)}</strong></div><div class="quote-line"><span>Beneficiary amount</span><strong>${money(payment.quote.targetAmount, payment.quote.targetCurrency)}</strong></div><div class="quote-rate"><span>Rate</span><strong>1 ${payment.quote.sourceCurrency} = ${payment.quote.rate} ${payment.quote.targetCurrency}</strong></div><div class="detail-note">${payment.quote.simulated ? 'Simulated · ' : ''}Valid until ${escapeHtml(formatDateTime(payment.quote.validUntil))}</div></section>` : ''}
      <section class="card detail-card"><div class="panel-title">Route decision</div><div class="panel-subtitle">Deterministic simulator route</div><div class="route-summary"><span class="route-icon">⌁</span><div><strong>${escapeHtml(payment.route)}</strong><small>${escapeHtml(payment.corridor)} · local route mock</small></div></div>${payment.routeSelection ? `<div class="detail-note">Selected by ${escapeHtml(payment.routeSelection.actorId)} · ${escapeHtml(payment.routeSelection.estimatedSettlement)} · fee ${money(payment.routeSelection.feeAmount, payment.routeSelection.feeCurrency)}${payment.routeSelection.manualOverride ? ` · override: ${escapeHtml(payment.routeSelection.reason)}` : ''}</div>` : `<div class="detail-note">Route information represents a configured demo fixture. No external network is contacted.</div>`}${payment.status === 'Ready for routing' ? `<button class="panel-link" data-action="open-routing" data-id="${escapeHtml(payment.id)}">Compare routes &amp; dispatch →</button>` : ''}</section>
      ${payment.networkInstruction ? `<section class="card detail-card"><div class="panel-title">Network simulator</div><div class="panel-subtitle">${escapeHtml(payment.networkInstruction.label)}</div><div class="route-summary"><span class="route-icon">↗</span><div><strong>${escapeHtml(payment.networkInstruction.networkReference)}</strong><small>${escapeHtml(payment.networkInstruction.scenarioKey)} · ${escapeHtml(payment.networkInstruction.networkStatus)}</small></div></div><div class="detail-note">${escapeHtml(payment.networkInstruction.reason)}${payment.caseId ? ` · Investigation case ${escapeHtml(payment.caseId)}` : ''}</div>${payment.networkInstruction.networkStatus === 'unknown' ? `<button class="button" data-action="query-network-status" data-id="${escapeHtml(payment.id)}">Query simulator status</button>` : ''}<details class="xml-preview"><summary>View representative pacs.008 XML</summary><pre>${escapeHtml(payment.networkInstruction.message.xml)}</pre></details></section>` : ''}
      <section class="card detail-card"><div class="detail-section-heading"><div><div class="panel-title">Message references</div><div class="panel-subtitle">Representative ISO 20022 identifiers</div></div></div>${messages}<div class="detail-note">Message references are synthetic. XML generation and schema validation are planned separately.</div></section>
      <section class="card detail-card"><div class="panel-title">Risk context</div><div class="panel-subtitle">Rule result from the local fixture</div><div class="risk-context"><span class="risk-dot risk-${payment.risk.toLowerCase()}"></span><div><strong>${escapeHtml(payment.risk)} risk</strong><small>${payment.risk === 'Elevated' ? 'Amount and policy fixture requires checker review.' : payment.risk === 'Review' ? 'Synthetic screening fixture requires analyst review.' : 'No elevated rule signal in this synthetic scenario.'}</small></div></div><button class="panel-link" data-page-link="ai-insights">View AI insights →</button></section>
    </aside></div>${canReturn ? `<dialog class="decision-dialog" id="return-dialog"><div class="dialog-heading"><div class="dialog-icon">↩</div><div><strong>Process payment return</strong><small>${escapeHtml(payment.id)} · ${escapeHtml(payment.settlementJournalId)}</small></div><button class="dialog-close" data-action="close-return-dialog" aria-label="Close dialog">×</button></div><label class="form-field" for="return-reason"><span>Return reason <em>*</em></span><textarea id="return-reason" minlength="5" maxlength="500" required placeholder="Record the return reason."></textarea><small>5–500 characters · reversal journal is appended; original journal remains unchanged</small></label><div class="form-error" id="return-error" role="alert" hidden></div><div class="dialog-actions"><button class="button" data-action="close-return-dialog">Cancel</button><button class="button primary" data-action="confirm-return" data-id="${escapeHtml(payment.id)}">Process return</button></div></dialog>` : ''}`;
}

async function loadPaymentDetail(id) {
  const payment = await get(`/api/payments/${encodeURIComponent(id)}`);
  renderPaymentDetailView(payment);
}

function reviewQueueHtml(payments, kind) {
  const approvals = kind === 'approval';
  const canDecide = approvals ? selectedActor().role === 'Payment checker' : selectedActor().role === 'Compliance analyst';
  const title = approvals ? 'Pending approvals' : 'Screening review queue';
  const instructions = approvals
    ? 'Checker approval is required for policy-threshold payments. The maker cannot approve their own instruction.'
    : 'Review synthetic screening signals and record a reasoned analyst disposition.';
  const rows = payments.length ? payments.map(payment => `<tr>
    <td><button class="payment-id table-id-button" data-action="payment-detail" data-id="${escapeHtml(payment.id)}">${escapeHtml(payment.id)}</button><small class="queue-subline">${escapeHtml(payment.corridor)}</small></td>
    <td class="party-cell"><strong>${escapeHtml(payment.debtor)}</strong><small>to ${escapeHtml(payment.creditor)}</small></td>
    <td>${money(payment.amount, payment.source)}</td>
    <td><strong>${escapeHtml(demoActors[payment.createdBy]?.name || payment.createdBy || 'USR-MAKER-01')}</strong><small class="queue-subline">${approvals ? 'Creator · maker' : escapeHtml(payment.caseId || 'Case pending')}</small></td>
    <td>${approvals ? `<span class="status approval">Approval required</span>` : (payment.screening?.signals || []).map(signal => `<span class="signal-tag">${escapeHtml(signal)}</span>`).join('')}</td>
    <td><div class="decision-actions">${!canDecide ? '<span class="view-only">View only</span>' : approvals ? `<button class="button primary compact-button" data-action="open-decision" data-kind="approval" data-decision="approve" data-id="${escapeHtml(payment.id)}">Approve</button><button class="button compact-button" data-action="open-decision" data-kind="approval" data-decision="reject" data-id="${escapeHtml(payment.id)}">Reject</button>` : `<button class="button primary compact-button" data-action="open-decision" data-kind="screening" data-decision="clear" data-id="${escapeHtml(payment.id)}">Clear</button><button class="button compact-button" data-action="open-decision" data-kind="screening" data-decision="reject" data-id="${escapeHtml(payment.id)}">Reject</button>`}</div></td>
  </tr>`).join('') : '<tr><td colspan="6"><div class="table-empty"><strong>Queue is clear</strong><span>No payments are waiting for this decision.</span></div></td></tr>';
  const modal = `<dialog class="decision-dialog" id="decision-dialog"><div class="dialog-heading"><div class="dialog-icon">✓</div><div><strong id="decision-title">Record decision</strong><small id="decision-subtitle">Payment</small></div><button class="dialog-close" data-action="close-decision" aria-label="Close dialog">×</button></div><label class="form-field" for="decision-reason"><span>Decision reason <em>*</em></span><textarea id="decision-reason" minlength="5" maxlength="500" required placeholder="Record the evidence or rationale for your decision."></textarea><small>5–500 characters · saved to the payment audit timeline</small></label><div class="form-error" id="decision-error" role="alert" hidden></div><div class="dialog-actions"><button class="button" data-action="close-decision">Cancel</button><button class="button primary" data-action="confirm-decision">Record decision</button></div></dialog>`;
  return `${heading(title, instructions)}<div class="ai-disclaimer">Local role: <strong>${escapeHtml(selectedActor().role)}</strong>. This decision is recorded with the actor, reason, and timestamp. It does not dispatch funds.</div><div class="card table-card"><table class="data-table"><thead><tr><th>Payment</th><th>Parties</th><th>Amount</th><th>Maker / case</th><th>${approvals ? 'Policy' : 'Screening signals'}</th><th>Decision</th></tr></thead><tbody>${rows}</tbody></table><div class="table-footer"><span>${payments.length} item${payments.length === 1 ? '' : 's'} · synthetic local queue</span><span>Human disposition required</span></div></div>${modal}`;
}

function roleRequiredPage(role, page) {
  const title = pageNames[page];
  pageContent.innerHTML = `${heading(title, 'Choose the matching local demo role from the profile menu to access this queue.')}<div class="card page-panel role-notice"><div class="panel-title">Role required</div><p>This workbench is available to the ${role} role. The backend checks this role for queue access and decision commands.</p><label class="form-field"><span>Switch demo role</span><select id="role-shortcut">${Object.entries(demoActors).map(([id, actor]) => `<option value="${id}" ${id === selectedActorId() ? 'selected' : ''}>${escapeHtml(actor.role)}</option>`).join('')}</select></label></div>`;
}

async function renderApprovalQueue() {
  if (!['Payment checker', 'Payment operations'].includes(selectedActor().role)) {
    roleRequiredPage('Payment checker or operations', 'approvals');
    return;
  }
  const payments = await get('/api/approvals/queue');
  pageContent.innerHTML = reviewQueueHtml(payments, 'approval');
}

async function renderComplianceQueue() {
  if (!['Compliance analyst', 'Payment operations'].includes(selectedActor().role)) {
    roleRequiredPage('Compliance analyst or operations', 'compliance');
    return;
  }
  const payments = await get('/api/compliance/reviews');
  pageContent.innerHTML = reviewQueueHtml(payments, 'screening');
}

async function renderRoutingQueue() {
  if (selectedActor().role !== 'Payment operations') {
    roleRequiredPage('Payment operations', 'routing');
    return;
  }
  const result = await get('/api/payments?status=Ready%20for%20routing&pageSize=25');
  const rows = result.items.length ? result.items.map(payment => `<tr><td><button class="payment-id table-id-button" data-action="payment-detail" data-id="${escapeHtml(payment.id)}">${escapeHtml(payment.id)}</button></td><td class="party-cell"><strong>${escapeHtml(payment.debtor)}</strong><small>to ${escapeHtml(payment.creditor)}</small></td><td>${escapeHtml(payment.corridor)}</td><td>${money(payment.amount, payment.source)}</td><td>${payment.routeSelection ? `<span class="status ready">${escapeHtml(payment.routeSelection.routeName)}</span>` : '<span class="status submitted">Awaiting route evaluation</span>'}</td><td><button class="button primary compact-button" data-action="route-evaluate" data-id="${escapeHtml(payment.id)}">Compare routes →</button></td></tr>`).join('') : '<tr><td colspan="6"><div class="table-empty"><strong>No payments ready for routing</strong><span>Clear any required compliance review and checker approval first.</span></div></td></tr>';
  pageContent.innerHTML = `${heading('FX & routing', 'Compare eligible local routes, select a policy route, then run a deterministic network scenario.')}<div class="ai-disclaimer">A payment can only be routed after screening and approval controls are clear. Network dispatch is a local simulation.</div><div class="card table-card"><table class="data-table"><thead><tr><th>Payment</th><th>Parties</th><th>Corridor</th><th>Amount</th><th>Selected route</th><th></th></tr></thead><tbody>${rows}</tbody></table><div class="table-footer"><span>${result.total} ready payment${result.total === 1 ? '' : 's'}</span><span>Policy eligibility is deterministic</span></div></div>`;
}

function routeAdviceMarkup(item) {
  return `<div class="route-advice-copy"><span class="simulation-tag">ADVISORY · ${escapeHtml(item.modelVersion)}</span><p>${escapeHtml(item.explanation || 'No eligible route is available to recommend.')}</p>${item.recommendation ? `<strong>${escapeHtml(item.recommendation.routeName)}</strong><small>${money(item.recommendation.feeAmount, item.recommendation.feeCurrency)} · ${escapeHtml(item.recommendation.estimatedSettlement)} · ${item.recommendation.fxImpactBps} bps FX impact · ${item.recommendation.score}/100 weighted score</small>` : ''}<div class="route-advice-rankings">${item.candidateScores.map(candidate => `<span>${escapeHtml(candidate.routeName)} <b>${candidate.score}</b></span>`).join('')}</div><small>Confidence ${Math.round((item.confidence || 0) * 100)}% · Operations must select a route explicitly.</small></div>`;
}

async function renderRouteEvaluation(paymentId) {
  if (selectedActor().role !== 'Payment operations') {
    roleRequiredPage('Payment operations', 'routing');
    return;
  }
  const objective = 'balanced';
  const [payment, evaluation, advice] = await Promise.all([get(`/api/payments/${encodeURIComponent(paymentId)}`), get(`/api/payments/${encodeURIComponent(paymentId)}/routes`), get(`/api/payments/${encodeURIComponent(paymentId)}/route-advice?objective=${objective}`)]);
  const cards = evaluation.candidates.map(route => `<article class="card route-card ${route.eligible ? '' : 'ineligible'} ${evaluation.selection?.routeId === route.id ? 'selected' : ''}" data-route-id="${escapeHtml(route.id)}"><div class="route-card-head"><div><span class="route-icon">⌁</span><div><h3>${escapeHtml(route.name)}</h3><small>${escapeHtml(route.id)}</small></div></div><div class="route-badges">${route.id === evaluation.recommendedRouteId ? '<span class="recommended-pill">POLICY PICK</span>' : ''}${route.id === advice.recommendation?.routeId ? '<span class="ai-route-pill">AI ADVISORY</span>' : ''}</div></div><div class="route-metrics"><div><span>Estimated fee</span><strong>${money(route.feeAmount, route.feeCurrency)}</strong></div><div><span>Settlement estimate</span><strong>${escapeHtml(route.estimatedSettlement)}</strong></div><div><span>FX impact</span><strong>${route.fxImpactBps} bps</strong></div><div><span>Cut-off</span><strong>${escapeHtml(route.cutOff)}</strong></div></div><ul class="route-reasons">${route.reasonCodes.map(reason => `<li>${escapeHtml(reason)}</li>`).join('')}</ul>${route.eligible ? `<button class="button ${route.id === evaluation.selection?.routeId ? '' : 'primary'} route-select-button" data-action="select-route" data-id="${escapeHtml(paymentId)}" data-route-id="${escapeHtml(route.id)}">${evaluation.selection?.routeId === route.id ? 'Selected route' : 'Select this route'}</button>` : '<span class="ineligible-label">Not eligible for this payment</span>'}</article>`).join('');
  const selected = evaluation.selection;
  const scenarios = ['settled', 'accepted', 'pending', 'timeout', 'rejected', 'returned'];
  pageContent.innerHTML = `${heading(`Route comparison · ${payment.id}`, `${payment.corridor} · ${money(payment.amount, payment.source)} · controls cleared`, '<button class="button" data-page-link="routing">← &nbsp;Ready payments</button>')}<div class="ai-disclaimer">Deterministic policy controls eligibility. The AI adviser only ranks eligible candidates; operations must select a route. Manual override requires a reason.</div><section class="card route-advice-card"><div class="route-advice-heading"><div><div class="panel-title">Route recommendation and explanation</div><div class="panel-subtitle">Compare eligible routes using an explicit objective.</div></div><select class="select-control" id="route-objective"><option value="balanced">Balanced</option><option value="lowest_cost">Lowest cost</option><option value="fastest">Fastest settlement</option><option value="lowest_fx">Lowest FX impact</option></select></div><div id="route-advisor-content">${routeAdviceMarkup(advice)}</div></section><div class="route-candidate-grid">${cards}</div><div class="route-controls"><section class="card detail-card"><div class="panel-title">Manual override reason</div><div class="panel-subtitle">Required only when selecting a route other than the policy pick.</div><input class="route-reason-input" id="route-reason" maxlength="500" placeholder="Explain why you selected another eligible route"></section><section class="card detail-card"><div class="panel-title">Network simulator scenario</div><div class="panel-subtitle">The scenario key makes this local outcome deterministic.</div><div class="dispatch-controls"><select class="select-control" id="network-scenario">${scenarios.map(scenario => `<option value="${scenario}">${scenario === 'settled' ? 'Accepted and settled' : scenario[0].toUpperCase() + scenario.slice(1)}</option>`).join('')}</select><button class="button primary" data-action="dispatch-network" data-id="${escapeHtml(paymentId)}" ${selected ? '' : 'disabled'}>Dispatch selected route →</button></div><div class="detail-note">Dispatch is idempotent. If a timeout occurs, query its simulator reference; do not resubmit the instruction.</div></section></div>`;
}

async function renderAI() {
  const [rows, riskResponse] = await Promise.all([get('/api/ai/insights'), get('/api/ai/risk-assessments')]);
  const auditResponse = ['Payment operations', 'Compliance analyst'].includes(selectedActor().role) ? await get('/api/ai/audit') : null;
  const riskCards = riskResponse.assessments.map(item => `<article class="card risk-assessment-card"><div class="risk-assessment-head"><div><strong>${escapeHtml(item.paymentId)}</strong><small>${escapeHtml(item.modelVersion)} · ${escapeHtml(item.featureSchemaVersion)}</small></div><span class="risk-score risk-${escapeHtml(item.band)}">${item.score} · ${escapeHtml(item.band)}</span></div><div class="risk-meter"><i style="width:${item.score}%"></i></div><p>${escapeHtml(item.rationale)}</p>${item.signals.length ? `<ul class="risk-signal-list">${item.signals.map(signal => `<li><strong>${escapeHtml(signal.label)}</strong><small>+${signal.contribution} · ${escapeHtml(signal.code)}${signal.observed ? ` · observed ${escapeHtml(signal.observed)}${signal.currency ? ` ${escapeHtml(signal.currency)}` : ''}` : ''}${signal.observedCount ? ` · ${signal.observedCount} related payments` : ''}</small></li>`).join('')}</ul>` : '<small>No rule signals triggered.</small>'}<div class="ai-meta"><span>${Math.round(item.confidence * 100)}% confidence</span><span>Advisory only</span><span>${escapeHtml(formatDateTime(item.assessedAt))}</span></div></article>`).join('');
  const auditRows = auditResponse?.records.slice(0, 12).map(record => {
    const outputSummary = record.output.band ? `${record.output.band} · ${record.output.score}` : (record.output.title || record.output.detail || record.useCase);
    return `<tr><td>${escapeHtml(formatDateTime(record.createdAt))}</td><td>${escapeHtml(record.paymentId || '—')}</td><td>${escapeHtml(record.actorId)}</td><td>${escapeHtml(record.provider)}<small>${escapeHtml(record.model)} · ${escapeHtml(record.modelVersion)}</small></td><td>${escapeHtml(outputSummary)}</td><td>${Math.round(record.confidence * 100)}%</td></tr>`;
  }).join('') || '';
  const refreshButton = ['Payment operations', 'Compliance analyst'].includes(selectedActor().role) ? '<button class="button" data-action="refresh-ai">↻ &nbsp;Refresh assessments</button>' : '';
  pageContent.innerHTML = `${heading('AI insights', 'Explainable decision support for payment risk, routing, delays, and reconciliation.', refreshButton)}<div class="ai-disclaimer">✳ &nbsp;Risk scores use versioned deterministic rules over synthetic payment features. They are advisory only and cannot change payment state or replace screening policy.</div><section class="risk-assessment-section"><div class="section-heading"><div><h2>Synthetic anomaly assessments</h2><p>${riskResponse.assessments.length} payments · ${escapeHtml(riskResponse.modelVersion)}</p></div></div><div class="risk-assessment-grid">${riskCards}</div></section><div class="ai-grid" style="margin-top:18px">${rows.map(item => `<article class="card ai-card"><div class="ai-card-top"><div class="insight-icon ${item.tone}">${item.tone === 'amber' ? '⌁' : item.tone === 'blue' ? '◷' : '⟲'}</div><div class="ai-type">${escapeHtml(item.type)}</div><span class="confidence">${Math.round(item.confidence * 100)}% confidence</span></div><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p><div class="ai-meta"><span>Payment <b class="payment-id">${escapeHtml(item.payment)}</b></span><span>${escapeHtml(item.model)}</span></div><button class="button" data-action="ai-action" data-label="${escapeHtml(item.action)}">${escapeHtml(item.action)} &nbsp;↗</button></article>`).join('')}</div><div class="card panel insights-preview" style="margin-top:14px"><div class="panel-title">AI Gateway and model audit</div><div class="panel-subtitle">Versioned provider, model, feature schema, input references, output, confidence, actor, and timestamp are recorded. All current results use the local deterministic provider.</div>${auditResponse ? `<div class="card table-card" style="margin-top:12px"><table class="data-table"><thead><tr><th>Time</th><th>Payment</th><th>Actor</th><th>Provider / model</th><th>Output</th><th>Confidence</th></tr></thead><tbody>${auditRows || '<tr><td colspan="6">No model audit records yet.</td></tr>'}</tbody></table><div class="table-footer"><span>${auditResponse.total} recent audit records</span><span>Latest 12 shown · capped at 1,000 in memory</span></div></div>` : '<div class="empty-note">Model audit details are available to operations and compliance roles.</div>'}</div>`;
}

async function renderOperations() {
  if (selectedActor().role !== 'Payment operations') {
    roleRequiredPage('Payment operations', 'operations');
    return;
  }
  const snapshot = await get('/api/operations/snapshot');
  const queueTiles = snapshot.queues.map(queue => `<a class="queue-tile" href="#${queue.href}" data-page-link="${queue.href}"><span class="mini-arrow">↗</span><div class="queue-label">${escapeHtml(queue.label)}</div><div class="queue-count tone-${queue.tone}">${queue.count}</div></a>`).join('');
  const events = snapshot.outbox.length ? snapshot.outbox.map(event => `<tr><td><strong>${escapeHtml(event.eventId)}</strong><small>${escapeHtml(event.eventType)} · v${event.eventVersion}</small></td><td>${escapeHtml(event.aggregateId)}</td><td><span class="status ${event.status === 'delivered' ? 'settled' : event.status === 'dead-letter' ? 'review' : 'pending'}">${escapeHtml(event.status)}</span></td><td>${event.attempts}${event.lastError ? `<small>${escapeHtml(event.lastError)}</small>` : ''}</td><td>${event.status === 'pending' ? `<button class="button compact-button" data-action="outbox-deliver" data-id="${escapeHtml(event.eventId)}">Simulate delivery</button><button class="button compact-button" data-action="outbox-fail" data-id="${escapeHtml(event.eventId)}">Simulate transient failure</button>` : '—'}</td></tr>`).join('') : '<tr><td colspan="5"><div class="table-empty"><strong>No outbox events</strong><span>Network dispatch and return events appear here.</span></div></td></tr>';
  const openExceptions = snapshot.exceptions.filter(exception => exception.status === 'open');
  const exceptionRows = openExceptions.slice(0, 6).map(exception => `<div class="ops-exception-row"><span class="status review">open</span><strong>${escapeHtml(exception.kind)}</strong><span>${escapeHtml(exception.exceptionId)}</span><span>${escapeHtml(exception.reason)}</span></div>`).join('') || '<div class="empty-note">No open reconciliation exceptions.</div>';
  const reversalCount = snapshot.journals.filter(journal => journal.type === 'return-reversal').length;
  pageContent.innerHTML = `${heading('Operations queues', 'Live workflow counts, outbox delivery status, reconciliation exceptions, and ledger activity.')}<div class="ai-disclaimer">Operational actions are recorded in the local simulation. Outbox delivery controls simulate relay outcomes and do not publish to a broker.</div><div class="queue-grid ops-queue-grid">${queueTiles}</div><section class="card table-card ops-panel"><div class="panel-head"><div><div class="panel-title">Event outbox</div><div class="panel-subtitle">${snapshot.outbox.length} events · ${snapshot.outbox.filter(event => event.status === 'pending').length} pending · ${snapshot.outbox.filter(event => event.status === 'dead-letter').length} dead letter</div></div></div><table class="data-table"><thead><tr><th>Event</th><th>Aggregate</th><th>Status</th><th>Attempts</th><th>Action</th></tr></thead><tbody>${events}</tbody></table></section><section class="card panel ops-panel"><div class="panel-head"><div><div class="panel-title">Reconciliation exceptions</div><div class="panel-subtitle">${openExceptions.length} open · investigating does not change match status</div></div><button class="panel-link" data-page-link="reconciliation">Open workbench →</button></div>${exceptionRows}</section><section class="ops-summary-grid"><article class="card panel"><div class="panel-title">Ledger activity</div><div class="ops-summary-value">${snapshot.journals.length}</div><div class="panel-subtitle">Posted settlement and reversal journals</div></article><article class="card panel"><div class="panel-title">Return reversals</div><div class="ops-summary-value">${reversalCount}</div><div class="panel-subtitle">Original settlement journals remain preserved</div></article><article class="card panel"><div class="panel-title">Snapshot time</div><div class="ops-summary-value ops-time">${escapeHtml(formatDateTime(snapshot.generatedAt))}</div><div class="panel-subtitle">In-memory local simulation</div></article></section>`;
}

async function renderReconciliation() {
  if (!['Payment operations', 'Compliance analyst'].includes(selectedActor().role)) {
    roleRequiredPage('Payment operations or Compliance analyst', 'reconciliation');
    return;
  }
  const [statements, exceptionResult, suggestionResult] = await Promise.all([get('/api/reconciliation/statements'), get('/api/reconciliation/exceptions'), get('/api/reconciliation/suggestions')]);
  const entries = statements.flatMap(statement => statement.entries.map(entry => ({ statement, entry })));
  const suggestionByEntry = new Map(suggestionResult.suggestions.map(suggestion => [`${suggestion.statementId}:${suggestion.entryId}`, suggestion]));
  const rows = entries.length ? entries.map(({ statement, entry }) => {
    const suggestion = suggestionByEntry.get(`${statement.statementId}:${entry.entryId}`);
    const candidates = entry.candidates.length
      ? entry.candidates.map(candidate => {
        const aiCandidate = suggestion?.candidates.find(item => item.journalId === candidate.journalId);
        return `<div class="match-candidate"><span><strong>${escapeHtml(candidate.paymentId)}</strong><small>${escapeHtml(candidate.reason)} · ${candidate.score}% deterministic</small>${aiCandidate ? `<small class="ai-match-reason">AI suggestion · ${Math.round(aiCandidate.confidence * 100)}% · ${escapeHtml(aiCandidate.reasons.join(' '))}</small>` : ''}</span><button class="button compact-button" data-action="confirm-reconciliation" data-statement-id="${escapeHtml(statement.statementId)}" data-entry-id="${escapeHtml(entry.entryId)}" data-journal-id="${escapeHtml(candidate.journalId)}">Confirm</button></div>`;
      }).join('')
      : '<span class="empty-note">No exact currency and amount candidate found.</span>';
    return `<tr><td><strong>${escapeHtml(statement.statementId)}</strong><small>${escapeHtml(statement.source)}</small></td><td>${escapeHtml(entry.entryId)}<small>${escapeHtml(entry.reference || 'No reference')}</small></td><td>${money(entry.amount, entry.currency)}</td><td>${escapeHtml(entry.valueDate)}</td><td>${entry.status === 'matched' ? `<span class="status settled">Matched</span><small>${escapeHtml(entry.confirmedMatch.paymentId)} · ${escapeHtml(entry.confirmedMatch.actorId)}</small>` : candidates}</td></tr>`;
  }).join('') : '<tr><td colspan="5"><div class="table-empty"><strong>No statements imported</strong><span>Generate a synthetic statement from posted settlement journals to review matches.</span></div></td></tr>';
  const exceptionRows = exceptionResult.exceptions.length ? exceptionResult.exceptions.map(exception => `<article class="card reconciliation-exception"><div class="exception-heading"><span class="status ${exception.status === 'open' ? 'review' : 'settled'}">${escapeHtml(exception.status)}</span><strong>${escapeHtml(exception.exceptionId)}</strong><span>${escapeHtml(exception.kind)}</span></div><p>${escapeHtml(exception.reason)}${exception.paymentId ? ` · Payment ${escapeHtml(exception.paymentId)}` : ''}${exception.amount ? ` · ${money(exception.amount, exception.currency)}` : ''}</p>${exception.assignedTo ? `<small>Assigned to ${escapeHtml(exception.assignedTo)}</small>` : ''}${exception.notes.map(note => `<div class="exception-note"><strong>${escapeHtml(note.actorId)}</strong> · ${escapeHtml(formatDateTime(note.createdAt))}<p>${escapeHtml(note.note)}</p></div>`).join('')}${exception.resolution ? `<div class="exception-note"><strong>Resolution · ${escapeHtml(exception.resolution.actorId)}</strong><p>${escapeHtml(exception.resolution.reason)}</p></div>` : `<div class="exception-controls"><select class="select-control" data-exception-assignee><option value="">Unassigned</option><option value="USR-OPS-01" ${exception.assignedTo === 'USR-OPS-01' ? 'selected' : ''}>Dimas · Operations</option><option value="USR-COMPLIANCE-01" ${exception.assignedTo === 'USR-COMPLIANCE-01' ? 'selected' : ''}>Rina · Compliance</option></select><textarea class="exception-input" data-exception-note placeholder="Add an investigation note"></textarea><button class="button" data-action="save-exception-note" data-id="${escapeHtml(exception.exceptionId)}">Save note / assignment</button><textarea class="exception-input" data-exception-resolution placeholder="Reason for resolving this exception"></textarea><button class="button primary" data-action="resolve-exception" data-id="${escapeHtml(exception.exceptionId)}">Resolve investigation</button></div>`}</article>`).join('') : '<div class="empty-note">No reconciliation exceptions.</div>';
  pageContent.innerHTML = `${heading('Reconciliation', 'Import synthetic statement entries, review deterministic and AI match evidence, and confirm matches as an authorized analyst.', '<button class="button primary" data-action="generate-statement">Generate simulator statement</button>')}<div class="ai-disclaimer">Exact currency and amount rules establish candidates. The AI advisor ranks candidates with confidence and reference/date reasons; a human must confirm every match.</div><div class="card table-card"><table class="data-table"><thead><tr><th>Statement</th><th>Entry / reference</th><th>Amount</th><th>Value date</th><th>Match review</th></tr></thead><tbody>${rows}</tbody></table><div class="table-footer"><span>${entries.length} statement entr${entries.length === 1 ? 'y' : 'ies'} · ${statements.length} imported statement${statements.length === 1 ? '' : 's'}</span><span>Suggestion model ${escapeHtml(suggestionResult.modelVersion)} · advisory only</span></div></div><section class="reconciliation-exceptions"><div class="section-heading"><div><h2>Exception workbench</h2><p>${exceptionResult.open} open · ${exceptionResult.resolved} resolved</p></div></div>${exceptionRows}</section>`;
}

function renderPlaceholder(page) {
  const descriptions = { approvals: 'Review maker-checker tasks and record approval evidence.', compliance: 'Investigate screening alerts and capture analyst dispositions.', routing: 'Compare eligible simulated routes, fees, FX impact, and estimated settlement time.', reconciliation: 'Review statement entries, proposed matches, and outstanding exceptions.', operations: 'Work operational queues, cases, assignments, and payment audit history.', copilot: 'Ask read-only questions about the local payment simulation.', administration: 'Manage demo roles, corridor settings, and simulator scenarios.' };
  const title = pageNames[page] || 'Operations';
  const content = page === 'copilot' ? '<div class="card panel copilot-panel"><div class="panel-title">Operations copilot</div><div class="panel-subtitle">Read-only retrieval over payment timelines and approved local runbooks. Results are filtered by your selected demo role.</div><div class="payment-tools" style="margin-top:18px"><input class="select-control" style="flex:1" id="copilot-question" maxlength="1000" placeholder="Ask why a payment is delayed…"><button class="button primary" data-action="copilot-query">Ask copilot</button></div><div id="copilot-answer" class="empty-note">Ask about an authorized payment or an operations procedure. The response will separate facts from inference and cite its sources.</div></div>' : `<div class="card page-panel"><div class="panel-title">${escapeHtml(title)} workbench</div><div class="panel-subtitle">${escapeHtml(descriptions[page] || 'Manage local simulation settings.')}</div><div class="empty-note">This workbench is part of the next development slice.<br><br><span class="simulation-tag">LOCAL SIMULATION</span></div></div>`;
  pageContent.innerHTML = `${heading(title, descriptions[page] || 'Manage payment operations in the local simulation.')} ${content}`;
}

async function render() {
  const route = location.hash.slice(1) || 'overview';
  const [page, ...routeParts] = route.split('/');
  const isInitiation = page === 'payments' && routeParts[0] === 'new';
  const paymentId = page === 'payments' && routeParts.length && !isInitiation ? routeParts.join('/') : '';
  const routePaymentId = page === 'routing' ? routeParts.join('/') : '';
  navLinks.forEach(link => link.classList.toggle('active', link.dataset.page === (paymentId || isInitiation ? 'payments' : page)));
  document.querySelector('#crumb-current').textContent = paymentId ? 'Payment details' : isInitiation ? 'New payment' : routePaymentId ? 'Route comparison' : (pageNames[page] || 'Overview');
  document.querySelector('#sidebar').classList.remove('open');
  pageContent.innerHTML = '<div class="loading">Loading workspace…</div>';
  try {
    if (isInitiation) renderPaymentInitiation();
    else if (paymentId) await loadPaymentDetail(paymentId);
    else if (page === 'overview') await renderOverview();
    else if (page === 'payments') await renderPayments();
    else if (page === 'approvals') await renderApprovalQueue();
    else if (page === 'compliance') await renderComplianceQueue();
    else if (page === 'routing' && routePaymentId) await renderRouteEvaluation(routePaymentId);
    else if (page === 'routing') await renderRoutingQueue();
    else if (page === 'reconciliation') await renderReconciliation();
    else if (page === 'ai-insights') await renderAI();
    else if (page === 'operations') await renderOperations();
    else renderPlaceholder(page);
  } catch (error) {
    pageContent.innerHTML = `<div class="card page-panel error-state"><div class="panel-title">Workspace unavailable</div><p>${escapeHtml(error.message)}</p><button class="button" data-action="retry-page">Try again</button></div>`;
  }
}

document.addEventListener('click', async event => {
  const pageLink = event.target.closest('[data-page-link]');
  if (pageLink) { event.preventDefault(); location.hash = pageLink.dataset.pageLink; return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  if (action === 'reset-demo') {
    try {
      const response = await fetch('/api/demo/reset', { method: 'POST', headers: { 'X-Demo-Actor': selectedActorId() } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message || 'Could not reset demo data.');
      toast('Demo data reset to the seeded state.');
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'new-payment') location.hash = 'payments/new'
  else if (action === 'export') toast('Report export is available after dashboard filters are added.')
  else if (action === 'refresh-ai') {
    try { await post('/api/ai/risk-assessments/refresh', {}, `risk-refresh:${crypto.randomUUID()}`); toast('Deterministic anomaly assessments refreshed.'); await render(); }
    catch (error) { toast(error.message); }
  }
  else if (action === 'ai-action') toast(`${button.dataset.label} · advisory only`)
  else if (action === 'payment-detail') location.hash = `payments/${encodeURIComponent(button.dataset.id)}`
  else if (action === 'open-routing' || action === 'route-evaluate') location.hash = `routing/${encodeURIComponent(button.dataset.id)}`
  else if (action === 'select-route') {
    try {
      await post(`/api/payments/${encodeURIComponent(button.dataset.id)}/route`, { routeId: button.dataset.routeId, reason: document.querySelector('#route-reason').value }, `route:${crypto.randomUUID()}`);
      toast('Route selection recorded.');
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'dispatch-network') {
    try {
      const payment = await post(`/api/payments/${encodeURIComponent(button.dataset.id)}/dispatch`, { scenarioKey: document.querySelector('#network-scenario').value }, `dispatch:${crypto.randomUUID()}`);
      toast(`Simulator outcome: ${payment.networkInstruction.label}`);
      location.hash = `payments/${encodeURIComponent(payment.id)}`;
    } catch (error) { toast(error.message); }
  } else if (action === 'query-network-status') {
    try {
      const status = await get(`/api/payments/${encodeURIComponent(button.dataset.id)}/network-status`);
      toast(`${status.networkReference} · ${status.label} · no resubmission performed`);
    } catch (error) { toast(error.message); }
  } else if (action === 'generate-statement') {
    try { await post('/api/reconciliation/statements/generate', {}, `statement:${crypto.randomUUID()}`); toast('Simulator statement imported. Review proposed matches.'); await render(); }
    catch (error) { toast(error.message); }
  } else if (action === 'confirm-reconciliation') {
    try {
      await post(`/api/reconciliation/statements/${encodeURIComponent(button.dataset.statementId)}/entries/${encodeURIComponent(button.dataset.entryId)}/confirm`, { journalId: button.dataset.journalId }, `reconcile:${crypto.randomUUID()}`);
      toast('Statement match confirmed and recorded.');
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'outbox-deliver' || action === 'outbox-fail') {
    const outcome = action === 'outbox-deliver' ? 'delivered' : 'transient_failure';
    try {
      const event = await post(`/api/operations/outbox/${encodeURIComponent(button.dataset.id)}/attempt`, { outcome }, `outbox:${crypto.randomUUID()}`);
      toast(`Outbox event ${event.status} after ${event.attempts} attempt${event.attempts === 1 ? '' : 's'}.`);
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'save-exception-note') {
    const card = button.closest('.reconciliation-exception');
    const note = card.querySelector('[data-exception-note]').value.trim();
    const assignedTo = card.querySelector('[data-exception-assignee]').value;
    if (note.length < 3) { toast('Enter an investigation note with at least 3 characters.'); return; }
    try {
      await post(`/api/reconciliation/exceptions/${encodeURIComponent(button.dataset.id)}/note`, { note, ...(assignedTo ? { assignedTo } : {}) }, `exception-note:${crypto.randomUUID()}`);
      toast('Exception note and assignment saved.');
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'resolve-exception') {
    const reason = button.closest('.reconciliation-exception').querySelector('[data-exception-resolution]').value.trim();
    if (reason.length < 5) { toast('Enter a resolution reason with at least 5 characters.'); return; }
    try {
      await post(`/api/reconciliation/exceptions/${encodeURIComponent(button.dataset.id)}/resolve`, { reason }, `exception-resolve:${crypto.randomUUID()}`);
      toast('Reconciliation exception resolved. No ledger or match state was changed.');
      await render();
    } catch (error) { toast(error.message); }
  } else if (action === 'open-return-dialog') {
    const dialog = document.querySelector('#return-dialog');
    document.querySelector('#return-reason').value = '';
    document.querySelector('#return-error').hidden = true;
    dialog.showModal();
  } else if (action === 'close-return-dialog') {
    document.querySelector('#return-dialog').close();
  } else if (action === 'confirm-return') {
    const reason = document.querySelector('#return-reason').value.trim();
    const error = document.querySelector('#return-error');
    if (reason.length < 5) { error.textContent = 'Enter a return reason with at least 5 characters.'; error.hidden = false; return; }
    button.disabled = true;
    try {
      await post(`/api/payments/${encodeURIComponent(button.dataset.id)}/return`, { reason }, `return:${crypto.randomUUID()}`);
      document.querySelector('#return-dialog').close();
      toast('Return processed; reversal journal appended.');
      await render();
    } catch (returnError) {
      error.textContent = returnError.message;
      error.hidden = false;
    } finally { button.disabled = false; }
  }
  else if (action === 'payment-page') await loadPaymentResults(Number(button.dataset.page))
  else if (action === 'request-quote') await requestQuote()
  else if (action === 'save-draft') await createPaymentDraft(false)
  else if (action === 'submit-new-payment') await createPaymentDraft(true)
  else if (action === 'refresh-payment-quote') {
    try { await post(`/api/payments/${encodeURIComponent(button.dataset.id)}/quote`, {}, `quote:${crypto.randomUUID()}`); toast('Simulated quote refreshed.'); await render(); }
    catch (error) { toast(error.message); }
  } else if (action === 'submit-existing-payment') {
    try { await post(`/api/payments/${encodeURIComponent(button.dataset.id)}/submit`, {}, `submit:${crypto.randomUUID()}`); toast('Payment submitted to the next local workflow stage.'); await render(); }
    catch (error) { toast(error.message); }
  } else if (action === 'open-decision') {
    const dialog = document.querySelector('#decision-dialog');
    dialog.dataset.kind = button.dataset.kind;
    dialog.dataset.decision = button.dataset.decision;
    dialog.dataset.paymentId = button.dataset.id;
    document.querySelector('#decision-title').textContent = button.dataset.decision === 'approve' ? 'Approve payment' : button.dataset.decision === 'clear' ? 'Clear screening review' : 'Reject payment';
    document.querySelector('#decision-subtitle').textContent = `${button.dataset.id} · ${selectedActor().name}`;
    document.querySelector('#decision-reason').value = '';
    document.querySelector('#decision-error').hidden = true;
    dialog.showModal();
  } else if (action === 'close-decision') {
    document.querySelector('#decision-dialog').close();
  } else if (action === 'confirm-decision') {
    const dialog = document.querySelector('#decision-dialog');
    const reason = document.querySelector('#decision-reason').value.trim();
    const error = document.querySelector('#decision-error');
    if (reason.length < 5) { error.textContent = 'Enter a reason with at least 5 characters.'; error.hidden = false; return; }
    const command = dialog.dataset.kind === 'approval' ? 'approval' : 'screening-disposition';
    const path = `/api/payments/${encodeURIComponent(dialog.dataset.paymentId)}/${command}`;
    button.disabled = true;
    try {
      await post(path, { decision: dialog.dataset.decision, reason }, `${command}:${crypto.randomUUID()}`);
      dialog.close();
      toast('Decision recorded in the payment audit timeline.');
      await render();
    } catch (decisionError) {
      error.textContent = decisionError.message;
      error.hidden = false;
    } finally { button.disabled = false; }
  }
  else if (action === 'clear-payment-filters') { document.querySelector('#payment-filters').reset(); await loadPaymentResults(1); }
  else if (action === 'retry-payments') await loadPaymentResults(paymentPage)
  else if (action === 'retry-page') await render()
  else if (action === 'copilot-query') {
    const question = document.querySelector('#copilot-question').value.trim();
    if (question.length < 3) { toast('Enter a question with at least 3 characters.'); return; }
    const answerBox = document.querySelector('#copilot-answer');
    answerBox.innerHTML = '<span class="loading">Searching authorized local records…</span>';
    try {
      const result = await post('/api/copilot/query', { query: question }, `copilot:${crypto.randomUUID()}`);
      const facts = result.facts.map(fact => `<li>${escapeHtml(fact)}</li>`).join('') || '<li>No payment facts were retrieved.</li>';
      const inferences = result.inferences.map(item => `<li>${escapeHtml(item)}</li>`).join('') || '<li>No additional inference.</li>';
      const runbooks = result.runbooks.map(item => `<li><strong>${escapeHtml(item.title)}</strong> · ${escapeHtml(item.guidance)}</li>`).join('') || '<li>No relevant runbook section.</li>';
      const citations = result.citations.map(item => item.type === 'payment'
        ? `<button class="copilot-citation" data-action="payment-detail" data-id="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>`
        : `<span class="copilot-citation">${escapeHtml(item.type)} · ${escapeHtml(item.id)} · ${escapeHtml(item.label)}</span>`).join('') || '<span>No sources retrieved.</span>';
      answerBox.innerHTML = `<div class="copilot-result"><div class="ai-meta"><span>${escapeHtml(result.provider)}</span><span>${escapeHtml(result.modelVersion)}</span><span>${Math.round(result.confidence * 100)}% retrieval confidence</span><span>READ ONLY</span></div><p class="copilot-answer-text">${escapeHtml(result.answer)}</p><div class="copilot-section"><strong>Retrieved facts</strong><ul>${facts}</ul></div><div class="copilot-section"><strong>Inference</strong><ul>${inferences}</ul></div><div class="copilot-section"><strong>Runbook guidance</strong><ul>${runbooks}</ul></div><div class="copilot-section"><strong>Citations</strong><div class="copilot-citations">${citations}</div></div></div>`;
    } catch (error) { answerBox.textContent = error.message; }
  }
});

document.addEventListener('input', event => {
  if (event.target.closest('#payment-init-form')) {
    if (event.target.id === 'init-amount') {
      currentQuote = null;
      clearTimeout(window.quoteRefreshTimer);
      window.quoteRefreshTimer = setTimeout(requestQuote, 450);
    }
    return;
  }
  if (!event.target.closest('#payment-filters')) return;
  clearTimeout(window.paymentFilterTimer);
  window.paymentFilterTimer = setTimeout(() => loadPaymentResults(1), 250);
});
document.addEventListener('change', async event => {
  if (event.target.id === 'demo-role' || event.target.id === 'role-shortcut') {
    localStorage.setItem('crossflow-demo-actor', event.target.value);
    syncDemoRole();
    render();
    return;
  }
  if (event.target.id === 'init-corridor') {
    currentQuote = null;
    updateCurrencyLabels();
    requestQuote();
    return;
  }
  if (event.target.id === 'route-objective') {
    const paymentId = decodeURIComponent(location.hash.slice(1).split('/').slice(1).join('/'));
    try {
      const advice = await get(`/api/payments/${encodeURIComponent(paymentId)}/route-advice?objective=${encodeURIComponent(event.target.value)}`);
      document.querySelector('#route-advisor-content').innerHTML = routeAdviceMarkup(advice);
      document.querySelectorAll('.route-card').forEach(card => {
        card.querySelector('.ai-route-pill')?.remove();
        if (card.dataset.routeId === advice.recommendation?.routeId) {
          const badge = document.createElement('span');
          badge.className = 'ai-route-pill';
          badge.textContent = 'AI ADVISORY';
          card.querySelector('.route-badges').append(badge);
        }
      });
    } catch (error) { toast(error.message); }
    return;
  }
  if (event.target.closest('#payment-filters')) loadPaymentResults(1);
});
function syncDemoRole() {
  const actorId = selectedActorId();
  const actor = demoActors[actorId];
  const select = document.querySelector('#demo-role');
  if (select) select.value = actorId;
  document.querySelector('#demo-name').textContent = actor.name;
  document.querySelector('#demo-avatar').textContent = actor.initials;
}
syncDemoRole();
document.querySelector('#menu-toggle').addEventListener('click', () => document.querySelector('#sidebar').classList.toggle('open'));
window.addEventListener('hashchange', render);
if (!location.hash) location.hash = 'overview';
else render();
