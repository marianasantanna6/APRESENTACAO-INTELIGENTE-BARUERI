import { Module } from '@nestjs/common';
import { RegisterController } from './register.controller';
import { RegisterService } from './register.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthenticationModule } from '../authentication/authentication.module';
import { JwtAuthGuard } from '../authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [RegisterController],
  providers: [RegisterService, JwtAuthGuard],
})
export class RegisterModule { }
