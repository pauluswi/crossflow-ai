import { API_ERROR_CODES } from '../contracts.mjs';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) {
    return new ApiError(400, API_ERROR_CODES.BAD_REQUEST, message, details);
  }

  static notFound(message = 'The requested resource was not found.') {
    return new ApiError(404, API_ERROR_CODES.NOT_FOUND, message);
  }

  static methodNotAllowed(message = 'The HTTP method is not supported for this resource.') {
    return new ApiError(405, API_ERROR_CODES.METHOD_NOT_ALLOWED, message);
  }

  static conflict(code, message, details) {
    return new ApiError(409, code, message, details);
  }
}

export function toErrorBody(error, requestId) {
  const known = error instanceof ApiError;
  const body = {
    code: known ? error.code : API_ERROR_CODES.INTERNAL_ERROR,
    message: known ? error.message : 'An unexpected server error occurred.',
    requestId,
  };
  if (known && error.details !== undefined) body.details = error.details;
  return { error: body };
}
