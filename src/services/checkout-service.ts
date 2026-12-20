import { env } from '../config/env.js';
import { DomainError, OrderStatus } from '../domain/order-status.js';
import { calculateOrderTotalInCents } from '../domain/pricing.js';
import type { PaymentGateway } from '../gateways/payment-gateway.js';
import { prisma } from '../repositories/prisma.js';

export class ProductNotFoundError extends DomainError {
  constructor(productId: string) {
    super(`Produto não encontrado ou inativo: ${productId}`);
    this.name = 'ProductNotFoundError';
  }
}

export interface CreateCheckoutInput {
  productId: string;
  quantity: number;
}

export async function getOrderById(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      productId: true,
      quantity: true,
      totalInCents: true,
      status: true,
      gateway: true,
      gatewaySessionId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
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
 * Fluxo seguro de checkout:
 * 1. Busca o produto no banco e calcula o total em centavos no servidor.
 * 2. Cria o Order como PENDING antes de falar com o gateway.
 * 3. Solicita a sessão de pagamento ao PaymentGateway (Port).
 * 4. Salva o gatewaySessionId no pedido e retorna a checkoutUrl.
 *
 * Se o gateway falhar ao criar a sessão, o pedido vai para FAILED para não
 * deixar pedidos órfãos em PENDING.
 */
export async function createCheckout(
  input: CreateCheckoutInput,
  gateway: PaymentGateway,
) {
  const product = await prisma.product.findUnique({
    where: { id: input.productId },
  });

  if (!product || !product.active) {
    throw new ProductNotFoundError(input.productId);
  }

  const totalInCents = calculateOrderTotalInCents(product.priceInCents, input.quantity);

  const pendingOrder = await prisma.order.create({
    data: {
      productId: product.id,
      quantity: input.quantity,
      totalInCents,
      status: OrderStatus.PENDING,
      gateway: gateway.name,
    },
  });

  try {
    const session = await gateway.createCheckoutSession({
      orderId: pendingOrder.id,
      productName: product.name,
      productDescription: product.description,
      unitPriceInCents: product.priceInCents,
      quantity: input.quantity,
      successUrl: `${env.APP_URL}/checkout/success?orderId=${pendingOrder.id}`,
      cancelUrl: `${env.APP_URL}/checkout/cancel?orderId=${pendingOrder.id}`,
    });

    const order = await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { gatewaySessionId: session.sessionId },
      select: {
        id: true,
        productId: true,
        quantity: true,
        totalInCents: true,
        status: true,
        gateway: true,
        gatewaySessionId: true,
        createdAt: true,
      },
    });

    return {
      order,
      checkoutUrl: session.checkoutUrl,
    };
  } catch (err) {
    await prisma.order.update({
      where: { id: pendingOrder.id },
      data: { status: OrderStatus.FAILED },
    });
    throw err;
  }
}
