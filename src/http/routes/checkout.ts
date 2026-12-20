import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError } from '../../domain/order-status.js';
import { MAX_ORDER_QUANTITY, MIN_ORDER_QUANTITY } from '../../domain/pricing.js';
import {
  createPendingOrder,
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

export async function checkoutRoutes(app: FastifyInstance) {
  app.post('/checkout', async (request, reply) => {
    const parsed = checkoutBodySchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Dados de checkout inválidos',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    try {
      const order = await createPendingOrder(parsed.data);
      return reply.status(201).send({ order });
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
}
