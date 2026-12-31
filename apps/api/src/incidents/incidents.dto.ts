import { ApiPropertyOptional } from '@nestjs/swagger';
import { INCIDENT_TYPES, type IncidentType } from '@repo/shared';
import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsISO8601, IsOptional } from 'class-validator';
import { OffsetPaginationQueryDto } from '../common/pagination/index.js';

export class IncidentsQueryDto extends OffsetPaginationQueryDto {
  @ApiPropertyOptional({
    enum: INCIDENT_TYPES,
    isArray: true,
    description: 'One or more, separated by commas',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @IsArray()
  @IsIn(INCIDENT_TYPES, { each: true })
  types?: IncidentType[];
  @ApiPropertyOptional({ description: 'Raised at or after' })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;
}
