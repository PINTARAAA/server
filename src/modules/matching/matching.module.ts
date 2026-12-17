import { Module } from '@nestjs/common';
import { AssignmentsController } from './assignments.controller.js';
import { AssignmentsService } from './assignments.service.js';
import { CandidatesService } from './candidates.service.js';
import { OffersService } from './offers.service.js';
import { OffersController } from './offers.controller.js';
import { RegistrationMatchingController } from './registration-matching.controller.js';

@Module({
  controllers: [
    AssignmentsController,
    RegistrationMatchingController,
    OffersController,
  ],
  providers: [AssignmentsService, CandidatesService, OffersService],
})
export class MatchingModule {}
