export type EmbeddingVectorRecord = {
  id: string;
  documentId: string;
  documentContentId: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
};

export type VectorSearchResult = {
  id: string;
  distance: number;
};

export abstract class VectorStore {
  abstract upsert(records: EmbeddingVectorRecord[]): Promise<void>;

  abstract query(
    embedding: number[],
    topK: number,
    documentId?: string,
  ): Promise<VectorSearchResult[]>;

  abstract removeObsolete(
    documentId: string,
    currentIds: string[],
  ): Promise<void>;

  abstract checkHealth(): Promise<void>;
}

export class VectorStoreConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = VectorStoreConfigurationError.name;
  }
}
