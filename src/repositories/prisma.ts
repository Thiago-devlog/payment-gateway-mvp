import { PrismaClient } from '@prisma/client';

/**
 * Instância compartilhada do PrismaClient para o MVP.
 * Centralizar aqui facilita reaproveitar conexões e, no futuro,
 * adicionar logs de query ou encerramento gracioso (graceful shutdown).
 */
export const prisma = new PrismaClient();
