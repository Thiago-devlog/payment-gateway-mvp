export interface CreateCheckoutSessionInput {
  orderId: string;
  productName: string;
  productDescription: string;
  unitPriceInCents: number;
  quantity: number;
  successUrl: string;
  cancelUrl: string;
}

export interface CreateCheckoutSessionOutput {
  sessionId: string;
  checkoutUrl: string;
}

/**
 * PORT (Arquitetura Hexagonal / Ports & Adapters).
 *
 * Define o contrato mínimo que qualquer provedor de pagamento precisa cumprir.
 * O domínio e o CheckoutService dependem apenas desta interface — nunca do SDK
 * da Stripe diretamente. Assim, trocar para Mercado Pago ou Pix no futuro exige
 * apenas criar um novo Adapter, sem reescrever as regras de negócio.
 */
export interface PaymentGateway {
  readonly name: string;
  createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionOutput>;
}
