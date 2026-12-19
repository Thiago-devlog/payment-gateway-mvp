import { DomainError } from './order-status.js';

export const MIN_ORDER_QUANTITY = 1;
export const MAX_ORDER_QUANTITY = 100;

/**
 * Calcula o valor total do pedido em centavos (inteiros).
 *
 * Regra de ouro em pagamentos: NUNCA use ponto flutuante (Float) para dinheiro.
 * Em JS, 0.1 + 0.2 === 0.30000000000000004 — isso gera divergência de centavos.
 */
export function calculateOrderTotalInCents(
  unitPriceInCents: number,
  quantity: number,
): number {
  if (!Number.isInteger(unitPriceInCents) || unitPriceInCents <= 0) {
    throw new DomainError(
      'O preço unitário deve ser um número inteiro positivo em centavos.',
    );
  }

  if (
    !Number.isInteger(quantity) ||
    quantity < MIN_ORDER_QUANTITY ||
    quantity > MAX_ORDER_QUANTITY
  ) {
    throw new DomainError(
      `A quantidade deve ser um número inteiro entre ${MIN_ORDER_QUANTITY} e ${MAX_ORDER_QUANTITY}.`,
    );
  }

  return unitPriceInCents * quantity;
}
