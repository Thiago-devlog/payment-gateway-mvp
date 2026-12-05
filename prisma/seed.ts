import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const products = [
    {
      id: 'prod_landing_page',
      name: 'Template Landing Page Pro',
      description: 'Código-fonte completo otimizado para conversão (uso didático)',
      priceInCents: 4990, // R$ 49,90
      active: true,
    },
    {
      id: 'prod_ui_kit',
      name: 'UI Kit Vitrine Digital',
      description: 'Componentes reutilizáveis para vitrines tstudiodev',
      priceInCents: 9900, // R$ 99,00
      active: true,
    },
  ];

  for (const product of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: {
        name: product.name,
        description: product.description,
        priceInCents: product.priceInCents,
        active: product.active,
      },
      create: product,
    });
  }

  console.log('✅ Seed concluído: 2 produtos disponíveis para teste.');
}

main()
  .catch((err) => {
    console.error('❌ Erro no seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
