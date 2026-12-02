import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ManagementController } from './management.controller';
import { ManagementService } from './management.service';
import { AuthenticationModule } from '../authentication/authentication.module';
import { JwtAuthGuard } from '../authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ ManagementController ],
  providers: [ManagementService, JwtAuthGuard],
  exports: [  ManagementService ],
})
export class ManagementModule { }
