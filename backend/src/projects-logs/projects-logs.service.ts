import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface ProjectsLogsFilters {
  user?: string;
  project?: string;
  action?: string;
  mine_projects?: boolean;
}

@Injectable()
export class ProjectsLogsService {
  constructor(
    private readonly prisma: PrismaService,
  ) { }

  private parseId(value?: string): bigint | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (!/^[1-9]\d*$/.test(value)) {
      throw new BadRequestException('ID de filtro inválido.');
    }

    return BigInt(value);
  }

  async find(
    actorId: string | number,
    filters: ProjectsLogsFilters = {},
  ) {
    const actor = this.parseId(String(actorId));

    if (actor === undefined) {
      throw new BadRequestException('ID de usuário inválido.');
    }

    const userFilter = this.parseId(filters.user);
    const projectFilter = this.parseId(filters.project);
    const actionFilter = filters.action?.trim();
    const mineProjects = filters.mine_projects === true;

    const currentUser = await this.prisma.users.findUnique({
      where: { id: actor },
      select: { head_manager: true },
    });

    if (!currentUser) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    const where: any = {};

    // Filtros opcionais.
    if (userFilter !== undefined) {
      where.user = userFilter;
    }

    if (projectFilter !== undefined) {
      where.project = projectFilter;
    }

    if (actionFilter) {
      where.action = {
        contains: actionFilter,
        mode: 'insensitive',
      };
    }

    // mine_projects=true: retorna logs de projetos cujo criador é o usuário autenticado
    if (mineProjects) {
      where.projects = {
        is: {
          user: actor,
        },
      };
      return this.getLogs(where);
    }

    // Head manager pode consultar todos os logs.
    if (currentUser.head_manager) {
      return this.getLogs(where);
    }

    const [sectorRoles, teamRoles] = await Promise.all([
      this.prisma.users_sectors.findMany({
        where: { user: actor, sector_manager: true },
        select: { sector: true },
      }),
      this.prisma.users_teams.findMany({
        where: { user: actor, team_manager: true },
        select: { team: true },
      }),
    ]);

    const managedSectorIds = new Set<string>();
    const managedTeamIds = new Set<string>();

    for (const role of sectorRoles) {
      managedSectorIds.add(role.sector.toString());
    }

    for (const role of teamRoles) {
      managedTeamIds.add(role.team.toString());
    }

    const isManager =
      managedSectorIds.size > 0 ||
      managedTeamIds.size > 0;

    // Usuário comum: somente os próprios logs.
    if (!isManager) {
      if (userFilter !== undefined && userFilter !== actor) {
        return [];
      }

      where.user = actor;
      return this.getLogs(where);
    }

    // Equipes vinculadas aos setores gerenciados.
    if (managedSectorIds.size > 0) {
      const sectorTeams = await this.prisma.teams.findMany({
        where: {
          sector: {
            in: [...managedSectorIds].map(BigInt),
          },
        },
        select: { id: true },
      });

      for (const team of sectorTeams) {
        managedTeamIds.add(team.id.toString());
      }
    }

    const authorizedTeamIds = [...managedTeamIds].map(BigInt);

    // Gestores consultam o histórico dos times autorizados e também o dos próprios
    // projetos e das próprias ações em outros times (antes isso sumia para eles).
    where.AND = [
      ...(where.AND ?? []),
      {
        OR: [
          ...(authorizedTeamIds.length > 0
            ? [{ projects: { is: { team: { in: authorizedTeamIds } } } }]
            : []),
          { projects: { is: { user: actor } } },
          { user: actor },
        ],
      },
    ];

    return this.getLogs(where);
  }

  private async getLogs(where: any) {
    const logs = await this.prisma.projects_logs.findMany({
      where,
      orderBy: { moment: 'desc' },
      include: {
        projects: { select: { name: true } },
        users: { select: { name: true } },
      },
    });

    return logs.map((log) => ({
      id: log.id.toString(),
      user: log.user.toString(),
      action: log.action,
      project: log.project.toString(),
      moment: log.moment,
      // Nomes para as notificações não mostrarem só "Projeto aprovado".
      project_name: log.projects?.name ?? null,
      user_name: log.users?.name ?? null,
    }));
  }
}
