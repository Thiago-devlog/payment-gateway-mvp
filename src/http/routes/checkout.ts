import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError } from '../../domain/order-status.js';
import { MAX_ORDER_QUANTITY, MIN_ORDER_QUANTITY } from '../../domain/pricing.js';
import type { PaymentGateway } from '../../gateways/payment-gateway.js';
import {
  createCheckout,
  getOrderById,
  ProductNotFoundError,
} from '../../services/checkout-service.js';

/**
 * Schema de entrada do checkout.
 * O frontend envia apenas o identificador do produto e a quantidade.
 * Nunca aceitamos preço ou total enviados pelo cliente.
 */
const checkoutBodySchema = z.object({
  productId: z.string().trim().min(1, 'productId é obrigatório'),
  quantity: z
    .number()
    .int('quantity deve ser um número inteiro')
    .min(MIN_ORDER_QUANTITY, `quantity mínima é ${MIN_ORDER_QUANTITY}`)
    .max(MAX_ORDER_QUANTITY, `quantity máxima é ${MAX_ORDER_QUANTITY}`),
});

export interface CheckoutRoutesOptions {
  paymentGateway: PaymentGateway;
}

export async function checkoutRoutes(
  app: FastifyInstance,
  options: CheckoutRoutesOptions,
) {
  app.post('/checkout', async (request, reply) => {
    const parsed = checkoutBodySchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Dados de checkout inválidos',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    try {
      const result = await createCheckout(parsed.data, options.paymentGateway);
      return reply.status(201).send(result);
    } catch (err) {
      if (err instanceof ProductNotFoundError) {
        return reply.status(404).send({ error: err.message });
      }
      if (err instanceof DomainError) {
        return reply.status(400).send({ error: err.message });
      }
      throw err;
    }
  });

  app.get('/orders/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const order = await getOrderById(id);

    if (!order) {
      return reply.status(404).send({ error: `Pedido não encontrado: ${id}` });
    }

    return { order };
  });

  // Rotas de retorno após o usuário sair da página hospedada da Stripe.
  // IMPORTANTE: nunca marque o pedido como PAID aqui! Qualquer usuário pode
  // digitar /checkout/success no navegador. A confirmação real vem só no Webhook.
  app.get('/checkout/success', async (request) => {
    const { orderId } = request.query as { orderId?: string };
    return {
      message:
        'Retorno do checkout recebido. A confirmação definitiva do pagamento é processada via webhook.',
      orderId: orderId ?? null,
    };
  });

  app.get('/checkout/cancel', async (request) => {
    const { orderId } = request.query as { orderId?: string };
    return {
      message: 'Checkout cancelado pelo usuário.',
      orderId: orderId ?? null,
    };
  });
}
