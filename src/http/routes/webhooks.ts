import type { FastifyInstance } from 'fastify';
import { DomainError } from '../../domain/order-status.js';
import {
  InvalidWebhookSignatureError,
  type PaymentGateway,
} from '../../gateways/payment-gateway.js';
import { processWebhookEvent } from '../../services/webhook-service.js';

export interface WebhookRoutesOptions {
  paymentGateway: PaymentGateway;
}

/**
 * Plugin isolado de rotas de Webhook.
 *
 * Por que o Fastify brilha aqui?
 * Ao registrar `addContentTypeParser` dentro deste plugin encapsulado,
 * APENAS as rotas declaradas aqui recebem o `application/json` como `Buffer`
 * bruto (raw body). Todas as outras rotas (`/checkout`, `/products`) continuam
 * recebendo JSON parseado normalmente!
 */
export async function webhookRoutes(
  app: FastifyInstance,
  options: WebhookRoutesOptions,
) {
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (_request, body, done) => {
      done(null, body);
    },
  );

  app.post('/webhooks/stripe', async (request, reply) => {
    const rawBody = request.body;
    if (!Buffer.isBuffer(rawBody)) {
      return reply.status(400).send({ error: 'Corpo bruto (raw body) inválido.' });
    }

    const signatureHeader = request.headers['stripe-signature'];
    const signature =
      typeof signatureHeader === 'string' ? signatureHeader : '';

    try {
      const event = options.paymentGateway.verifyWebhook(rawBody, signature);
      const result = await processWebhookEvent(options.paymentGateway.name, event);

      request.log.info(
        {
          externalEventId: event.externalEventId,
          eventType: event.rawEventType,
          result,
        },
        'Webhook da Stripe processado',
      );

      // Sempre responder 200 OK para eventos válidos (inclusive duplicados/ignorados),
      // evitando reenvios infinitos por parte do gateway.
      return reply.status(200).send({ received: true, ...result });
    } catch (err) {
      if (err instanceof InvalidWebhookSignatureError) {
        request.log.warn({ err: err.message }, 'Assinatura de webhook rejeitada');
        return reply.status(400).send({ error: err.message });
      }
      if (err instanceof DomainError) {
        request.log.warn({ err: err.message }, 'Transição de estado bloqueada no webhook');
        return reply.status(200).send({
          received: true,
          processed: false,
          status: 'invalid_transition',
          reason: err.message,
        });
      }
      throw err;
    }
  });
}
