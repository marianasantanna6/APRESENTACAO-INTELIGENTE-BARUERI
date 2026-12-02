import { IsInt, IsNotEmpty, IsString } from 'class-validator';

export class CreateTeamsDto {
  @IsNotEmpty()
  @IsString()
  name!: string;

  @IsNotEmpty()
  @IsInt()
  sector!: number;
}