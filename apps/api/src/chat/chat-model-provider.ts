import { Injectable } from '@nestjs/common';

export type ChatMessage = {
  role: 'system' | 'user';
  content: string;
};

export type ChatGenerationResult = {
  content: string;
  model: string;
};

export type ChatJsonSchema =
  | {
      type: 'object';
      properties: Record<string, ChatJsonSchema>;
      required: string[];
      additionalProperties?: boolean;
    }
  | {
      type: 'array';
      items: ChatJsonSchema;
      minItems?: number;
      uniqueItems?: boolean;
    }
  | {
      type: 'string';
      enum?: string[];
    };

@Injectable()
export abstract class ChatModelProvider {
  abstract readonly model: string;

  abstract generate(
    messages: ChatMessage[],
    outputSchema?: ChatJsonSchema,
  ): Promise<ChatGenerationResult>;
}
