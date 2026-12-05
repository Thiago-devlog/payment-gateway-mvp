import { describe, expect, it } from 'vitest';
import {
  assertValidOrderTransition,
  canTransitionOrderStatus,
  DomainError,
  OrderStatus,
} from '../src/domain/order-status.js';
import { calculateOrderTotalInCents } from '../src/domain/pricing.js';

describe('Máquina de Estados do Pedido', () => {
  it('permite transições válidas do ciclo de pagamento', () => {
    expect(canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.PAID)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.FAILED)).toBe(true);
    expect(canTransitionOrderStatus(OrderStatus.PAID, OrderStatus.REFUNDED)).toBe(true);
  });

  it('bloqueia transições inválidas ou regressões de estado', () => {
    expect(() =>
      assertValidOrderTransition(OrderStatus.PAID, OrderStatus.PENDING),
    ).toThrow(DomainError);

    expect(() =>
      assertValidOrderTransition(OrderStatus.PAID, OrderStatus.FAILED),
    ).toThrow(DomainError);

    expect(() =>
      assertValidOrderTransition(OrderStatus.FAILED, OrderStatus.PAID),
    ).toThrow(DomainError);

    expect(() =>
      assertValidOrderTransition(OrderStatus.REFUNDED, OrderStatus.PAID),
    ).toThrow(DomainError);
  });
});

describe('Cálculo de Preço no Domínio', () => {
  it('calcula corretamente o total em centavos', () => {
    // Ex: R$ 49,90 (4990 centavos) x 3 unidades = R$ 149,70 (14970 centavos)
    expect(calculateOrderTotalInCents(4990, 3)).toBe(14970);
  });

  it('rejeita quantidade inválida (zero, negativa, decimal ou absurda)', () => {
    expect(() => calculateOrderTotalInCents(1000, 0)).toThrow(DomainError);
    expect(() => calculateOrderTotalInCents(1000, -2)).toThrow(DomainError);
    expect(() => calculateOrderTotalInCents(1000, 1.5)).toThrow(DomainError);
    expect(() => calculateOrderTotalInCents(1000, 101)).toThrow(DomainError);
  });

  it('rejeita preço unitário inválido', () => {
    expect(() => calculateOrderTotalInCents(0, 1)).toThrow(DomainError);
    expect(() => calculateOrderTotalInCents(19.99, 1)).toThrow(DomainError);
  });
});
