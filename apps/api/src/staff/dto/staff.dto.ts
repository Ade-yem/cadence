import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsArray,
  IsIn,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateStaffDto {
  @ApiProperty({
    description:
      'Deprecated: User authentication identifier to associate with tenant membership',
    example: 'auth-user-jane-123',
    required: false,
    deprecated: true,
  })
  @ValidateIf((o) => !o.email)
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  authUserId?: string;

  @ApiProperty({
    description: 'Invitee email address (triggers email invitation flow)',
    example: 'jane@bakery.test',
    required: false,
  })
  @ValidateIf((o) => !o.authUserId)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  @IsOptional()
  email?: string;

  @ApiProperty({
    description:
      'Optional username the invitee can sign in with (email invitations only). 3-30 letters, digits, "_" or "."; stored lowercase.',
    example: 'jane.doe',
    required: false,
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
    description: 'Staff member display or legal name within this bakery',
    example: 'Jane Doe',
  })
  @IsString()
  @IsNotEmpty()
  displayName!: string;

  @ApiProperty({
    description: 'Assigned tenant role code',
    example: 'RECEPTIONIST',
  })
  @IsString()
  @IsNotEmpty()
  roleKey!: string;

  @ApiProperty({
    description:
      'Array of branch UUIDs the staff member is authorized to access',
    example: ['123e4567-e89b-12d3-a456-426614174000'],
    required: false,
    type: [String],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  branchIds?: string[];

  @ApiProperty({
    description:
      'Array of department UUIDs the staff member is authorized to access',
    example: ['123e4567-e89b-12d3-a456-426614174001'],
    required: false,
    type: [String],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  departmentIds?: string[];

  @ApiProperty({
    description: 'Initial membership status',
    enum: ['INVITED', 'ACTIVE', 'SUSPENDED', 'INACTIVE'],
    example: 'ACTIVE',
    required: false,
    default: 'ACTIVE',
  })
  @IsIn(['INVITED', 'ACTIVE', 'SUSPENDED', 'INACTIVE'])
  @IsOptional()
  status?: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
}

export class UpdateStaffAccessDto {
  @ApiProperty({
    description: 'Updated role key assignment',
    example: 'MANAGER',
    required: false,
  })
  @IsString()
  @IsOptional()
  roleKey?: string;

  @ApiProperty({
    description:
      'Array of optional custom permissions (must not exceed role ceiling)',
    example: ['orders:read', 'orders:create'],
    required: false,
    type: [String],
  })
  @IsArray()
  @IsOptional()
  customPermissions?: string[];

  @ApiProperty({
    description: 'Updated branch scope UUIDs',
    example: ['123e4567-e89b-12d3-a456-426614174000'],
    required: false,
    type: [String],
  })
  @IsArray()
  @IsOptional()
  branchIds?: string[];

  @ApiProperty({
    description: 'Updated department scope UUIDs',
    example: ['123e4567-e89b-12d3-a456-426614174001'],
    required: false,
    type: [String],
  })
  @IsArray()
  @IsOptional()
  departmentIds?: string[];
}

export class UpdateStaffStatusDto {
  @ApiProperty({
    description: 'Target operational status for the staff membership',
    enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE'],
    example: 'INACTIVE',
  })
  @IsIn(['ACTIVE', 'SUSPENDED', 'INACTIVE'])
  @IsNotEmpty()
  status!: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
}
