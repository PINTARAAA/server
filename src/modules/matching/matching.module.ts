import { Module } from '@nestjs/common';
import { AssignmentsController } from './controllers/assignments.controller.js';
import { AssignmentsService } from './services/assignments.service.js';
import { CandidatesService } from './services/candidates.service.js';
import { OffersService } from './services/offers.service.js';
import { OffersController } from './controllers/offers.controller.js';
import { RegistrationMatchingController } from './controllers/registration-matching.controller.js';

@Module({
  controllers: [
    AssignmentsController,
    RegistrationMatchingController,
    OffersController,
  ],
  providers: [AssignmentsService, CandidatesService, OffersService],
})
export class MatchingModule {}
