import { Controller, Get, Header } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { AppService } from './app.service.js';

/**
 * Root application controller exposing root service check.
 */
@ApiTags('General')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /**
   * Root welcome check endpoint.
   *
   * @returns Greeting message from AppService.
   */
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiProduces('text/html')
  @ApiOperation({
    summary: 'API welcome and service root',
    description: 'Returns the Cadence API welcome page.',
  })
  @ApiOkResponse({
    description: 'The API service is available and operational.',
    type: String,
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
