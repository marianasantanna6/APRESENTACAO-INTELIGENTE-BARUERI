import { Controller, Get, Param } from '@nestjs/common';
import { ProjectsSharesService } from './projects-shares.service';

/** Rotas sem login: página pública de um projeto aprovado compartilhado por link. */
@Controller('public/shares')
export class PublicSharesController {
  constructor(private readonly projectsSharesService: ProjectsSharesService) {}

  @Get(':token')
  get(@Param('token') token: string) {
    return this.projectsSharesService.getPublic(token);
  }
}
