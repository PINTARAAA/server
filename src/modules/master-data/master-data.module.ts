import { Module } from '@nestjs/common';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { EducationLevelTariffsController } from './controllers/education-level-tariffs.controller.js';
import { EducationLevelsController } from './controllers/education-levels.controller.js';
import { GradesController } from './controllers/grades.controller.js';
import { SubjectsController } from './controllers/subjects.controller.js';
import { EducationLevelTariffsService } from './services/education-level-tariffs.service.js';
import { EducationLevelsService } from './services/education-levels.service.js';
import { MasterDataReferencesService } from './services/master-data-references.service.js';
import { SubjectsService } from './services/subjects.service.js';

@Module({
  imports: [StorageModule],
  controllers: [
    EducationLevelsController,
    GradesController,
    EducationLevelTariffsController,
    SubjectsController,
  ],
  providers: [
    EducationLevelsService,
    EducationLevelTariffsService,
    SubjectsService,
    MasterDataReferencesService,
  ],
})
export class MasterDataModule {}
