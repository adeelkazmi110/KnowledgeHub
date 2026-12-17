import { Injectable } from '@nestjs/common';
import { getEncoding } from 'js-tiktoken';

export const TOKENIZER_NAME = 'js-tiktoken';
export const TOKENIZER_ENCODING = 'cl100k_base';
export const TOKENIZER_METADATA = `${TOKENIZER_NAME}/${TOKENIZER_ENCODING}`;

@Injectable()
export class TokenCounterService {
  readonly identifier = TOKENIZER_METADATA;
  private readonly encoding = getEncoding(TOKENIZER_ENCODING);

  count(text: string): number {
    return this.encoding.encode(text, [], []).length;
  }
}
