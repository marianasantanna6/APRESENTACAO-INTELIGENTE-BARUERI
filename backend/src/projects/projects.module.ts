import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { PublicSharesController } from './public-shares.controller';
import { ProjectsService } from './projects.service';
import { ProjectsSharesService } from './projects-shares.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [ PrismaModule ],
  controllers: [ ProjectsController, PublicSharesController ],
  providers: [ ProjectsService, ProjectsSharesService ]
})
export class ProjectsModule { }
