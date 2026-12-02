import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [TeamsController ],
  providers: [TeamsService, JwtAuthGuard],
})
export class TeamsModule {}
