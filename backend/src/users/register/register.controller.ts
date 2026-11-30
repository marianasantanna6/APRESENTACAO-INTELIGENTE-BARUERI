import {
  BadRequestException,
  Body,
  Controller,
  PipeTransform,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterService } from './register.service';
import { CreateRegisterDto } from './dto/inputs-register.dto';
import { JwtAuthGuard } from '../authentication/jwt-auth.guard';

type RegisterBody = {
  users: CreateRegisterDto[];
  isBatch: boolean;
};

class RegisterBodyPipe implements PipeTransform<unknown, Promise<RegisterBody>> {
  async transform(value: unknown): Promise<RegisterBody> {
    const isBatch = Array.isArray(value);
    const values = isBatch ? value : [value];

    if (
      values.length === 0 ||
      values.some(
        (item) =>
          typeof item !== 'object' || item === null || Array.isArray(item),
      )
    ) {
      throw new BadRequestException(
        'Envie um usuário ou uma lista não vazia de usuários',
      );
    }

    const users = plainToInstance(CreateRegisterDto, values);
    const validationResults = await Promise.all(
      users.map((user) => validate(user, { whitelist: true })),
    );
    const validationMessages = validationResults.flatMap((errors, index) =>
      errors.flatMap((error) =>
        Object.values(error.constraints ?? {}).map((message) =>
          isBatch ? `Usuário ${index + 1}: ${message}` : message,
        ),
      ),
    );

    if (validationMessages.length > 0) {
      throw new BadRequestException(validationMessages);
    }

    return { users, isBatch };
  }
}

@Controller('register')
export class RegisterController {
  constructor(
    private readonly registerService: RegisterService,
  ) { }
  @Post()
  @UseGuards(JwtAuthGuard)
  async create(
    @Body(new RegisterBodyPipe()) body: RegisterBody,
    @Req() req: any,
  ) {
    const users = await this.registerService.create(
      body.users,
      req.user.id,
    );
    return body.isBatch ? users : users[0];
  }
}
