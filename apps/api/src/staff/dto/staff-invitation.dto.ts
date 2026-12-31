import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OffsetPaginationQueryDto } from '../../common/pagination/offset-pagination.dto.js';

export class CreateStaffInvitationDto {
  @ApiProperty({
    description: 'Invitee email address',
    example: 'jane@bakery.test',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({
    description: 'Staff member display name within the tenant',
    example: 'Jane Doe',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  displayName!: string;

  @ApiPropertyOptional({
    description:
      'Optional username the staff member can sign in with instead of their email. 3-30 letters, digits, "_" or "."; stored lowercase.',
    example: 'jane.doe',
  })
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim().toLowerCase();
    return trimmed === '' ? undefined : trimmed;
  })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9_.]{3,30}$/, {
    message:
      'username must be 3-30 characters: letters, digits, underscores or dots',
  })
  username?: string;

  @ApiProperty({
    description: 'Assigned tenant role code',
    example: 'RECEPTIONIST',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  roleKey!: string;

  @ApiProperty({
    description: 'Authorized branch UUIDs',
    type: [String],
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  branchIds!: string[];

  @ApiProperty({
    description: 'Authorized department UUIDs',
    type: [String],
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  departmentIds!: string[];
}

export class AcceptInvitationDto {
  @ApiProperty({ description: 'Opaque invitation token from the email link' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  token!: string;
}

export class SetInvitationPasswordDto extends AcceptInvitationDto {
  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;
}

export class ListInvitationsQueryDto extends OffsetPaginationQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'EXPIRED', 'ACCEPTED', 'REVOKED'])
  declare status?: 'PENDING' | 'EXPIRED' | 'ACCEPTED' | 'REVOKED';
}
