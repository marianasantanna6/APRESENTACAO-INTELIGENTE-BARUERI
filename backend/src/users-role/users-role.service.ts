import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUsersRoleDto } from './dto/inputs-create-users-role.dto';
import { UpdateUsersRoleDto } from './dto/inputs-update-users-role.dto';

type AssignmentType = 'sector' | 'team';

@Injectable()
export class UsersRoleService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUsersRoleDto, actorId: string) {
    const actorUserId = BigInt(actorId);
    const targetUserId = BigInt(dto.user);
    const actor = await this.prisma.users.findUnique({
      where: { id: actorUserId },
    });

    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    const targetUser = await this.prisma.users.findUnique({
      where: { id: targetUserId },
    });
    if (!targetUser) {
      throw new NotFoundException('Usuário não encontrado');
    }

    let team: { id: bigint; sector: bigint } | null = null;
    let sectorId: bigint;

    const requestedTeamId =
      dto.team === undefined || dto.team === null ? undefined : BigInt(dto.team);
    const requestedSectorId =
      dto.sector === undefined || dto.sector === null
        ? undefined
        : BigInt(dto.sector);

    if (requestedTeamId !== undefined) {
      team = await this.prisma.teams.findUnique({
        where: { id: requestedTeamId },
        select: { id: true, sector: true },
      });

      if (!team) {
        throw new NotFoundException('Time não encontrado');
      }

      sectorId = team.sector;
      if (
        requestedSectorId !== undefined &&
        requestedSectorId !== sectorId
      ) {
        throw new ConflictException(
          'O setor informado não corresponde ao setor do time',
        );
      }
    } else {
      if (requestedSectorId === undefined) {
        throw new BadRequestException(
          'Informe um setor ou um time para criar o vínculo',
        );
      }
      sectorId = requestedSectorId;
    }

    const sector = await this.prisma.sectors.findUnique({
      where: { id: sectorId },
      select: { id: true },
    });
    if (!sector) {
      throw new NotFoundException('Setor não encontrado');
    }

    const sectorManager = dto.sector_manager ?? false;
    const teamManager = dto.team_manager ?? false;
    const teamApprover = dto.team_approver ?? false;

    if (!team && (teamManager || teamApprover)) {
      throw new ConflictException(
        'Team-manager e team-approver precisam estar vinculados a um time',
      );
    }

    let actorIsSectorManager = false;
    let actorIsTeamManager = false;

    if (!actor.head_manager) {
      if (team) {
        actorIsTeamManager = Boolean(
          await this.prisma.users_teams.findFirst({
            where: {
              user: actorUserId,
              team: team.id,
              team_manager: true,
            },
            select: { id: true },
          }),
        );

        if (!actorIsTeamManager) {
          throw new ForbiddenException(
            'Apenas head-manager ou team-manager do time pode adicionar pessoas ao time',
          );
        }
      } else {
        actorIsSectorManager = Boolean(
          await this.prisma.users_sectors.findFirst({
            where: {
              user: actorUserId,
              sector: sectorId,
              sector_manager: true,
            },
            select: { id: true },
          }),
        );

        if (!actorIsSectorManager) {
          throw new ForbiddenException(
            'Apenas head-manager ou sector-manager do setor pode adicionar pessoas ao setor',
          );
        }
      }
    }

    if (sectorManager && !actor.head_manager) {
      throw new ForbiddenException(
        'Apenas head-manager pode atribuir sector-manager',
      );
    }

    if (teamManager && !actor.head_manager) {
      throw new ForbiddenException(
        'Apenas head-manager pode atribuir team-manager',
      );
    }

    if (teamApprover && !actor.head_manager && !actorIsTeamManager) {
      throw new ForbiddenException(
        'Apenas head-manager ou team-manager do time pode atribuir team-approver',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      let sectorAssignment = await tx.users_sectors.findFirst({
        where: { user: targetUserId, sector: sectorId },
      });

      if (!team && sectorAssignment) {
        throw new ConflictException('Usuário já está vinculado a este setor');
      }

      if (team) {
        const existingTeamAssignment = await tx.users_teams.findFirst({
          where: { user: targetUserId, team: team.id },
          select: { id: true },
        });
        if (existingTeamAssignment) {
          throw new ConflictException('Usuário já está vinculado a este time');
        }
      }

      if (!sectorAssignment) {
        sectorAssignment = await tx.users_sectors.create({
          data: {
            user: targetUserId,
            sector: sectorId,
            sector_manager: sectorManager,
          },
        });
      } else if (sectorManager && !sectorAssignment.sector_manager) {
        sectorAssignment = await tx.users_sectors.update({
          where: { id: sectorAssignment.id },
          data: { sector_manager: true },
        });
      }

      const teamAssignment = team
        ? await tx.users_teams.create({
            data: {
              user: targetUserId,
              team: team.id,
              team_manager: teamManager,
              team_approver: teamApprover,
            },
          })
        : null;

      return {
        ok: true,
        sector_assignment_id: `sector-${sectorAssignment.id}`,
        team_assignment_id: teamAssignment
          ? `team-${teamAssignment.id}`
          : null,
      };
    });
  }

  async update(id: string, dto: UpdateUsersRoleDto, actorId: string) {
    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
    });
    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    const assignment = await this.resolveAssignmentId(id);
    if (assignment.type === 'sector') {
      if (dto.team_manager !== undefined || dto.team_approver !== undefined) {
        throw new BadRequestException(
          'Team-manager e team-approver pertencem ao vínculo com time',
        );
      }
      if (dto.sector_manager === undefined) {
        throw new ConflictException(
          'Nenhuma função de setor foi informada para atualização',
        );
      }
      if (!actor.head_manager) {
        throw new ForbiddenException(
          'Apenas head-manager pode alterar sector-manager',
        );
      }

      await this.prisma.users_sectors.update({
        where: { id: assignment.id },
        data: { sector_manager: dto.sector_manager },
      });
      return { ok: true };
    }

    if (dto.sector_manager !== undefined) {
      throw new BadRequestException(
        'Sector-manager pertence ao vínculo com setor',
      );
    }
    if (dto.team_manager === undefined && dto.team_approver === undefined) {
      throw new ConflictException(
        'Nenhuma função de time foi informada para atualização',
      );
    }

    const teamAssignment = await this.prisma.users_teams.findUnique({
      where: { id: assignment.id },
    });
    if (!teamAssignment) {
      throw new NotFoundException('Vínculo com time não encontrado');
    }

    if (dto.team_manager !== undefined && !actor.head_manager) {
      throw new ForbiddenException(
        'Apenas head-manager pode alterar team-manager',
      );
    }

    if (dto.team_approver !== undefined && !actor.head_manager) {
      const actorTeamManager = await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(actorId),
          team: teamAssignment.team,
          team_manager: true,
        },
        select: { id: true },
      });
      if (!actorTeamManager) {
        throw new ForbiddenException(
          'Apenas head-manager ou team-manager do time pode alterar team-approver',
        );
      }
    }

    await this.prisma.users_teams.update({
      where: { id: assignment.id },
      data: {
        ...(dto.team_manager !== undefined
          ? { team_manager: dto.team_manager }
          : {}),
        ...(dto.team_approver !== undefined
          ? { team_approver: dto.team_approver }
          : {}),
      },
    });
    return { ok: true };
  }

  async remove(id: string, actorId: string) {
    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
    });
    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    const assignment = await this.resolveAssignmentId(id);

    if (assignment.type === 'sector') {
      const sectorAssignment = await this.prisma.users_sectors.findUnique({
        where: { id: assignment.id },
      });
      if (!sectorAssignment) {
        throw new NotFoundException('Vínculo com setor não encontrado');
      }

      if (!actor.head_manager) {
        const actorSectorManager = await this.prisma.users_sectors.findFirst({
          where: {
            user: BigInt(actorId),
            sector: sectorAssignment.sector,
            sector_manager: true,
          },
          select: { id: true },
        });
        if (!actorSectorManager) {
          throw new ForbiddenException(
            'Apenas head-manager ou sector-manager do setor pode remover pessoas do setor',
          );
        }
      }

      const sectorTeams = await this.prisma.teams.findMany({
        where: { sector: sectorAssignment.sector },
        select: { id: true },
      });
      const teamIds = sectorTeams.map((team) => team.id);

      await this.prisma.$transaction(async (tx) => {
        if (teamIds.length > 0) {
          await tx.users_teams.deleteMany({
            where: {
              user: sectorAssignment.user,
              team: { in: teamIds },
            },
          });
        }
        await tx.users_sectors.deleteMany({
          where: {
            user: sectorAssignment.user,
            sector: sectorAssignment.sector,
          },
        });
      });

      return { ok: true };
    }

    const teamAssignment = await this.prisma.users_teams.findUnique({
      where: { id: assignment.id },
    });
    if (!teamAssignment) {
      throw new NotFoundException('Vínculo com time não encontrado');
    }

    if (!actor.head_manager) {
      const actorTeamManager = await this.prisma.users_teams.findFirst({
        where: {
          user: BigInt(actorId),
          team: teamAssignment.team,
          team_manager: true,
        },
        select: { id: true },
      });
      if (!actorTeamManager) {
        throw new ForbiddenException(
          'Apenas head-manager ou team-manager do time pode remover pessoas do time',
        );
      }
    }

    await this.prisma.users_teams.delete({
      where: { id: assignment.id },
    });
    return { ok: true };
  }

  async find(
    filters: {
      user?: string;
      sector?: string;
      team?: string;
      sector_manager?: string;
      team_manager?: string;
      team_approver?: string;
    },
    actorId: string,
  ) {
    const actorIdBigInt = BigInt(actorId);
    const actor = await this.prisma.users.findUnique({
      where: { id: actorIdBigInt },
      select: { head_manager: true },
    });
    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    let managedSectorIds: bigint[] = [];
    let managedTeamIds: bigint[] = [];

    if (!actor.head_manager) {
      const [sectorRoles, teamRoles] = await Promise.all([
        this.prisma.users_sectors.findMany({
          where: { user: actorIdBigInt, sector_manager: true },
          select: { sector: true },
        }),
        this.prisma.users_teams.findMany({
          where: { user: actorIdBigInt, team_manager: true },
          select: { team: true },
        }),
      ]);
      managedSectorIds = Array.from(
        new Set(sectorRoles.map((role) => role.sector)),
      );
      managedTeamIds = Array.from(
        new Set(teamRoles.map((role) => role.team)),
      );

      if (managedSectorIds.length === 0 && managedTeamIds.length === 0) {
        throw new ForbiddenException(
          'Apenas head-manager, sector-manager ou team-manager pode consultar vínculos',
        );
      }

      // Gestor de setor gerencia todos os times do setor, não só aqueles em que também é
      // gestor de time: sem isto, quem estava só em outro time do setor não aparecia.
      if (managedSectorIds.length > 0) {
        const sectorTeams = await this.prisma.teams.findMany({
          where: { sector: { in: managedSectorIds } },
          select: { id: true },
        });
        managedTeamIds = Array.from(
          new Set([...managedTeamIds, ...sectorTeams.map((team) => team.id)]),
        );
      }
    }

    const result: Array<Record<string, string | boolean | null>> = [];
    const isSectorOnlyFilter = filters.team === 'null';
    const isTeamSpecificFilter =
      filters.team !== undefined && filters.team !== 'null';

    const sectorAssignmentsCanMatchTeamFilters =
      filters.team_manager !== 'true' && filters.team_approver !== 'true';
    const teamAssignmentsCanMatchSectorFilters =
      filters.sector_manager !== 'true';

    if (
      !isTeamSpecificFilter &&
      sectorAssignmentsCanMatchTeamFilters &&
      (actor.head_manager || managedSectorIds.length > 0)
    ) {
      const sectorWhere: any = {};
      if (filters.user !== undefined) sectorWhere.user = BigInt(filters.user);
      if (filters.sector !== undefined) sectorWhere.sector = BigInt(filters.sector);
      if (filters.sector_manager !== undefined) {
        sectorWhere.sector_manager = filters.sector_manager === 'true';
      }
      if (!actor.head_manager) {
        sectorWhere.sector = {
          ...(filters.sector !== undefined
            ? { equals: BigInt(filters.sector) }
            : {}),
          in: managedSectorIds,
        };
      }

      const sectorAssignments = await this.prisma.users_sectors.findMany({
        where: sectorWhere,
        orderBy: { id: 'asc' },
      });
      result.push(
        ...sectorAssignments.map((assignment) => ({
          id: `sector-${assignment.id}`,
          type: 'sector',
          user: assignment.user.toString(),
          sector: assignment.sector.toString(),
          team: null,
          sector_manager: assignment.sector_manager,
          team_manager: false,
          team_approver: false,
        })),
      );
    }

    if (
      !isSectorOnlyFilter &&
      teamAssignmentsCanMatchSectorFilters &&
      (actor.head_manager || managedTeamIds.length > 0)
    ) {
      const teamWhere: any = {};
      if (filters.user !== undefined) teamWhere.user = BigInt(filters.user);
      if (filters.team !== undefined) teamWhere.team = BigInt(filters.team);
      if (filters.team_manager !== undefined) {
        teamWhere.team_manager = filters.team_manager === 'true';
      }
      if (filters.team_approver !== undefined) {
        teamWhere.team_approver = filters.team_approver === 'true';
      }
      if (!actor.head_manager) {
        teamWhere.team = {
          ...(filters.team !== undefined
            ? { equals: BigInt(filters.team) }
            : {}),
          in: managedTeamIds,
        };
      }

      const teamAssignments = await this.prisma.users_teams.findMany({
        where: teamWhere,
        orderBy: { id: 'asc' },
      });
      const teamIds = Array.from(
        new Set(teamAssignments.map((assignment) => assignment.team)),
      );
      const teams = teamIds.length
        ? await this.prisma.teams.findMany({
            where: { id: { in: teamIds } },
            select: { id: true, sector: true },
          })
        : [];
      const sectorByTeamId = new Map(
        teams.map((team) => [team.id.toString(), team.sector]),
      );

      result.push(
        ...teamAssignments.flatMap((assignment) => {
          const sector = sectorByTeamId.get(assignment.team.toString());
          if (!sector) return [];
          if (
            filters.sector !== undefined &&
            sector !== BigInt(filters.sector)
          ) {
            return [];
          }
          return [{
            id: `team-${assignment.id}`,
            type: 'team',
            user: assignment.user.toString(),
            sector: sector.toString(),
            team: assignment.team.toString(),
            sector_manager: false,
            team_manager: assignment.team_manager,
            team_approver: assignment.team_approver,
          }];
        }),
      );
    }

    return result;
  }

  private async resolveAssignmentId(
    id: string,
  ): Promise<{ type: AssignmentType; id: bigint }> {
    const typedId = /^(sector|team)-(\d+)$/.exec(id);
    if (typedId) {
      return { type: typedId[1] as AssignmentType, id: BigInt(typedId[2]) };
    }

    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('ID de vínculo inválido');
    }

    const numericId = BigInt(id);
    const [sectorAssignment, teamAssignment] = await Promise.all([
      this.prisma.users_sectors.findUnique({ where: { id: numericId } }),
      this.prisma.users_teams.findUnique({ where: { id: numericId } }),
    ]);

    if (sectorAssignment && teamAssignment) {
      throw new BadRequestException(
        'ID de vínculo ambíguo; use o ID retornado com prefixo sector- ou team-',
      );
    }
    if (sectorAssignment) return { type: 'sector', id: numericId };
    if (teamAssignment) return { type: 'team', id: numericId };
    throw new NotFoundException('Vínculo de usuário não encontrado');
  }
}
