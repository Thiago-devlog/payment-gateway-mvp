/**
 * Erro de regra de negócio do domínio.
 * Diferente de erros técnicos (banco fora do ar, timeout de rede),
 * indica que uma operação violou uma invariante do negócio.
 */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export const OrderStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/**
 * Máquina de estados explícita do pedido:
 * - PENDING  → PAID | FAILED
 * - PAID     → REFUNDED
 * - FAILED   → (estado final)
 * - REFUNDED → (estado final)
 *
 * Isso impede bugs críticos como um pedido já reembolsado voltar para PAID
 * por causa de um webhook atrasado ou fora de ordem.
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.PAID, OrderStatus.FAILED],
  [OrderStatus.PAID]: [OrderStatus.REFUNDED],
  [OrderStatus.FAILED]: [],
  [OrderStatus.REFUNDED]: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertValidOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrderStatus(from, to)) {
    throw new DomainError(`Transição de status inválida: ${from} → ${to}`);
  }
}
