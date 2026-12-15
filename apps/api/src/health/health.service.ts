import { Injectable } from '@nestjs/common';

@Injectable()
export class HealthService {
  check() {
    return {
      status: 'ok',
      service: 'KnowledgeHub API',
      timestamp: new Date().toISOString(),
    };
  }
}