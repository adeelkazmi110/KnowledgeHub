import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';

export class SearchDocumentsDto {
  @ApiProperty({
    description: 'Natural-language query to search semantically.',
    example: 'How does NestJS organize application components?',
    maxLength: 2000,
  })
  @IsString()
  @Matches(/\S/, { message: 'query must not be empty' })
  @MaxLength(2000)
  query: string;

  @ApiPropertyOptional({
    description: 'Maximum number of matching chunks.',
    default: 5,
    minimum: 1,
    maximum: 20,
  })
  @Type(() => Number)
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(20)
  topK = 5;

  @ApiPropertyOptional({
    description: 'Restrict results to a single document.',
    format: 'uuid',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  documentId?: string;
}
