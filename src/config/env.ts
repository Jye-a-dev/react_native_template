import { z } from 'zod';

declare const process: {
  env: Record<string, string | undefined>;
};

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8000),
  APP_URL: z.string().url().default('http://localhost:8000'),
  API_BASE_URL: z.string().url().default('http://localhost:3000/api'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map(issue => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`[env] Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export const env: AppEnv = parseEnv({
  PORT: process.env.PORT,
  APP_URL: process.env.APP_URL,
  API_BASE_URL: process.env.API_BASE_URL,
});
