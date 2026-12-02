import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from '../common/normalizer';
import { CreateTeamsDto } from './dto/inputs-teams.dto';

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async create(dto: CreateTeamsDto, actorId: string) {
    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
      select: { head_manager: true },
    });

    if (!actor) {
      throw new NotFoundException(
        'Usuário autenticado não encontrado',
      );
    }

    const sector = await this.prisma.sectors.findUnique({
      where: { id: BigInt(dto.sector) },
    });

    if (!sector) {
      throw new NotFoundException('Setor não encontrado');
    }

    if (!actor.head_manager) {
      const actorRole = await this.prisma.users_sectors.findFirst({
        where: {
          user: BigInt(actorId),
          sector: BigInt(dto.sector),
          sector_manager: true,
        },
      });

      if (!actorRole) {
        throw new ForbiddenException(
          'Apenas head-manager ou sector-manager do setor pode criar times',
        );
      }
    }

    const normalizedName = normalizeText(dto.name);

    const existingTeams =
      await this.prisma.teams.findMany({
        where: {
          name: {
            contains: normalizedName,
            mode: 'insensitive',
          },
        },
        select: { name: true },
      });

    const existingTeam = existingTeams.find(
      (team) => normalizeText(team.name) === normalizedName,
    );

    if (existingTeam) {
      throw new ConflictException('Time já cadastrado');
    }

    const team = await this.prisma.teams.create({
      data: {
        name: dto.name,
        sector: BigInt(dto.sector),
      },
    });

    return {
      id: team.id.toString(),
      name: team.name,
    };
  }

  async find(
    filters: {
      id?: string;
      name?: string;
    },
    actorId: string,
  ) {
    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
      select: { head_manager: true },
    });

    if (!actor) {
      throw new NotFoundException(
        'Usuário autenticado não encontrado',
      );
    }

    const where: any = {};

    if (filters.id !== undefined) {
      where.id = BigInt(filters.id);
    }

    if (filters.name !== undefined) {
      where.name = {
        contains: normalizeText(filters.name),
        mode: 'insensitive',
      };
    }

    where.status = true;
    where.sectors = { is: { status: true } };

    if (!actor.head_manager) {
      const [sectorRoles, teamRoles] = await Promise.all([
        this.prisma.users_sectors.findMany({
          where: {
            user: BigInt(actorId),
            sector_manager: true,
          },
          select: { sector: true },
        }),
        this.prisma.users_teams.findMany({
          where: { user: BigInt(actorId) },
          select: { team: true },
        }),
      ]);

      const sectorIds = Array.from(
        new Set(sectorRoles.map((role) => role.sector)),
      );
      const assignedTeamIds = Array.from(
        new Set(teamRoles.map((role) => role.team)),
      );

      const scopeConditions: any[] = [];

      if (sectorIds.length > 0) {
        scopeConditions.push({
          sector: {
            in: sectorIds,
          },
        });
      }

      if (assignedTeamIds.length > 0) {
        scopeConditions.push({
          id: {
            in: assignedTeamIds,
          },
        });
      }

      if (scopeConditions.length === 0) {
        return [];
      }

      where.AND = [
        ...(where.AND ?? []),
        {
          OR: scopeConditions,
        },
      ];
    }

    const teams = await this.prisma.teams.findMany({
      where,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        sector: true,
        sectors: { select: { name: true } },
      },
    });

    return teams.map((team) => ({
      id: team.id.toString(),
      name: team.name,
      sectorId: team.sector.toString(),
      sectorName: team.sectors.name,
    }));
  }

  async remove(id: string, actorId: string) {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('ID de time inválido');
    }

    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
      select: { head_manager: true },
    });

    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    const teamId = BigInt(id);
    const team = await this.prisma.teams.findUnique({
      where: { id: teamId },
      select: { id: true, sector: true },
    });

    if (!team) {
      throw new NotFoundException('Time não encontrado');
    }

    if (!actor.head_manager) {
      const actorRole = await this.prisma.users_sectors.findFirst({
        where: {
          user: BigInt(actorId),
          sector: team.sector,
          sector_manager: true,
        },
        select: { id: true },
      });

      if (!actorRole) {
        throw new ForbiddenException(
          'Apenas head-manager ou sector-manager do setor pode inativar times',
        );
      }
    }

    await this.prisma.teams.update({
      where: { id: teamId },
      data: { status: false },
    });

    return { ok: true };
  }
}