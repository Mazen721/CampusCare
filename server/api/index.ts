import { app } from '../src/app';

/**
 * Vercel serverless entry point. The Express app itself is the handler;
 * all paths are rewritten here by server/vercel.json, and the app lazily
 * connects to MongoDB on the first request (see src/app.ts).
 */
export default app;
