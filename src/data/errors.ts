import { ZodError } from 'zod';

export type AppDataErrorCode =
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'FAILED_PRECONDITION'
  | 'ALREADY_EXISTS'
  | 'UNAVAILABLE'
  | 'CONFLICT_REV'
  | 'AUTH_ERROR'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FIREBASE_NOT_CONFIGURED'
  | 'UNKNOWN';

export class AppDataError extends Error {
  public readonly code: AppDataErrorCode;
  public readonly originalCode: string | null;
  public readonly cause: unknown;

  constructor(
    code: AppDataErrorCode,
    message: string,
    options?: { originalCode?: string | null; cause?: unknown }
  ) {
    super(message);
    this.name = 'AppDataError';
    this.code = code;
    this.originalCode = options?.originalCode ?? null;
    this.cause = options?.cause ?? null;
  }
}

export function isAppDataError(error: unknown): error is AppDataError {
  return error instanceof AppDataError;
}

function extractErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return null;
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

export function toAppDataError(
  error: unknown,
  fallbackMessage = 'An unexpected data operation error occurred.'
): AppDataError {
  if (error instanceof AppDataError) {
    return error;
  }

  if (error instanceof ZodError) {
    const issueSummary = error.issues
      .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
      .join('; ');
    return new AppDataError(
      'VALIDATION_ERROR',
      issueSummary || 'Invalid input payload.',
      { originalCode: 'zod-validation', cause: error }
    );
  }

  const rawCode = extractErrorCode(error);
  const message = extractErrorMessage(error, fallbackMessage);

  if (rawCode !== null) {
    const normalized = rawCode.replace(/^firestore\//, '');

    if (normalized === 'CONFLICT_REV') {
      return new AppDataError(
        'CONFLICT_REV',
        'Document was modified by another session. Please refresh and try again.',
        { originalCode: rawCode, cause: error }
      );
    }

    if (normalized === 'permission-denied') {
      return new AppDataError(
        'PERMISSION_DENIED',
        'You do not have permission to perform this action.',
        { originalCode: rawCode, cause: error }
      );
    }

    if (normalized === 'not-found') {
      return new AppDataError(
        'NOT_FOUND',
        'The requested document was not found.',
        { originalCode: rawCode, cause: error }
      );
    }

    if (normalized === 'failed-precondition') {
      return new AppDataError('FAILED_PRECONDITION', message, {
        originalCode: rawCode,
        cause: error,
      });
    }

    if (normalized === 'already-exists') {
      return new AppDataError(
        'ALREADY_EXISTS',
        'The resource already exists.',
        { originalCode: rawCode, cause: error }
      );
    }

    if (normalized === 'unavailable') {
      return new AppDataError(
        'UNAVAILABLE',
        'Service is temporarily unavailable. Please try again.',
        { originalCode: rawCode, cause: error }
      );
    }

    if (rawCode.startsWith('auth/')) {
      return new AppDataError('AUTH_ERROR', message, {
        originalCode: rawCode,
        cause: error,
      });
    }
  }

  return new AppDataError('UNKNOWN', message, {
    originalCode: rawCode,
    cause: error,
  });
}
