import 'dotenv/config';
import { z } from 'zod';

/**
 * Validação centralizada de variáveis de ambiente.
 * Falha imediatamente no boot (fail-fast) caso alguma variável obrigatória
 * esteja ausente ou em formato inválido — evitando erros silenciosos em produção.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  APP_URL: z.string().url().default('http://localhost:3333'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  STRIPE_SECRET_KEY: z
    .string()
    .startsWith('sk_test_', 'Use uma chave de Sandbox (sk_test_...) neste MVP')
    .optional(),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .startsWith('whsec_', 'STRIPE_WEBHOOK_SECRET deve começar com whsec_')
    .optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Erro nas variáveis de ambiente:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
