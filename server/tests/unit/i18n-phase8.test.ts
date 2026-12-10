import { beforeAll, describe, expect, it } from 'vitest';

// Dummy environment for isolated unit tests
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/test';
process.env.JWT_SECRET = 'super-secret-jwt-key-with-at-least-32-characters';

describe('Phase 8: I18n Checks and Schema Integrity', () => {
  let Location: typeof import('../../src/modules/locations/location.model').Location;
  let User: typeof import('../../src/modules/auth/user.model').User;
  let PreventivePlan: typeof import('../../src/modules/preventive/preventivePlan.model').PreventivePlan;
  let ApiError: typeof import('../../src/shared/utils/ApiError').ApiError;

  beforeAll(async () => {
    const locMod = await import('../../src/modules/locations/location.model');
    const userMod = await import('../../src/modules/auth/user.model');
    const prevMod = await import('../../src/modules/preventive/preventivePlan.model');
    const errMod = await import('../../src/shared/utils/ApiError');

    Location = locMod.Location;
    User = userMod.User;
    PreventivePlan = prevMod.PreventivePlan;
    ApiError = errMod.ApiError;
  });

  describe('Bilingual model schema validation (Phase 6 requirements)', () => {
    it('location schema defines Arabic and English fields', () => {
      const paths = Location.schema.paths;
      expect(paths['buildingName']).toBeDefined();
      expect(paths['buildingNameAr']).toBeDefined();
      expect(paths['floor']).toBeDefined();
      expect(paths['floorAr']).toBeDefined();
      expect(paths['room']).toBeDefined();
      expect(paths['roomAr']).toBeDefined();
      expect(paths['descriptionAr']).toBeDefined();
    });

    it('user schema includes departmentAr and nameAr alongside the English fields', () => {
      const paths = User.schema.paths;
      expect(paths['department']).toBeDefined();
      expect(paths['departmentAr']).toBeDefined();
      expect(paths['name']).toBeDefined();
      expect(paths['nameAr']).toBeDefined();
    });

    it('preventive plan schema defines titleAr and descriptionAr alongside the English fields', () => {
      const paths = PreventivePlan.schema.paths;
      expect(paths['title']).toBeDefined();
      expect(paths['titleAr']).toBeDefined();
      expect(paths['description']).toBeDefined();
      expect(paths['descriptionAr']).toBeDefined();
    });
  });

  describe('ApiError messageKey propagation', () => {
    it.each([
      ['notFound', 404, 'notFound'],
      ['unauthorized', 401, 'unauthorized'],
      ['forbidden', 403, 'forbidden'],
      ['badRequest', 400, 'validationFailed'],
      ['conflict', 409, 'duplicateRecord'],
    ])('ApiError.%s factory carries its status and explicit messageKey', (factoryName, expectedStatus, expectedKey) => {
      const fn = (ApiError as any)[factoryName] as (msg: string, key?: string) => InstanceType<typeof ApiError>;
      const err = fn('Test error message', expectedKey);
      expect(err.statusCode).toBe(expectedStatus);
      expect(err.messageKey).toBe(expectedKey);
    });
  });
});
