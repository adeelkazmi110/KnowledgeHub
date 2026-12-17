export abstract class EmbeddingProvider {
  abstract readonly model: string;

  abstract embed(texts: string[]): Promise<number[][]>;

  abstract embedQuery(query: string): Promise<number[]>;

  abstract checkHealth(): Promise<void>;
}
