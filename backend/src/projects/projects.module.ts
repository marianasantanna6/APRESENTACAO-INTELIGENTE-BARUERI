import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ ProjectsController ],
  providers: [ProjectsService, JwtAuthGuard],
})
export class ProjectsModule { }
