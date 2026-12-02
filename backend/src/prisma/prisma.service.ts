import { Injectable } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    });

    // O pooler do Supabase às vezes demora mais que os 2 s padrão para liberar uma conexão;
    // sem folga, a gravação de um projeto falhava (P2028) depois de minutos de geração pela IA.
    super({ adapter, transactionOptions: { maxWait: 15_000, timeout: 30_000 } });
  }
}