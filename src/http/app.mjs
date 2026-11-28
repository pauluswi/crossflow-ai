import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PaymentService } from '../payments/payment-service.mjs';
import { AnalyticsService } from '../analytics/analytics-service.mjs';
import { OperationsService } from '../operations/operations-service.mjs';
import { MockAiProvider } from '../ai/mock-ai-provider.mjs';
import { memoryStore } from '../store/memory-store.mjs';
import { ApiError, toErrorBody } from './api-error.mjs';
import { API_ERROR_CODES, CORRIDORS, PAYMENT_STATUSES } from '../contracts.mjs';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const publicRoot = resolve(projectRoot, 'public');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const paymentService = new PaymentService();
const analyticsService = new AnalyticsService();
const operationsService = new OperationsService();
const aiProvider = new MockAiProvider();
function parsePositiveInteger(value, name, defaultValue) {
  if (value === null || value === '') return defaultValue;
  if (!/^\d+$/.test(value) || Number(value) < 1) {
    throw ApiError.badRequest(`${name} must be a positive integer.`, { field: name });
  }
  return Number(value);
}

function validateDate(value, field) {
  if (!value) return '';
  const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`).getTime() : Number.NaN;
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw ApiError.badRequest(`${field} must be a valid date in YYYY-MM-DD format.`, { field });
  }
  return value;
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

async function serveStatic(pathname, response) {
  const requestedPath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const target = resolve(publicRoot, requestedPath);
  const fromPublic = relative(publicRoot, target);
  if (fromPublic.startsWith('..') || resolve(target) === publicRoot) {
    throw new ApiError(403, API_ERROR_CODES.FORBIDDEN, 'The requested path is not available.');
  }

  try {
    const content = await readFile(target);
    response.writeHead(200, {
      'content-type': mimeTypes[extname(target)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    throw error;
  }
}

async function routeApi(request, response, url) {
  if (url.pathname === '/api/health' && request.method === 'GET') {
    return sendJson(response, 200, { status: 'ok', mode: 'local-simulation' });
  }
  if (url.pathname === '/api/dashboard' && request.method === 'GET') {
    return sendJson(response, 200, analyticsService.dashboard());
  }
  if (url.pathname === '/api/operations/queues' && request.method === 'GET') {
    return sendJson(response, 200, operationsService.queues());
  }
  if (url.pathname === '/api/payments' && request.method === 'GET') {
    const status = url.searchParams.get('status') || '';
    if (status && !PaymentService.isKnownStatus(status)) {
      throw ApiError.badRequest('The payment status filter is not recognized.', { field: 'status', allowedValues: PAYMENT_STATUSES });
    }
    const corridor = url.searchParams.get('corridor') || '';
    if (corridor && !PaymentService.isKnownCorridor(corridor)) {
      throw ApiError.badRequest('The corridor filter is not recognized.', { field: 'corridor', allowedValues: CORRIDORS });
    }
    const page = parsePositiveInteger(url.searchParams.get('page'), 'page', 1);
    const pageSize = parsePositiveInteger(url.searchParams.get('pageSize'), 'pageSize', 10);
    if (!PaymentService.isKnownPageSize(pageSize)) {
      throw ApiError.badRequest('The page size is not supported.', { field: 'pageSize', allowedValues: [5, 10, 25, 50] });
    }
    const from = validateDate(url.searchParams.get('from') || '', 'from');
    const to = validateDate(url.searchParams.get('to') || '', 'to');
    if (from && to && from > to) {
      throw ApiError.badRequest('The from date must be on or before the to date.', { fields: ['from', 'to'] });
    }
    return sendJson(response, 200, paymentService.list({
      query: url.searchParams.get('q') || '', status, corridor, from, to, page, pageSize,
    }));
  }
  const paymentDetailMatch = url.pathname.match(/^\/api\/payments\/([^/]+)$/);
  if (paymentDetailMatch && request.method === 'GET') {
    let paymentId;
    try {
      paymentId = decodeURIComponent(paymentDetailMatch[1]);
    } catch {
      throw ApiError.badRequest('The payment identifier is not valid URL encoding.', { field: 'paymentId' });
    }
    return sendJson(response, 200, paymentService.getById(paymentId));
  }
  if (url.pathname === '/api/ai/insights' && request.method === 'GET') {
    return sendJson(response, 200, aiProvider.listInsights());
  }
  if (url.pathname === '/api/demo/reset' && request.method === 'POST') {
    memoryStore.reset();
    return sendJson(response, 200, { ok: true, dashboard: analyticsService.dashboard() });
  }

  if (url.pathname.startsWith('/api/')) {
    const knownPath = ['/api/health', '/api/dashboard', '/api/operations/queues', '/api/payments', '/api/ai/insights', '/api/demo/reset'].includes(url.pathname)
      || /^\/api\/payments\/[^/]+$/.test(url.pathname);
    if (knownPath) throw ApiError.methodNotAllowed();
    throw ApiError.notFound('The requested API endpoint was not found.');
  }
  return false;
}

export function createApp() {
  return async (request, response) => {
    const requestId = randomUUID();
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const handled = await routeApi(request, response, url);
        if (handled !== false) return;
        throw ApiError.notFound('The requested API endpoint was not found.');
      }
      if (request.method !== 'GET') throw ApiError.methodNotAllowed();
      await serveStatic(url.pathname, response);
    } catch (error) {
      const known = error instanceof ApiError;
      const status = known ? error.status : 500;
      if (!known) console.error(`[${requestId}]`, error);
      if (request.url?.startsWith('/api/')) {
        sendJson(response, status, toErrorBody(error, requestId));
      } else {
        response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
        response.end(known ? error.message : 'Internal server error');
      }
    }
  };
}
