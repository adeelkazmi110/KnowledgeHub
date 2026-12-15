import { IsNotEmpty, IsString, MinLength, ValidateIf } from 'class-validator';

export class UpdateDocumentDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(3)
  title?: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  description?: string;
}
