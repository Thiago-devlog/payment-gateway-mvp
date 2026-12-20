import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/repositories/prisma.js';
import { buildServer } from '../src/server.js';

describe('Rotas de Produtos e Checkout (Etapa 3)', () => {
  const app = buildServer();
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

  it('POST /checkout cria pedido PENDING calculando o total no backend (ignora preço enviado pelo cliente)', async () => {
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
    });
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
