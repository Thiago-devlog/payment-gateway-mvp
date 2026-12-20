import { DomainError, OrderStatus } from '../domain/order-status.js';
import { calculateOrderTotalInCents } from '../domain/pricing.js';
import { prisma } from '../repositories/prisma.js';

export class ProductNotFoundError extends DomainError {
  constructor(productId: string) {
    super(`Produto não encontrado ou inativo: ${productId}`);
    this.name = 'ProductNotFoundError';
  }
}

export interface CreatePendingOrderInput {
  productId: string;
  quantity: number;
}

export async function listActiveProducts() {
  return prisma.product.findMany({
    where: { active: true },
    orderBy: { priceInCents: 'asc' },
    select: {
      id: true,
      name: true,
      description: true,
      priceInCents: true,
    },
  });
}

/**
 * Cria um pedido PENDING calculando o total exclusivamente no servidor.
 * Mesmo que um atacante envie "price" ou "totalInCents" no payload HTTP,
 * esses campos são ignorados: o preço unitário sempre vem do banco de dados.
 */
export async function createPendingOrder(input: CreatePendingOrderInput) {
  const product = await prisma.product.findUnique({
    where: { id: input.productId },
  });

  if (!product || !product.active) {
    throw new ProductNotFoundError(input.productId);
  }

  const totalInCents = calculateOrderTotalInCents(product.priceInCents, input.quantity);

  return prisma.order.create({
    data: {
      productId: product.id,
      quantity: input.quantity,
      totalInCents,
      status: OrderStatus.PENDING,
      gateway: 'stripe',
    },
    select: {
      id: true,
      productId: true,
      quantity: true,
      totalInCents: true,
      status: true,
      gateway: true,
      createdAt: true,
    },
  });
}
