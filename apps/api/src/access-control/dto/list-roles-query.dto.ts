import { IsIn, IsOptional } from 'class-validator';
import { OffsetPaginationQueryDto } from '../../common/pagination/offset-pagination.dto.js';

export class ListRolesQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsIn(['system', 'custom'])
  type?: 'system' | 'custom';
}
