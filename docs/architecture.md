
# KnowledgeHub — Architecture

## 1. Architectural Approach

KnowledgeHub follows a modular monorepo architecture.

The frontend, backend, infrastructure configuration and documentation are maintained in one Git repository.

Initially, the backend will be a modular monolith rather than a collection of microservices.

## 2. High-Level Architecture

```mermaid
flowchart TD
    User[User]
    Web[React Frontend]
    API[NestJS Backend]
    Ollama[Ollama LLM Runtime]
    Chroma[ChromaDB Vector Database]
    MCP[MCP Server]

    User --> Web
    Web --> API
    API --> Ollama
    API --> Chroma
    API --> MCP
```

## 3. Technology Responsibilities

### Frontend
React and TypeScript provide the user interface.

### Backend
NestJS manages:
- REST APIs
- Business logic
- Authentication
- Document processing
- AI orchestration
- RAG workflows
- MCP integration

### LLM Runtime
Ollama provides locally hosted language models.

### Vector Database
ChromaDB stores embeddings and associated document metadata.

### MCP
Model Context Protocol enables standardized communication between AI applications and external tools and resources.

## 4. Backend Architecture

The backend will use NestJS modules.

Planned modules:

- Health
- Users
- Authentication
- Documents
- AI
- Embeddings
- Retrieval
- MCP

Modules will be introduced incrementally.

## 5. Infrastructure

Docker Compose will eventually manage:

- React frontend
- NestJS backend
- ChromaDB

Ollama will initially run outside Docker, subject to hardware compatibility.

Persistent storage will be configured for services that require durable data.

## 6. Architectural Principles

- Modular monolith first.
- Clear separation of responsibilities.
- API-driven frontend/backend communication.
- Environment-based configuration.
- Persistent storage for stateful services.
- Testable and maintainable modules.
- Avoid unnecessary infrastructure complexity.

## 7. Future Architecture Evolution

The architecture may introduce:
- Dedicated MCP services.
- Background job processing.
- Additional AI providers.
- Evaluation and observability services.

These decisions will be based on actual requirements.
These decisions will be based on actual requirements2.