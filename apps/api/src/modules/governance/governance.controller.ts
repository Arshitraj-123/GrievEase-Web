import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  Query,
  Inject,
} from '@nestjs/common';
import { GovernanceService } from './governance.service';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { StepUpGuard } from '../../common/guards/step-up.guard';
import { RequireStepUp } from '../../common/decorators/require-step-up.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  CategoryDto,
  AreaTagDto,
  GovernanceAssignmentDto,
  SlaConfigDto,
  ResolverLeaveDto,
  WorkingHoursDayDto,
} from '@grievease/contracts';

@Controller(['governance', 'api/governance', ''])
@UseGuards(JwtGuard, RolesGuard)
export class GovernanceController {
  constructor(@Inject(GovernanceService) private governanceService: GovernanceService) {}

  // 1. Categories
  @Get('categories')
  async getCategories(
    @CurrentUser('societyId') societyId: string,
    @Query('all') all?: string
  ) {
    return this.governanceService.getCategories(societyId, all !== 'true');
  }

  @Post('categories')
  @Roles('SUPER_ADMIN', 'SECRETARY')
  async saveCategory(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() dto: CategoryDto
  ) {
    return this.governanceService.saveCategory(societyId, dto, actorId, actorRole);
  }

  @Put('categories/:id')
  @Roles('SUPER_ADMIN', 'SECRETARY')
  async updateCategory(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Param('id') id: string,
    @Body() dto: CategoryDto
  ) {
    return this.governanceService.saveCategory(societyId, { ...dto, id }, actorId, actorRole);
  }

  @Delete('categories/:id')
  @Roles('SUPER_ADMIN', 'SECRETARY')
  async deleteCategory(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Param('id') id: string
  ) {
    return this.governanceService.deleteCategory(societyId, id, actorId, actorRole);
  }

  // 2. Area Tags
  @Get('area-tags')
  async getAreaTags(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getAreaTags(societyId);
  }

  @Post('area-tags')
  @Roles('SUPER_ADMIN', 'SECRETARY')
  async saveAreaTag(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() dto: AreaTagDto
  ) {
    return this.governanceService.saveAreaTag(societyId, dto, actorId, actorRole);
  }

  // 3. Governance Chain & Vacancies
  @Get('chain')
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN', 'GOVERNING_BODY')
  async getChain(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getGovernanceChain(societyId);
  }

  @Post(['chain', 'chain/assign'])
  @Roles('SUPER_ADMIN')
  @UseGuards(StepUpGuard)
  @RequireStepUp()
  async assignGovernance(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() dto: GovernanceAssignmentDto
  ) {
    return this.governanceService.setGovernanceAssignment(societyId, dto, actorId, actorRole);
  }

  // 4. SLA Config
  @Get('sla')
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN', 'GOVERNING_BODY')
  async getSla(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getSlaConfig(societyId);
  }

  @Post('sla')
  @Roles('SUPER_ADMIN')
  @UseGuards(StepUpGuard)
  @RequireStepUp()
  async updateSla(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() dtos: SlaConfigDto[]
  ) {
    return this.governanceService.updateSlaConfig(societyId, dtos, actorId, actorRole);
  }

  // 5. Resolver Leaves
  @Get(['leave', 'leaves'])
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN', 'GOVERNING_BODY')
  async getLeaves(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getResolverLeaves(societyId);
  }

  @Post(['leave', 'leaves'])
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN')
  async createLeave(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() dto: ResolverLeaveDto
  ) {
    return this.governanceService.createResolverLeave(societyId, dto, actorId, actorRole);
  }

  @Delete(['leave/:id', 'leaves/:id'])
  @Roles('SUPER_ADMIN', 'SECRETARY')
  async cancelLeave(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Param('id') id: string
  ) {
    return this.governanceService.cancelResolverLeave(societyId, id, actorId, actorRole);
  }

  // 6. Working Hours
  @Get('working-hours')
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN', 'GOVERNING_BODY')
  async getWorkingHours(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getWorkingHours(societyId);
  }

  @Post('working-hours')
  @Put('working-hours')
  @Roles('SUPER_ADMIN')
  @UseGuards(StepUpGuard)
  @RequireStepUp()
  async updateWorkingHours(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() days: WorkingHoursDayDto[]
  ) {
    return this.governanceService.updateWorkingHours(societyId, days, actorId, actorRole);
  }

  // 7. Society Settings
  @Get('settings')
  @Roles('SUPER_ADMIN', 'SECRETARY', 'COMMITTEE', 'CHAIRMAN', 'GOVERNING_BODY')
  async getSettings(@CurrentUser('societyId') societyId: string) {
    return this.governanceService.getSocietySettings(societyId);
  }

  @Post('settings')
  @Put(['settings', 'settings/:key'])
  @Roles('SUPER_ADMIN')
  @UseGuards(StepUpGuard)
  @RequireStepUp()
  async updateSettings(
    @CurrentUser('societyId') societyId: string,
    @CurrentUser('userId') actorId: string,
    @CurrentUser('role') actorRole: string,
    @Body() settings: Record<string, any>,
    @Param('key') key?: string
  ) {
    const payload = key ? { [key]: settings.value ?? settings } : settings;
    return this.governanceService.updateSocietySettings(societyId, payload, actorId, actorRole);
  }
}
