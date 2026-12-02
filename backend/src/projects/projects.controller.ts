
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../users/authentication/jwt-auth.guard';
import { ProjectsService } from './projects.service';
import { ProjectsSharesService } from './projects-shares.service';
import { CreateProjectsDto } from './dto/inputs-projects.dto';

@Controller('projects') //Rota pai
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly projectsSharesService: ProjectsSharesService,
  ) { }

  @Post() // Cria projeto ou nova versão
  @UseGuards(JwtAuthGuard)
  create(
    @Body() dto: CreateProjectsDto,
    @Req() req: any,
  ) {
    return this.projectsService.create(dto, req.user.id);
  }

  @Patch(':id') // Altera projeto enquanto está em rascunho
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id') id: string,
    @Body() dto: CreateProjectsDto,
    @Req() req: any,
  ) {
    return this.projectsService.update(id, dto, req.user.id);
  }

  @Patch(':id/approve') // Aprova projeto
  @UseGuards(JwtAuthGuard)
  approve(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.projectsService.approve(id, req.user.id);
  }

  @Patch(':id/deactivate') // Inativa projeto
  @UseGuards(JwtAuthGuard)
  deactivate(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.projectsService.deactivate(id, req.user.id);
  }

  @Delete(':id/reject') // Rejeita projeto
  @UseGuards(JwtAuthGuard)
  reject(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.projectsService.reject(id, req.user.id);
  }

  @Get(':id/pptx')
  @UseGuards(JwtAuthGuard)
  async downloadPptx(
    @Param('id') id: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.projectsService.downloadPptx(id, req.user.id);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Get(':id/share') // Link público ativo do projeto (ou null)
  @UseGuards(JwtAuthGuard)
  getShare(@Param('id') id: string, @Req() req: any) {
    return this.projectsSharesService.get(id, req.user.id);
  }

  @Post(':id/share') // Gera o link público (só projetos aprovados)
  @UseGuards(JwtAuthGuard)
  createShare(@Param('id') id: string, @Req() req: any) {
    return this.projectsSharesService.create(id, req.user.id);
  }

  @Delete(':id/share') // Desativa o link público
  @UseGuards(JwtAuthGuard)
  deactivateShare(@Param('id') id: string, @Req() req: any) {
    return this.projectsSharesService.deactivate(id, req.user.id);
  }

  @Get('awards')
  @UseGuards(JwtAuthGuard)
  searchAwards(
    @Query('name') name: string | undefined,
    @Query('institution') institution: string | undefined,
    @Req() req: any,
  ) {
    return this.projectsService.searchAwards(
      { name, institution },
      req.user.id,
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  find(
    @Req() req: any,
    @Query('id') id?: string,
    @Query('name') name?: string,
    @Query('user') user?: string,
    @Query('team') team?: string,
    @Query('family') family?: string,
    @Query('main_department') main_department?: string,
    @Query('related_departments') related_departments?: string,
    @Query('areas') areas?: string,
    @Query('ods') ods?: string,
    @Query('theme') theme?: string,
    @Query('awards') awards?: string,
    @Query('keywords') keywords?: string,
    @Query('status') status?: string,
    @Query('implementation-date') implementation_date?: string,
    @Query('mine') mine?: string,
  ) {
    return this.projectsService.find(
      {
        id,
        name,
        user,
        team,
        family,
        main_department,
        related_departments,
        areas,
        ods,
        theme,
        awards,
        keywords,
        status,
        implementation_date,
        mine,
      },
      req.user.id,
    );
  }
}
