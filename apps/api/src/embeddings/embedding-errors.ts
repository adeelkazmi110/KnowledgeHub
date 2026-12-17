export class EmbeddingProviderUnavailableError extends Error {
  constructor(
    message = 'The embedding provider is unavailable. Please try again.',
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = EmbeddingProviderUnavailableError.name;
  }
}

export class EmbeddingModelUnavailableError extends Error {
  constructor(message = 'The configured embedding model is unavailable.') {
    super(message);
    this.name = EmbeddingModelUnavailableError.name;
  }
}

export class EmbeddingDimensionMismatchError extends Error {
  constructor() {
    super('The configured embedding dimensions do not match the model output.');
    this.name = EmbeddingDimensionMismatchError.name;
  }
}
