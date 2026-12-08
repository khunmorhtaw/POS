import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else {
        const b = body as { message?: string | string[]; error?: string };
        message = b.message ?? exception.message;
        error = b.error ?? exception.name;
      }
    } else if (exception instanceof QueryFailedError) {
      const driverError = exception as QueryFailedError & { code?: string; detail?: string };
      switch (driverError.code) {
        case '23505':
          status = HttpStatus.CONFLICT;
          message = 'A record with the same unique value already exists';
          error = 'Conflict';
          break;
        case '23503':
          status = HttpStatus.CONFLICT;
          message = 'This record is referenced by other records and cannot be changed';
          error = 'Conflict';
          break;
        case '23514':
        case '23502':
          status = HttpStatus.BAD_REQUEST;
          message = 'The submitted data violates a database constraint';
          error = 'Bad Request';
          break;
        default:
          status = HttpStatus.BAD_REQUEST;
          message = 'Database operation failed';
          error = 'Bad Request';
      }
      this.logger.warn(`DB error ${driverError.code}: ${driverError.detail ?? exception.message}`);
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    }

    response.status(status).json({
      statusCode: status,
      message,
      error,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
