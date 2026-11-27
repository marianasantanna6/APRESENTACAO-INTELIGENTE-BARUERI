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
        users_role: {
          include: {
            teams: true,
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

    for (const userRole of user.users_role) {
      const sectorId = userRole.sector.toString();
      if (!sectorsById.has(sectorId)) {
        sectorsById.set(sectorId, {
          id: sectorId,
          name: userRole.sectors.name,
        });
      }

      if (userRole.team === null || userRole.teams === null) {
        continue;
      }

      const teamId = userRole.team.toString();
      if (!teamsById.has(teamId)) {
        teamsById.set(teamId, {
          id: teamId,
          name: userRole.teams.name,
          sectorId,
        });
      }
    }

    const sectors = Array.from(sectorsById.values());
    const teams = Array.from(teamsById.values());
    const teamManagerIds = Array.from(
      new Set(
        user.users_role.flatMap((role) =>
          role.team_manager && role.team !== null
            ? [role.team.toString()]
            : [],
        ),
      ),
    );
    const sectorManagerSectorIds = Array.from(
      new Set(
        user.users_role.flatMap((role) =>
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
