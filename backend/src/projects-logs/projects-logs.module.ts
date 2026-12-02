import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProjectsLogsController } from './projects-logs.controller';
import { ProjectsLogsService } from './projects-logs.service';
import { AuthenticationModule } from '../users/authentication/authentication.module';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';

@Module({
  imports: [PrismaModule, AuthenticationModule],
  controllers: [ProjectsLogsController],
  providers: [ProjectsLogsService, JwtAuthGuard],
})
export class ProjectsLogsModule {}
