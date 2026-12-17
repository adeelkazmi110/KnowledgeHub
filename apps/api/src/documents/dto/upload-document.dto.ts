import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UploadDocumentDto {
  @ApiPropertyOptional({
    description:
      'Optional title. If omitted or blank, the uploaded filename (without extension) is used.',
    example: 'Project notes',
  })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description: 'Optional document description; defaults to an empty string.',
    example: 'Notes from the project kickoff.',
  })
  @IsOptional()
  @IsString()
  description?: string;
}
