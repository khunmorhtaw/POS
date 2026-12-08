import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { ListReceiptsDto } from '../purchases/dto/purchases.dto';
import { GoodsReceiptsService } from './goods-receipts.service';

@ApiTags('Goods Receipts')
@ApiBearerAuth()
@Controller('goods-receipts')
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
export class GoodsReceiptsController {
  constructor(private readonly service: GoodsReceiptsService) {}

  @Get()
  findAll(@Query() query: ListReceiptsDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }
}
