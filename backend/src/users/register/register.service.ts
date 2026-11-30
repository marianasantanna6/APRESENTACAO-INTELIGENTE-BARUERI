import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeCpf, normalizeText } from '../../common/normalizer';
import {
  deleteProfilePicture,
  uploadProfilePicture,
} from '../../common/profile-picture-storage';
import { CreateRegisterDto } from './dto/inputs-register.dto';

type CreatedUser = {
  id: string;
  name: string;
  email: string;
};

@Injectable()
export class RegisterService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dtos: CreateRegisterDto[], actorId: string): Promise<CreatedUser[]> {
    if (dtos.length === 0) {
      throw new BadRequestException('Informe ao menos um usuário');
    }

    const actor = await this.prisma.users.findUnique({
      where: { id: BigInt(actorId) },
    });

    if (!actor) {
      throw new NotFoundException('Usuário autenticado não encontrado');
    }

    if (!actor.head_manager) {
      throw new ForbiddenException(
        'Apenas head-manager pode criar usuários',
      );
    }

    const normalizedUsers = dtos.map((dto) => ({
      dto,
      email: normalizeText(dto.email),
      cpf: normalizeCpf(dto.cpf),
    }));

    const emails = normalizedUsers.map((user) => user.email);
    const cpfs = normalizedUsers.map((user) => user.cpf);

    if (
      new Set(emails).size !== emails.length ||
      new Set(cpfs).size !== cpfs.length
    ) {
      throw new ConflictException(
        'A lista contém email ou CPF repetido',
      );
    }

    if (emails.some((email) => !email.endsWith('@barueri.sp.gov.br'))) {
      throw new BadRequestException(
        'Apenas emails @barueri.sp.gov.br podem ser cadastrados',
      );
    }

    const existingUsers = await this.prisma.users.findMany({
      where: {
        OR: [{ email: { in: emails } }, { cpf: { in: cpfs } }],
      },
      select: { email: true, cpf: true },
    });

    if (existingUsers.length > 0) {
      throw new ConflictException(
        'Um ou mais CPFs ou emails já estão cadastrados',
      );
    }

    const usersToCreate = await Promise.all(
      normalizedUsers.map(async ({ dto, email, cpf }) => ({
        name: dto.name,
        email,
        cpf,
        password: await bcrypt.hash(dto.password, 10),
        photo: dto.photo ?? null,
      })),
    );

    const uploadedPhotoPaths: string[] = [];

    try {
      for (const user of usersToCreate) {
        if (user.photo?.startsWith('data:')) {
          const uploadedPhoto = await uploadProfilePicture(user.photo);
          uploadedPhotoPaths.push(uploadedPhoto.path);
          user.photo = uploadedPhoto.publicUrl;
        }
      }

      const createdUsers = await this.prisma.$transaction(async (tx) =>
        Promise.all(
          usersToCreate.map((user) =>
            tx.users.create({
              data: user,
              select: { id: true, name: true, email: true },
            }),
          ),
        ),
      );

      return createdUsers.map((user) => ({
        id: user.id.toString(),
        name: user.name,
        email: user.email,
      }));
    } catch (error) {
      await Promise.all(
        uploadedPhotoPaths.map((path) =>
          deleteProfilePicture(path).catch(() => undefined),
        ),
      );

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Um ou mais CPFs ou emails já estão cadastrados',
        );
      }

      throw error;
    }
  }
}
