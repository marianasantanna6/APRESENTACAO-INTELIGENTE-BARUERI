import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { PublicSharesController } from './public-shares.controller';
import { ProjectsService } from './projects.service';
import { ProjectsSharesService } from './projects-shares.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ProjectsController, PublicSharesController],
  providers: [ProjectsService, ProjectsSharesService, JwtAuthGuard],
})
export class ProjectsModule {}
