import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EmbeddingDimensionMismatchError,
  EmbeddingModelUnavailableError,
  EmbeddingProviderUnavailableError,
} from './embedding-errors.js';
import { EmbeddingProvider } from './embedding-provider.js';

const DEFAULT_BASE_URL = 'http://localhost:11434';
const DEFAULT_MODEL = 'nomic-embed-text:v1.5';
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_DIMENSIONS = 768;
const DOCUMENT_PREFIX = 'search_document: ';
const QUERY_PREFIX = 'search_query: ';

@Injectable()
export class OllamaEmbeddingProvider extends EmbeddingProvider {
  private readonly logger = new Logger(OllamaEmbeddingProvider.name);
  readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly expectedDimensions: number;

  constructor(configService: ConfigService) {
    super();
    this.model =
      configService.get<string>('OLLAMA_EMBEDDING_MODEL') ?? DEFAULT_MODEL;
    if (!this.model.trim()) {
      throw new Error('OLLAMA_EMBEDDING_MODEL must not be empty');
    }
    this.baseUrl = this.readBaseUrl(
      configService.get<string>('OLLAMA_BASE_URL') ?? DEFAULT_BASE_URL,
    );
    this.timeoutMs = this.readPositiveInteger(
      configService.get<string>('OLLAMA_REQUEST_TIMEOUT_MS'),
      DEFAULT_TIMEOUT_MS,
      'OLLAMA_REQUEST_TIMEOUT_MS',
    );
    this.expectedDimensions = this.readPositiveInteger(
      configService.get<string>('OLLAMA_EXPECTED_EMBEDDING_DIMENSIONS'),
      DEFAULT_DIMENSIONS,
      'OLLAMA_EXPECTED_EMBEDDING_DIMENSIONS',
    );
  }

  async embed(texts: string[]): Promise<number[][]> {
    return this.embedWithPrefix(texts, DOCUMENT_PREFIX);
  }

  async embedQuery(query: string): Promise<number[]> {
    const [embedding] = await this.embedWithPrefix([query], QUERY_PREFIX);
    return embedding;
  }

  private async embedWithPrefix(
    texts: string[],
    prefix: string,
  ): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          input: texts.map((text) => `${prefix}${text}`),
          truncate: false,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const errorName =
        error instanceof Error ? error.name : 'UnknownError';
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const isAbortOrTimeout =
        error instanceof Error &&
        (error.name === 'AbortError' || error.name === 'TimeoutError');
      this.logger.warn(
        `Ollama embedding request failed: endpoint=${this.baseUrl}/api/embed; ` +
          `name=${errorName}; message=${errorMessage}; ` +
          `abortOrTimeout=${isAbortOrTimeout}`,
      );
      throw new EmbeddingProviderUnavailableError(
        'Ollama is unavailable. Ensure it is running and try again.',
        { cause: error },
      );
    }

    const responseText = await response.text();
    if (!response.ok) {
      if (
        response.status === 404 ||
        /model.{0,80}not found|not found.{0,80}model/i.test(responseText)
      ) {
        throw new EmbeddingModelUnavailableError(
          'The configured embedding model is unavailable in Ollama.',
        );
      }
      if (response.status >= 500) {
        throw new EmbeddingProviderUnavailableError(
          'Ollama is unavailable. Ensure it is running and try again.',
        );
      }
      throw new Error('Ollama rejected the embedding request');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(responseText);
    } catch {
      throw new Error('Ollama returned an invalid embedding response');
    }

    const embeddings =
      typeof payload === 'object' && payload !== null && 'embeddings' in payload
        ? payload.embeddings
        : undefined;
    if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
      throw new Error(
        'Ollama returned an unexpected number of embedding vectors',
      );
    }

    let dimensions: number | undefined;
    for (const embedding of embeddings) {
      if (
        !Array.isArray(embedding) ||
        embedding.length === 0 ||
        !embedding.every(
          (value): value is number =>
            typeof value === 'number' && Number.isFinite(value),
        )
      ) {
        throw new Error('Ollama returned an invalid embedding vector');
      }

      dimensions ??= embedding.length;
      if (embedding.length !== dimensions) {
        throw new Error('Ollama returned vectors with inconsistent dimensions');
      }
    }

    if (dimensions !== this.expectedDimensions) {
      throw new EmbeddingDimensionMismatchError();
    }

    return embeddings as number[][];
  }

  async checkHealth(): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new EmbeddingProviderUnavailableError(
        'Ollama is unavailable. Ensure it is running and try again.',
      );
    }

    if (!response.ok) {
      throw new EmbeddingProviderUnavailableError(
        'Ollama is unavailable. Ensure it is running and try again.',
      );
    }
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

  private readPositiveInteger(
    configuredValue: string | undefined,
    fallback: number,
    name: string,
  ): number {
    const value =
      configuredValue === undefined ? fallback : Number(configuredValue);
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`${name} must be a positive integer`);
    }
    return value;
  }
}
