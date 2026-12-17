import { Module } from '@nestjs/common';
import { ChatModelProvider } from './chat-model-provider.js';
import { OllamaChatProvider } from './ollama-chat.provider.js';

@Module({
  providers: [{ provide: ChatModelProvider, useClass: OllamaChatProvider }],
  exports: [ChatModelProvider],
})
export class ChatModule {}
