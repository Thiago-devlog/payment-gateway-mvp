import Stripe from 'stripe';
import type {
  CreateCheckoutSessionInput,
  CreateCheckoutSessionOutput,
  PaymentGateway,
} from '../payment-gateway.js';

/**
 * ADAPTER da Stripe que implementa a interface PaymentGateway.
 * Toda dependência do SDK oficial da Stripe fica isolada aqui.
 */
export class StripePaymentGateway implements PaymentGateway {
  readonly name = 'stripe';
  private client: Stripe | null;

  constructor(secretKey?: string) {
    this.client = secretKey ? new Stripe(secretKey) : null;
  }

  private getClient(): Stripe {
    if (!this.client) {
      throw new Error(
        'STRIPE_SECRET_KEY não configurada no .env. Adicione sua chave sk_test_... antes de criar sessões na Stripe.',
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
      // metadata viaja junto no webhook da Etapa 5 para sabermos exatamente qual pedido atualizar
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
}
