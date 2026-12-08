import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import {
  AdjustStockDto,
  ListBatchesDto,
  ListMovementsDto,
  StockOverviewDto,
  UpdateBatchDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('overview')
  getStockOverview(@Query() query: StockOverviewDto) {
    return this.inventoryService.getStockOverview(query);
  }

  @Get('batches')
  getBatches(@Query() query: ListBatchesDto) {
    return this.inventoryService.getBatches(query);
  }

  @Get('batches/:id')
  getBatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.inventoryService.getBatch(id);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Patch('batches/:id')
  updateBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBatchDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inventoryService.updateBatch(id, dto, user);
  }

  @Get('expiry-alerts')
  getExpiryAlerts() {
    return this.inventoryService.getExpiryAlerts();
  }

  @Get('movements')
  getMovements(@Query() query: ListMovementsDto) {
    return this.inventoryService.getMovements(query);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post('adjustments')
  adjust(@Body() dto: AdjustStockDto, @CurrentUser() user: AuthUser) {
    return this.inventoryService.adjust(dto, user);
  }
}
