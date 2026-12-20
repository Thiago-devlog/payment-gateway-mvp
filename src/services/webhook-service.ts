import { Prisma } from '@prisma/client';
import {
  assertValidOrderTransition,
  OrderStatus,
} from '../domain/order-status.js';
import type {
  NormalizedWebhookEvent,
  NormalizedWebhookEventType,
} from '../gateways/payment-gateway.js';
import { prisma } from '../repositories/prisma.js';

export interface ProcessWebhookResult {
  status:
    | 'duplicate'
    | 'ignored'
    | 'order_not_found'
    | 'already_in_status'
    | 'updated';
  processed: boolean;
  orderId?: string;
  newStatus?: OrderStatus;
}

const EVENT_TO_ORDER_STATUS: Partial<
  Record<NormalizedWebhookEventType, OrderStatus>
> = {
  'checkout.completed': OrderStatus.PAID,
  'checkout.expired': OrderStatus.FAILED,
  'charge.refunded': OrderStatus.REFUNDED,
};

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
  );
}

/**
 * Processa um evento de webhook já autenticado (assinatura verificada).
 *
 * Regra de IDEMPOTÊNCIA:
 * 1. Gravamos `externalEventId` na tabela `WebhookEvent` ANTES de alterar o pedido.
 * 2. Como `externalEventId` tem restrição `@unique` no banco, se o gateway reenviar
 *    o mesmo evento (até em paralelo!), o banco bloqueia com P2002 e respondemos
 *    `duplicate` sem executar efeitos colaterais duas vezes.
 */
export async function processWebhookEvent(
  gatewayName: string,
  event: NormalizedWebhookEvent,
): Promise<ProcessWebhookResult> {
  try {
    await prisma.webhookEvent.create({
      data: {
        gateway: gatewayName,
        externalEventId: event.externalEventId,
        eventType: event.rawEventType,
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return { status: 'duplicate', processed: false };
    }
    throw err;
  }

  const targetStatus = EVENT_TO_ORDER_STATUS[event.type];
  if (!targetStatus) {
    return { status: 'ignored', processed: true };
  }

  const order = event.orderId
    ? await prisma.order.findUnique({ where: { id: event.orderId } })
    : event.gatewaySessionId
      ? await prisma.order.findUnique({
          where: { gatewaySessionId: event.gatewaySessionId },
        })
      : null;

  if (!order) {
    return { status: 'order_not_found', processed: true };
  }

  const currentStatus = order.status as OrderStatus;
  if (currentStatus === targetStatus) {
    return {
      status: 'already_in_status',
      processed: true,
      orderId: order.id,
      newStatus: currentStatus,
    };
  }

  // Garante que nunca violamos a máquina de estados (ex: REFUNDED -> PAID)
  assertValidOrderTransition(currentStatus, targetStatus);

  await prisma.order.update({
    where: { id: order.id },
    data: { status: targetStatus },
  });

  return {
    status: 'updated',
    processed: true,
    orderId: order.id,
    newStatus: targetStatus,
  };
}
