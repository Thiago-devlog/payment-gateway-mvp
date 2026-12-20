import Stripe from 'stripe';
import {
  InvalidWebhookSignatureError,
  type CreateCheckoutSessionInput,
  type CreateCheckoutSessionOutput,
  type NormalizedWebhookEvent,
  type PaymentGateway,
} from '../payment-gateway.js';

/**
 * ADAPTER da Stripe que implementa a interface PaymentGateway.
 * Toda dependência do SDK oficial da Stripe fica isolada aqui.
 */
export class StripePaymentGateway implements PaymentGateway {
  readonly name = 'stripe';
  private client: Stripe | null;
  private webhookSecret?: string;

  constructor(secretKey?: string, webhookSecret?: string) {
    this.client = secretKey ? new Stripe(secretKey) : null;
    this.webhookSecret = webhookSecret;
  }

  private getClient(): Stripe {
    if (!this.client) {
      throw new Error(
        'STRIPE_SECRET_KEY não configurada no .env. Adicione sua chave sk_test_... antes de usar a Stripe.',
      );
    }
    return this.client;
  }

  async createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CreateCheckoutSessionOutput> {
    const stripe = this.getClient();

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: input.orderId,
      // metadata viaja junto no webhook para sabermos exatamente qual pedido atualizar
      metadata: {
        orderId: input.orderId,
      },
      line_items: [
        {
          quantity: input.quantity,
          price_data: {
            currency: 'brl',
            unit_amount: input.unitPriceInCents,
            product_data: {
              name: input.productName,
              description: input.productDescription,
            },
          },
        },
      ],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });

    if (!session.url) {
      throw new Error('Stripe não retornou uma URL de checkout válida.');
    }

    return {
      sessionId: session.id,
      checkoutUrl: session.url,
    };
  }

  /**
   * Valida a assinatura HMAC enviada no header `stripe-signature` usando o
   * corpo bruto (rawBody) da requisição. Se um único byte for alterado,
   * `constructEvent` rejeita o payload.
   */
  verifyWebhook(rawBody: Buffer, signature: string): NormalizedWebhookEvent {
    if (!this.webhookSecret) {
      throw new Error(
        'STRIPE_WEBHOOK_SECRET não configurada no .env. Rode `stripe listen` e adicione o whsec_... no .env.',
      );
    }

    if (!signature) {
      throw new InvalidWebhookSignatureError('Header stripe-signature ausente.');
    }

    const stripe = this.getClient();
    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Assinatura inválida';
      throw new InvalidWebhookSignatureError(
        `Assinatura de webhook da Stripe inválida: ${detail}`,
      );
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        return {
          externalEventId: event.id,
          rawEventType: event.type,
          type: 'checkout.completed',
          orderId: session.metadata?.orderId ?? session.client_reference_id ?? undefined,
          gatewaySessionId: session.id,
        };
      }

      case 'checkout.session.expired': {
        const session = event.data.object as Stripe.Checkout.Session;
        return {
          externalEventId: event.id,
          rawEventType: event.type,
          type: 'checkout.expired',
          orderId: session.metadata?.orderId ?? session.client_reference_id ?? undefined,
          gatewaySessionId: session.id,
        };
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        return {
          externalEventId: event.id,
          rawEventType: event.type,
          type: 'charge.refunded',
          orderId: charge.metadata?.orderId ?? undefined,
        };
      }

      default:
        return {
          externalEventId: event.id,
          rawEventType: event.type,
          type: 'ignored',
        };
    }
  }
}
