import { IsNotEmpty, IsString, MinLength, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateDocumentDto {
  @ApiPropertyOptional({
    description: 'New document title.',
    minLength: 3,
    example: 'Updated knowledge management overview',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MinLength(3)
  title?: string;

  @ApiPropertyOptional({
    description: 'New document description.',
    minLength: 1,
    example: 'An updated description.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  description?: string;
}
