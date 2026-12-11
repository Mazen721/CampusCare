import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { connectToDatabase } from '../../config/db';
import { env, isDemoLoginEnabled } from '../../config/env';

/**
 * TEMPORARY one-shot demo seed endpoint (remove after first use).
 *
 * Exists so the Atlas demo database can be seeded from the Vercel
 * deployment itself when running `npm run seed` locally is not possible.
 * Guarded by demo mode (DEMO_MODE=true outside production, FR-057) AND a
 * secret header; every guard failure answers 404 so the route's existence
 * is never revealed.
 */
function secretMatches(provided: string | undefined, expected: string): boolean {
  if (!provided) {
    return false;
  }
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export async function seedDemo(req: Request, res: Response): Promise<void> {
  const expectedSecret = (process.env.SEED_SECRET ?? '').trim();
  const providedSecret = req.header('x-seed-secret');

  if (
    !isDemoLoginEnabled(env) ||
    !expectedSecret ||
    !secretMatches(providedSecret, expectedSecret)
  ) {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Route not found', messageKey: 'routeNotFound' },
    });
    return;
  }

  try {
    await connectToDatabase();
    // Dynamic import keeps the seed module (and its model graph) out of the
    // normal request path until this temporary endpoint is actually called.
    const { seedDatabase } = await import('../../seed/seed');
    const report = await seedDatabase({ silent: true, fullDemoData: true });
    res.status(200).json({ seeded: true, report });
  } catch (error) {
    res.status(500).json({
      error: {
        code: 'SEED_FAILED',
        message: error instanceof Error ? error.message : 'Seed failed',
      },
    });
  }
}
