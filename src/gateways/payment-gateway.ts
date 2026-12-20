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

export type NormalizedWebhookEventType =
  | 'checkout.completed'
  | 'checkout.expired'
  | 'charge.refunded'
  | 'ignored';

export interface NormalizedWebhookEvent {
  externalEventId: string;
  rawEventType: string;
  type: NormalizedWebhookEventType;
  orderId?: string;
  gatewaySessionId?: string;
}

/**
 * Erro lançado quando a assinatura criptográfica do webhook é inválida ou ausente.
 * Indica possível tentativa de falsificação ou segredo (whsec_) incorreto.
 */
export class InvalidWebhookSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidWebhookSignatureError';
  }
}

/**
 * PORT (Arquitetura Hexagonal / Ports & Adapters).
 *
 * Define o contrato mínimo que qualquer provedor de pagamento precisa cumprir.
 * O domínio e os serviços dependem apenas desta interface — nunca do SDK
 * da Stripe diretamente. Assim, trocar para Mercado Pago ou Pix no futuro exige
 * apenas criar um novo Adapter, sem reescrever as regras de negócio.
 */
export interface PaymentGateway {
  readonly name: string;
  createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionOutput>;
  verifyWebhook(rawBody: Buffer, signature: string): NormalizedWebhookEvent;
}
