import type { FastifyInstance } from 'fastify';
import { listActiveProducts } from '../../services/checkout-service.js';

export async function productsRoutes(app: FastifyInstance) {
  app.get('/products', async () => {
    const products = await listActiveProducts();
    return { products };
  });
}
