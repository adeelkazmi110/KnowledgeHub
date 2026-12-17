import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ChatModelProvider,
  type ChatGenerationResult,
  type ChatJsonSchema,
  type ChatMessage,
} from './chat-model-provider.js';

const DEFAULT_BASE_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen3:1.7b';
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_NUM_CTX = 2048;
const DEFAULT_NUM_PREDICT = 256;
const TEMPERATURE = 0.2;

@Injectable()
export class OllamaChatProvider extends ChatModelProvider {
  readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly numCtx: number;
  private readonly numPredict: number;

  constructor(configService: ConfigService) {
    super();
    const model =
      configService.get<string>('OLLAMA_CHAT_MODEL') ?? DEFAULT_MODEL;
    if (!model.trim()) {
      throw new Error('OLLAMA_CHAT_MODEL must not be empty');
    }
    this.model = model.trim();

    this.baseUrl = this.readBaseUrl(
      configService.get<string>('OLLAMA_BASE_URL') ?? DEFAULT_BASE_URL,
    );
    this.timeoutMs = this.readPositiveInteger(
      configService.get<string>('OLLAMA_CHAT_TIMEOUT_MS'),
      DEFAULT_TIMEOUT_MS,
      'OLLAMA_CHAT_TIMEOUT_MS',
    );
    this.numCtx = this.readPositiveInteger(
      configService.get<string>('OLLAMA_CHAT_NUM_CTX'),
      DEFAULT_NUM_CTX,
      'OLLAMA_CHAT_NUM_CTX',
    );
    this.numPredict = this.readPositiveInteger(
      configService.get<string>('OLLAMA_CHAT_NUM_PREDICT'),
      DEFAULT_NUM_PREDICT,
      'OLLAMA_CHAT_NUM_PREDICT',
    );
  }

  async generate(
    messages: ChatMessage[],
    outputSchema?: ChatJsonSchema,
  ): Promise<ChatGenerationResult> {
    const chatRequestStart = process.hrtime.bigint();
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          format: outputSchema,
          think: false,
          stream: false,
          keep_alive: '5m',
          options: {
            temperature: TEMPERATURE,
            num_ctx: this.numCtx,
            num_batch: 128,
            num_predict: this.numPredict,
          },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      if (this.isTimeout(error)) {
        throw new GatewayTimeoutException(
          'The chat model did not respond before the request timed out.',
        );
      }
      throw new ServiceUnavailableException(
        'The chat model is unavailable. Please try again.',
      );
    }

    const fetchElapsedMs =
      Number(process.hrtime.bigint() - chatRequestStart) / 1_000_000;
    let responseText: string;
    const responseTextStart = process.hrtime.bigint();
    try {
      responseText = await response.text();
    } catch (error) {
      if (this.isTimeout(error)) {
        throw new GatewayTimeoutException(
          'The chat model did not respond before the request timed out.',
        );
      }
      throw new ServiceUnavailableException(
        'The chat model is unavailable. Please try again.',
      );
    }
    const ollamaChatRequestMs =
      fetchElapsedMs +
      Number(process.hrtime.bigint() - responseTextStart) / 1_000_000;

    if (!response.ok) {
      if (
        response.status === 404 ||
        /model.{0,80}not found|not found.{0,80}model/i.test(responseText)
      ) {
        throw new ServiceUnavailableException(
          'The configured chat model is not available in Ollama.',
        );
      }
      if (response.status >= 500) {
        throw new ServiceUnavailableException(
          'The chat model is unavailable. Please try again.',
        );
      }
      throw new BadGatewayException(
        'The chat model could not generate an answer.',
      );
    }

    const payloadParseStart = process.hrtime.bigint();
    let payload: unknown;
    try {
      payload = JSON.parse(responseText);
    } catch {
      throw new BadGatewayException(
        'The chat model returned an invalid response.',
      );
    }
    const chatPayloadParseMs =
      Number(process.hrtime.bigint() - payloadParseStart) / 1_000_000;

    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('message' in payload) ||
      typeof payload.message !== 'object' ||
      payload.message === null ||
      !('content' in payload.message) ||
      typeof payload.message.content !== 'string' ||
      !payload.message.content.trim()
    ) {
      throw new BadGatewayException(
        'The chat model returned an invalid response.',
      );
    }

    const responseModel = 'model' in payload ? payload.model : undefined;
    if (
      responseModel !== undefined &&
      (typeof responseModel !== 'string' || !responseModel.trim())
    ) {
      throw new BadGatewayException(
        'The chat model returned an invalid response.',
      );
    }

    const ollamaTiming: Record<string, number> = {};
    if (typeof payload === 'object' && payload !== null) {
      const timingPayload = payload as Record<string, unknown>;
      for (const field of [
        'load_duration',
        'prompt_eval_duration',
        'eval_duration',
        'prompt_eval_count',
        'eval_count',
      ]) {
        if (
          field in timingPayload &&
          typeof timingPayload[field] === 'number' &&
          Number.isFinite(timingPayload[field])
        ) {
          ollamaTiming[field] = timingPayload[field] as number;
        }
      }
    }

    return {
      content: payload.message.content.trim(),
      model: responseModel ?? this.model,
      ollamaChatRequestMs,
      chatPayloadParseMs,
      ollamaTiming,
    } as ChatGenerationResult;
  }

  private readBaseUrl(value: string): string {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error('OLLAMA_BASE_URL must be a valid URL');
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('OLLAMA_BASE_URL must use HTTP or HTTPS');
    }

    return url.toString().replace(/\/+$/, '');
  }

  private isTimeout(error: unknown): boolean {
    return (
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')
    );
  }

  private readPositiveInteger(
    configuredValue: string | undefined,
    fallback: number,
    environmentName: string,
  ): number {
    const value =
      configuredValue === undefined ? fallback : Number(configuredValue);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${environmentName} must be a positive integer`);
    }
    return value;
  }
}
