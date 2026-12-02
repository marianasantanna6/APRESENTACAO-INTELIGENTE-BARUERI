import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from './projects.service';

/** Status de projeto aprovado/ativo: só ele pode ter link público. */
const APPROVED_STATUS = 2;

type ShareRow = {
  token: string;
  created_at: Date;
  views: number;
};

/**
 * Links públicos de projetos aprovados. Quem tem o link vê os slides e baixa o PDF
 * sem login; o link para de funcionar se for desativado ou se o projeto deixar de
 * estar aprovado.
 */
@Injectable()
export class ProjectsSharesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  private serialize(share: ShareRow | null, canManage: boolean) {
    return {
      share: share
        ? {
            token: share.token,
            created_at: share.created_at,
            views: share.views,
          }
        : null,
      can_manage: canManage,
    };
  }

  private async loadProject(projectId: string, userId: string) {
    if (!(await this.projectsService.canView(projectId, userId))) {
      throw new ForbiddenException('Você não tem acesso a este projeto');
    }
    const project = await this.prisma.projects.findUnique({
      where: { id: BigInt(projectId) },
      select: { id: true, user: true, team: true, status: true },
    });
    if (!project) throw new NotFoundException('Projeto não encontrado');
    return project;
  }

  /** Autor, head-manager, gerente do time ou gestor do setor do time podem desativar o link. */
  private async canManage(
    project: { user: bigint; team: bigint },
    userId: string,
  ): Promise<boolean> {
    const uid = BigInt(userId);
    if (project.user === uid) return true;

    const [user, teamRole, team] = await Promise.all([
      this.prisma.users.findUnique({ where: { id: uid }, select: { head_manager: true } }),
      this.prisma.users_teams.findFirst({
        where: { user: uid, team: project.team, team_manager: true },
        select: { id: true },
      }),
      this.prisma.teams.findUnique({ where: { id: project.team }, select: { sector: true } }),
    ]);
    if (user?.head_manager || teamRole) return true;
    if (!team) return false;

    const sectorRole = await this.prisma.users_sectors.findFirst({
      where: { user: uid, sector: team.sector, sector_manager: true },
      select: { id: true },
    });
    return sectorRole !== null;
  }

  private activeShare(projectId: bigint) {
    return this.prisma.projects_shares.findFirst({
      where: { project: projectId, active: true },
      select: { token: true, created_at: true, views: true },
    });
  }

  async get(projectId: string, userId: string) {
    const project = await this.loadProject(projectId, userId);
    const share = await this.activeShare(project.id);
    return this.serialize(share, await this.canManage(project, userId));
  }

  /** Devolve o link ativo do projeto ou cria um, se ainda não houver. */
  async create(projectId: string, userId: string) {
    const project = await this.loadProject(projectId, userId);
    if (project.status !== APPROVED_STATUS) {
      throw new ForbiddenException('Só projetos aprovados podem ser compartilhados');
    }

    let share = await this.activeShare(project.id);
    if (!share) {
      try {
        share = await this.prisma.projects_shares.create({
          data: {
            project: project.id,
            token: randomBytes(18).toString('base64url'),
            created_by: BigInt(userId),
          },
          select: { token: true, created_at: true, views: true },
        });
      } catch {
        // Duas pessoas gerando ao mesmo tempo: o índice único deixa só um ativo.
        share = await this.activeShare(project.id);
        if (!share) throw new BadGatewayException('Não foi possível gerar o link');
      }
    }
    return this.serialize(share, await this.canManage(project, userId));
  }

  async deactivate(projectId: string, userId: string) {
    const project = await this.loadProject(projectId, userId);
    if (!(await this.canManage(project, userId))) {
      throw new ForbiddenException(
        'Só o autor ou um gestor do time pode desativar o link público',
      );
    }
    await this.prisma.projects_shares.updateMany({
      where: { project: project.id, active: true },
      data: { active: false },
    });
    return this.serialize(null, true);
  }

  /** Conteúdo da página pública. Não exige login. */
  async getPublic(token: string) {
    const share = await this.prisma.projects_shares.findUnique({
      where: { token },
      select: {
        id: true,
        active: true,
        projects: {
          select: {
            name: true,
            short_description: true,
            status: true,
            version: true,
            last_update: true,
            pdf_url: true,
            json_url: true,
            teams: { select: { name: true } },
          },
        },
      },
    });

    const project = share?.projects;
    if (!share || !share.active || !project || project.status !== APPROVED_STATUS) {
      throw new NotFoundException('Este link não está disponível');
    }

    const slides = project.json_url
      ? await this.projectsService.getSlideImages(project.json_url)
      : { images: [], pdfUrl: null };

    await this.prisma.projects_shares.update({
      where: { id: share.id },
      data: { views: { increment: 1 } },
    });

    return {
      title: project.name,
      short_description: project.short_description,
      team: project.teams?.name ?? null,
      version: project.version.toString(),
      last_update: project.last_update,
      slide_images: slides.images,
      pdf_url: project.pdf_url || slides.pdfUrl,
    };
  }
}
