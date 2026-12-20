import { afterAll, describe, expect, it } from 'vitest';
import type {
  CreateCheckoutSessionInput,
  CreateCheckoutSessionOutput,
  NormalizedWebhookEvent,
  PaymentGateway,
} from '../src/gateways/payment-gateway.js';
import { prisma } from '../src/repositories/prisma.js';
import { buildServer } from '../src/server.js';

/**
 * FakePaymentGateway (Adapter de teste em memória).
 * Graças à interface PaymentGateway (Port), conseguimos testar todo o fluxo
 * HTTP + Service + Prisma sem depender da internet nem da API real da Stripe.
 */
class FakePaymentGateway implements PaymentGateway {
  readonly name = 'stripe';
  lastInput: CreateCheckoutSessionInput | null = null;
  shouldFail = false;

  async createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionOutput> {
    this.lastInput = input;

    if (this.shouldFail) {
      throw new Error('Falha simulada no gateway');
    }

    return {
      sessionId: `cs_test_fake_${input.orderId}`,
      checkoutUrl: `https://checkout.stripe.com/c/pay/cs_test_fake_${input.orderId}`,
    };
  }

  verifyWebhook(): NormalizedWebhookEvent {
    return {
      externalEventId: 'evt_fake',
      rawEventType: 'ignored',
      type: 'ignored',
    };
  }
}

describe('Rotas de Produtos e Checkout (Etapas 3 e 4)', () => {
  const fakeGateway = new FakePaymentGateway();
  const app = buildServer({ paymentGateway: fakeGateway });
  const createdOrderIds: string[] = [];

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
    }
    await app.close();
    await prisma.$disconnect();
  });

  it('GET /products lista os produtos ativos sem expor dados internos', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/products',
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Array.isArray(body.products)).toBe(true);
    expect(body.products.length).toBeGreaterThanOrEqual(2);
    expect(body.products[0]).toMatchObject({
      id: 'prod_landing_page',
      priceInCents: 4990,
    });
  });

  it('POST /checkout cria pedido PENDING, gera sessão no gateway e ignora preço do cliente', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: {
        productId: 'prod_landing_page',
        quantity: 2,
        // Tentativa simulada de adulteração de preço pelo cliente:
        totalInCents: 1,
        priceInCents: 1,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    createdOrderIds.push(body.order.id);

    expect(body.order).toMatchObject({
      productId: 'prod_landing_page',
      quantity: 2,
      totalInCents: 9980, // 4990 * 2 calculado no servidor
      status: 'PENDING',
      gateway: 'stripe',
      gatewaySessionId: `cs_test_fake_${body.order.id}`,
    });
    expect(body.checkoutUrl).toBe(
      `https://checkout.stripe.com/c/pay/cs_test_fake_${body.order.id}`,
    );
    expect(fakeGateway.lastInput).toMatchObject({
      orderId: body.order.id,
      unitPriceInCents: 4990,
      quantity: 2,
    });
  });

  it('POST /checkout marca o pedido como FAILED se o gateway falhar', async () => {
    fakeGateway.shouldFail = true;
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/checkout',
        payload: { productId: 'prod_landing_page', quantity: 1 },
      });

      expect(response.statusCode).toBe(500);
      expect(fakeGateway.lastInput?.orderId).toBeTruthy();

      const failedOrderId = fakeGateway.lastInput!.orderId;
      createdOrderIds.push(failedOrderId);

      const savedOrder = await prisma.order.findUnique({
        where: { id: failedOrderId },
      });
      expect(savedOrder?.status).toBe('FAILED');
      expect(savedOrder?.gatewaySessionId).toBeNull();
    } finally {
      fakeGateway.shouldFail = false;
    }
  });

  it('POST /checkout rejeita quantidade inválida com 400', async () => {
    for (const badQty of [0, -1, 1.5, 101]) {
      const response = await app.inject({
        method: 'POST',
        url: '/checkout',
        payload: { productId: 'prod_landing_page', quantity: badQty },
      });

      expect(response.statusCode).toBe(400);
    }
  });

  it('POST /checkout retorna 404 para produto inexistente', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/checkout',
      payload: { productId: 'prod_nao_existe', quantity: 1 },
    });

    expect(response.statusCode).toBe(404);
  });
});
