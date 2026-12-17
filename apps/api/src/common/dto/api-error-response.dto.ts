import { ApiProperty } from '@nestjs/swagger';

export class ApiErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code.' })
  statusCode: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    description:
      'Error message; validation failures can contain one message per field.',
  })
  message: string | string[];

  @ApiProperty({ description: 'HTTP error name.' })
  error: string;
}
