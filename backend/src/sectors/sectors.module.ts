import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SectorsController } from './sectors.controller';
import { SectorsService } from './sectors.service';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ SectorsController ],
  providers: [SectorsService, JwtAuthGuard],
})
export class SectorsModule {}
