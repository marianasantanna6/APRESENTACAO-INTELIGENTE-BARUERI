import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { UsersRoleController } from './users-role.controller';
import { UsersRoleService } from './users-role.service';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ UsersRoleController  ],
  providers: [UsersRoleService, JwtAuthGuard],
})
export class UsersRoleModule {}
