import { IsNotEmpty, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateDocumentDto {
  @ApiProperty({
    description: 'Document title.',
    minLength: 3,
    example: 'Knowledge management overview',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  title: string;

  @ApiProperty({
    description: 'Document description.',
    minLength: 1,
    example: 'An overview of the knowledge management workflow.',
  })
  @IsString()
  @IsNotEmpty()
  description: string;
}
