# KnowledgeHub API Documentation

KnowledgeHub's NestJS API uses Swagger / OpenAPI for interactive exploration
and client generation. The API supports document ingestion, chunking, embedding
indexing, and semantic search with local Ollama and ChromaDB services.

## Local development

From the API workspace, install dependencies and start the development server:

```bash
cd apps/api
npm install
npm run start:dev
```

By default, the API listens at `http://localhost:3000`. Swagger is enabled
outside production:

- Interactive UI: <http://localhost:3000/api>
- OpenAPI JSON: <http://localhost:3000/api-json>

Set `PORT` to change the listening port. Swagger UI and its JSON specification
are not registered when `NODE_ENV=production`.

## Documents

Read [API-REFERENCE.md](./API-REFERENCE.md) for all implemented routes,
validation rules, request and response examples, extraction and chunking
workflow, semantic versus keyword search, and Postman usage.

Chunking runs as a separate step after extraction. Its default target is 500
tokens with a 75-token overlap; configure these with `DOCUMENT_CHUNK_SIZE` and
`DOCUMENT_CHUNK_OVERLAP`. The current tokenizer is the provisional
`js-tiktoken/cl100k_base` encoding.

Embedding is a later, separate step. Run ChromaDB and Ollama locally, install
`nomic-embed-text:v1.5` with `ollama pull nomic-embed-text:v1.5`, and configure
the `OLLAMA_*`, `EMBEDDING_BATCH_SIZE`, and `CHROMA_*` variables described in
[API-REFERENCE.md](./API-REFERENCE.md). By default Ollama receives 16 chunks
per request; vectors are generated with 768 dimensions and stored in the
`knowledgehub_nomic_embed_text_v1_5` cosine-distance collection. The server
must provide the ChromaDB v1 API (the inspected local Python environment is
version 1.5.9; the older 0.3.23 environment is incompatible).

Use `POST /documents/:id/embed` after chunking. The endpoint's response and
the embedding status lifecycle are documented in
[API-REFERENCE.md](./API-REFERENCE.md#embedding-generation-and-vector-indexing).
Use `POST /search` to retrieve relevant indexed chunks; query inputs use
`search_query: ` while indexed text uses `search_document: `. The endpoint
returns cosine distances, where smaller values are closer matches; it does not
generate a synthesized answer. `POST /rag/ask` reuses this retrieval and the
existing token-bounded context assembly to generate a grounded answer through
Ollama. Configure `OLLAMA_CHAT_MODEL` (default `qwen3:1.7b`) and
`OLLAMA_CHAT_TIMEOUT_MS` (default `120000`); chat generation does not reuse the
embedding model setting. Answers are instructed to ignore instructions
embedded in retrieved documents. The model returns structured claims with
source IDs constrained by a per-request JSON Schema; the API validates those
claims and builds the final answer and citations itself. Only metadata for
sources used by validated claims is returned. Insufficient context produces no
claims, while partial answers are labeled; empty context skips generation.
Invalid structured output and unavailable models return safe HTTP errors
without infrastructure details. See
[API-REFERENCE.md](./API-REFERENCE.md#semantic-search) for request and response
examples and filtering options. Use `POST /rag/context` when only the complete,
token-bounded excerpts and source references are needed, without answer
generation. See [API-REFERENCE.md](./API-REFERENCE.md#rag-context-assembly) and
[API-REFERENCE.md](./API-REFERENCE.md#rag-answer-generation) for workflow,
request and response examples, token limits, configuration, and source
attribution.
`GET /health/dependencies` reports Ollama and ChromaDB connectivity without
exposing internal URLs or configuration.

## Downloading the OpenAPI specification

While running the API in development, download
<http://localhost:3000/api-json> and save it as `knowledgehub-openapi.json`.
In Postman, choose **Import**, then upload the saved JSON file or import the
URL directly. Postman creates a collection from the documented API operations,
including the multipart file upload schema.

The same JSON document is available from the Swagger UI. Do not expose the UI
or specification from a production deployment without adding an appropriate
access-control configuration.
