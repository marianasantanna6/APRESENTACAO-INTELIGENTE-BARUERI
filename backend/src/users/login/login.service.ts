import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeCpf, normalizeText } from '../../common/normalizer';

@Injectable()
export class LoginService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) { }

  async login(login: string, password: string) {
    const normalizedLoginEmail = normalizeText(login);
    const normalizedLoginCpf = normalizeCpf(login);

    if (
      normalizedLoginEmail.includes('@') &&
      !normalizedLoginEmail.endsWith('@barueri.sp.gov.br')
    ) {
      throw new UnauthorizedException('Email ou CPF inválidos');
    }

    const user = await this.prisma.users.findFirst({
      where: {
        OR: [
          { email: normalizedLoginEmail },
          { cpf: normalizedLoginCpf },
        ],
      },
      include: {
        users_sectors: {
          include: {
            sectors: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Email ou CPF inválidos');
    }

    if (!user.status) {
      throw new UnauthorizedException('Usuário desativado');
    }

    const passwordValid = await bcrypt.compare(password, user.password);

    if (!passwordValid) {
      throw new UnauthorizedException('Email ou CPF inválidos');
    }

    const payload = {
      sub: user.id.toString(),
      email: user.email,
    };

    const token = await this.jwtService.signAsync(payload);

    const teamRoles = await this.prisma.users_teams.findMany({
      where: { user: user.id },
    });
    const assignedTeamIds = Array.from(
      new Set(teamRoles.map((role) => role.team)),
    );
    const assignedTeams = assignedTeamIds.length
      ? await this.prisma.teams.findMany({
          where: { id: { in: assignedTeamIds } },
          include: { sectors: true },
        })
      : [];
    const sectorsById = new Map<
      string,
      { id: string; name: string }
    >();
    const teamsById = new Map<
      string,
      {
        id: string;
        name: string;
        sectorId: string;
      }
    >();

    for (const assignment of user.users_sectors) {
      const sectorId = assignment.sector.toString();
      if (!sectorsById.has(sectorId)) {
        sectorsById.set(sectorId, {
          id: sectorId,
          name: assignment.sectors.name,
        });
      }
    }

    for (const team of assignedTeams) {
      const teamId = team.id.toString();
      const sectorId = team.sector.toString();
      if (!teamsById.has(teamId)) {
        teamsById.set(teamId, {
          id: teamId,
          name: team.name,
          sectorId,
        });
      }
      if (!sectorsById.has(sectorId)) {
        sectorsById.set(sectorId, {
          id: sectorId,
          name: team.sectors.name,
        });
      }
    }

    const sectors = Array.from(sectorsById.values());
    const teams = Array.from(teamsById.values());
    const teamManagerIds = Array.from(
      new Set(
        teamRoles.flatMap((role) =>
          role.team_manager
            ? [role.team.toString()]
            : [],
        ),
      ),
    );
    const sectorManagerSectorIds = Array.from(
      new Set(
        user.users_sectors.flatMap((role) =>
          role.sector_manager ? [role.sector] : [],
        ),
      ),
    );
    const sectorManagerTeams = sectorManagerSectorIds.length
      ? await this.prisma.teams.findMany({
          where: { sector: { in: sectorManagerSectorIds } },
          select: { id: true },
          orderBy: { id: 'asc' },
        })
      : [];
    const sectorManagerTeamIds = sectorManagerTeams.map((team) =>
      team.id.toString(),
    );

    return {
      access_token: token,
      user: {
        id: user.id.toString(),
        name: user.name,
        email: user.email,
        cpf: user.cpf,
        photo: user.photo ?? null,

        'team-manager': teamManagerIds,
        'sector-manager': sectorManagerTeamIds,

        // Vínculos agrupados por setor e por time.
        sectors,
        teams,

        head_manager: user.head_manager,
      },
    };
  }
}
