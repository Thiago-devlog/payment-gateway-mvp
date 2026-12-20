import Fastify from 'fastify';
import { env } from './config/env.js';
import type { PaymentGateway } from './gateways/payment-gateway.js';
import { StripePaymentGateway } from './gateways/stripe/stripe-gateway.js';
import { checkoutRoutes } from './http/routes/checkout.js';
import { productsRoutes } from './http/routes/products.js';
import { webhookRoutes } from './http/routes/webhooks.js';

export interface BuildServerOptions {
  paymentGateway?: PaymentGateway;
}

export function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
      // Nunca logar headers sensíveis (Authorization, assinaturas de webhook ou cookies)
      redact: ['req.headers.authorization', 'req.headers["stripe-signature"]'],
    },
  });

  const paymentGateway =
    options.paymentGateway ??
    new StripePaymentGateway(env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET);

  app.get('/health', async () => {
    return { status: 'ok', env: env.NODE_ENV };
  });

  app.register(productsRoutes);
  app.register(checkoutRoutes, { paymentGateway });
  app.register(webhookRoutes, { paymentGateway });

  return app;
}

async function start() {
  const app = buildServer();
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Só inicia o servidor HTTP se este arquivo for o ponto de entrada principal
if (process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js')) {
  start();
}
