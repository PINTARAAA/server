import { ApiProperty } from '@nestjs/swagger';

export class PublicContactDto {
  @ApiProperty({
    example:
      'Jl. Durinan Gg. 2, Kelurahan Bancaran, Kecamatan Bangkalan, Kabupaten Bangkalan, Jawa Timur.',
  })
  address!: string;

  @ApiProperty({ example: 'Instagram' })
  instagramLabel!: string;

  @ApiProperty({ example: 'https://www.instagram.com/lbbjelajahilmu/' })
  instagramUrl!: string;

  @ApiProperty({ example: 'WhatsApp' })
  whatsappLabel!: string;

  @ApiProperty({ example: 'https://wa.me/6285104045417' })
  whatsappUrl!: string;
}

export class PublicBrandDto {
  @ApiProperty({ example: 'LBB Jelajah Ilmu' })
  name!: string;

  @ApiProperty({ type: PublicContactDto })
  contact!: PublicContactDto;
}

export class PublicLandingStatsDto {
  @ApiProperty({
    example: 2984,
    description: 'Unique students with at least one verified registration',
  })
  students!: number;

  @ApiProperty({ example: 1598, description: 'Active tutors' })
  tutors!: number;

  @ApiProperty({
    example: 4.8,
    nullable: true,
    type: Number,
    description: 'Average parent rating from completed sessions',
  })
  rating!: number | null;

  @ApiProperty({
    example: 120,
    description: 'Number of completed sessions with a parent rating',
  })
  ratingCount!: number;
}

export class PublicLandingServiceDto {
  @ApiProperty({ example: 'TK' })
  levelCode!: string;

  @ApiProperty({ example: 'Taman Kanak-kanak' })
  levelName!: string;

  @ApiProperty({
    example: 'Memperkuat kemampuan membaca, menulis, dan berhitung.',
    nullable: true,
    type: String,
  })
  description!: string | null;

  @ApiProperty({
    example:
      '/public/education-levels/3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c/thumbnail?v=1734567890000',
    nullable: true,
    type: String,
  })
  thumbnailUrl!: string | null;

  @ApiProperty({ example: 35000 })
  pricePerSession!: number;

  @ApiProperty({ example: 90 })
  sessionDurationMinutes!: number;
}

export class PublicTutorDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Nama Tutor' })
  name!: string;

  @ApiProperty({
    example: 'S1 Pendidikan Matematika Universitas Surabaya',
    nullable: true,
    type: String,
  })
  lastEducation!: string | null;

  @ApiProperty({
    example:
      '/public/tutors/3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c/avatar?v=1734567890000',
    nullable: true,
    type: String,
  })
  avatarUrl!: string | null;
}

export class PublicLandingResponseDto {
  @ApiProperty({ type: PublicBrandDto })
  brand!: PublicBrandDto;

  @ApiProperty({ type: PublicLandingStatsDto })
  stats!: PublicLandingStatsDto;

  @ApiProperty({ type: [PublicLandingServiceDto] })
  services!: PublicLandingServiceDto[];

  @ApiProperty({ type: [PublicTutorDto] })
  tutors!: PublicTutorDto[];

  @ApiProperty({ example: '2026-12-19T00:00:00.000Z', format: 'date-time' })
  generatedAt!: string;
}
