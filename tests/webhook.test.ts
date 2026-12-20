import Stripe from 'stripe';
import { afterAll, describe, expect, it } from 'vitest';
import { StripePaymentGateway } from '../src/gateways/stripe/stripe-gateway.js';
import { prisma } from '../src/repositories/prisma.js';
import { buildServer } from '../src/server.js';

const TEST_STRIPE_KEY = 'sk_test_mock_key_for_local_signature_tests';
const TEST_WEBHOOK_SECRET = 'whsec_test_secret_for_local_signature_tests';

const stripeHelper = new Stripe(TEST_STRIPE_KEY);

function signPayload(payloadObj: Record<string, unknown>) {
  const payload = JSON.stringify(payloadObj);
  const signature = stripeHelper.webhooks.generateTestHeaderString({
    payload,
    secret: TEST_WEBHOOK_SECRET,
  });
  return { payload, signature };
}

describe('Webhook da Stripe — Assinatura, Raw Body e Idempotência (Etapa 5)', () => {
  const gateway = new StripePaymentGateway(TEST_STRIPE_KEY, TEST_WEBHOOK_SECRET);
  const app = buildServer({ paymentGateway: gateway });

  const createdOrderIds: string[] = [];
  const createdEventIds: string[] = [];

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await prisma.webhookEvent.deleteMany({
        where: { externalEventId: { in: createdEventIds } },
      });
    }
    if (createdOrderIds.length > 0) {
      await prisma.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
    }
    await app.close();
    await prisma.$disconnect();
  });

  async function createTestOrder() {
    const order = await prisma.order.create({
      data: {
        productId: 'prod_landing_page',
        quantity: 1,
        totalInCents: 4990,
        status: 'PENDING',
        gateway: 'stripe',
      },
    });
    createdOrderIds.push(order.id);
    return order;
  }

  it('rejeita requisição sem header stripe-signature (400)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ id: 'evt_sem_assinatura', type: 'checkout.session.completed' }),
    });

    expect(response.statusCode).toBe(400);
  });

  it('rejeita payload adulterado após a assinatura (proteção via raw body + HMAC)', async () => {
    const order = await createTestOrder();
    const { payload, signature } = signPayload({
      id: `evt_tampered_${order.id}`,
      type: 'checkout.session.completed',
      data: { object: { id: `cs_tampered_${order.id}`, metadata: { orderId: order.id } } },
    });

    // Simula um atacante alterando 1 único caractere no JSON depois de assinado
    const tamperedPayload = payload.replace('completed', 'complet3d');

    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signature,
      },
      payload: tamperedPayload,
    });

    expect(response.statusCode).toBe(400);

    const unchanged = await prisma.order.findUnique({ where: { id: order.id } });
    expect(unchanged?.status).toBe('PENDING');
  });

  it('marca pedido como PAID com assinatura válida e ignora reenvio duplicado (idempotência)', async () => {
    const order = await createTestOrder();
    const eventId = `evt_paid_${order.id}`;
    createdEventIds.push(eventId);

    const { payload, signature } = signPayload({
      id: eventId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: `cs_paid_${order.id}`,
          metadata: { orderId: order.id },
        },
      },
    });

    // 1º envio: processa e atualiza o pedido para PAID
    const first = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signature,
      },
      payload,
    });

    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      received: true,
      processed: true,
      status: 'updated',
      orderId: order.id,
      newStatus: 'PAID',
    });

    const paidOrder = await prisma.order.findUnique({ where: { id: order.id } });
    expect(paidOrder?.status).toBe('PAID');

    // 2º envio (mesmo externalEventId): responde 200 sem reprocessar
    const duplicate = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signature,
      },
      payload,
    });

    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({
      received: true,
      processed: false,
      status: 'duplicate',
    });
  });

  it('marca pedido como FAILED quando recebe checkout.session.expired', async () => {
    const order = await createTestOrder();
    const eventId = `evt_expired_${order.id}`;
    createdEventIds.push(eventId);

    const { payload, signature } = signPayload({
      id: eventId,
      type: 'checkout.session.expired',
      data: {
        object: {
          id: `cs_expired_${order.id}`,
          metadata: { orderId: order.id },
        },
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': signature,
      },
      payload,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'updated',
      newStatus: 'FAILED',
    });
  });
});
