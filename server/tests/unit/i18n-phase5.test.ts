import { beforeAll, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';

// Set dummy env variables before importing modules that rely on env.ts
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'super-secret-jwt-key-with-at-least-32-characters';

describe('Phase 5: Server I18n Infrastructure', () => {
  let ApiError: typeof import('../../src/shared/utils/ApiError').ApiError;
  let getRequestLang: typeof import('../../src/shared/utils/requestContext').getRequestLang;
  let requestContext: typeof import('../../src/shared/utils/requestContext').requestContext;
  let languageMiddleware: typeof import('../../src/shared/middleware/language').languageMiddleware;
  let buildErrorBody: typeof import('../../src/shared/middleware/errorHandler').buildErrorBody;

  beforeAll(async () => {
    const apiErrorMod = await import('../../src/shared/utils/ApiError');
    const requestContextMod = await import('../../src/shared/utils/requestContext');
    const languageMiddlewareMod = await import('../../src/shared/middleware/language');
    const errorHandlerMod = await import('../../src/shared/middleware/errorHandler');

    ApiError = apiErrorMod.ApiError;
    getRequestLang = requestContextMod.getRequestLang;
    requestContext = requestContextMod.requestContext;
    languageMiddleware = languageMiddlewareMod.languageMiddleware;
    buildErrorBody = errorHandlerMod.buildErrorBody;
  });

  describe('requestContext and getRequestLang', () => {
    it('defaults to "ar" when not in a request context', () => {
      expect(getRequestLang()).toBe('ar');
    });

    it('returns the language set in request context', () => {
      requestContext.run({ lang: 'en' }, () => {
        expect(getRequestLang()).toBe('en');
      });
      requestContext.run({ lang: 'ar' }, () => {
        expect(getRequestLang()).toBe('ar');
      });
    });
  });

  describe('languageMiddleware', () => {
    function createMockReqRes(acceptLanguageHeader?: string) {
      const headers: Record<string, string> = acceptLanguageHeader
        ? { 'accept-language': acceptLanguageHeader }
        : {};
      const req = {
        headers,
        header: (name: string) => headers[name.toLowerCase()],
      } as unknown as Request;
      const res = {} as Response;
      return { req, res };
    }

    it.each([
      {
        name: 'parses en from Accept-Language and sets req.lang and context',
        header: 'en-US,en;q=0.9',
        expected: 'en',
      },
      {
        name: 'parses ar from Accept-Language and sets req.lang and context',
        header: 'ar-EG,ar;q=0.9',
        expected: 'ar',
      },
      {
        name: 'defaults to ar when Accept-Language is unsupported',
        header: 'fr-FR,fr;q=0.9',
        expected: 'ar',
      },
      {
        name: 'defaults to ar when Accept-Language is missing',
        header: undefined,
        expected: 'ar',
      },
    ])('$name', ({ header, expected }) => {
      const { req, res } = createMockReqRes(header);
      let capturedLang: string | undefined;

      languageMiddleware(req, res, () => {
        capturedLang = req.lang;
        expect(getRequestLang()).toBe(expected);
      });

      expect(capturedLang).toBe(expected);
    });
  });

  describe('ApiError with messageKey and params', () => {
    it('stores messageKey and params on instance', () => {
      const err = new ApiError(404, 'NOT_FOUND', 'Item not found', 'itemNotFound', { id: '123' });
      expect(err.statusCode).toBe(404);
      expect(err.code).toBe('NOT_FOUND');
      expect(err.message).toBe('Item not found');
      expect(err.messageKey).toBe('itemNotFound');
      expect(err.params).toEqual({ id: '123' });
    });

    it('factory badRequest passes messageKey and params', () => {
      const err = ApiError.badRequest('Invalid status', 'invalidStatus', { status: 'UNKNOWN' });
      expect(err.statusCode).toBe(400);
      expect(err.messageKey).toBe('invalidStatus');
      expect(err.params).toEqual({ status: 'UNKNOWN' });
    });

    it.each([
      {
        name: 'factory notFound defaults to notFound key if omitted',
        make: () => ApiError.notFound('Resource not found'),
        statusCode: 404,
        messageKey: 'notFound',
      },
      {
        name: 'factory unauthorized defaults to unauthorized key',
        make: () => ApiError.unauthorized('Please log in'),
        statusCode: 401,
        messageKey: 'unauthorized',
      },
      {
        name: 'factory forbidden defaults to forbidden key',
        make: () => ApiError.forbidden('Forbidden action'),
        statusCode: 403,
        messageKey: 'forbidden',
      },
    ])('$name', ({ make, statusCode, messageKey }) => {
      const err = make();
      expect(err.statusCode).toBe(statusCode);
      expect(err.messageKey).toBe(messageKey);
    });
  });

  describe('buildErrorBody in errorHandler', () => {
    it('includes messageKey and params in response body', () => {
      const body = buildErrorBody(
        'WORK_ORDER_NOT_FOUND',
        'Work order not found',
        {
          messageKey: 'workOrderNotFound',
          params: { id: 'wo-42' },
        },
      );

      expect(body.error.code).toBe('WORK_ORDER_NOT_FOUND');
      expect(body.error.message).toBe('Work order not found');
      expect(body.error.messageKey).toBe('workOrderNotFound');
      expect(body.error.params).toEqual({ id: 'wo-42' });
    });

    it('omits messageKey and params when not provided', () => {
      const body = buildErrorBody('GENERIC_ERROR', 'Something went wrong');
      expect(body.error.messageKey).toBeUndefined();
      expect(body.error.params).toBeUndefined();
    });
  });
});
