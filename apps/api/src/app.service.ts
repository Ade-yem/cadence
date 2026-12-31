import { Injectable } from '@nestjs/common';
import { renderApiRootHtml } from './app.config.js';

@Injectable()
export class AppService {
  getHello(): string {
    return renderApiRootHtml();
  }
}
