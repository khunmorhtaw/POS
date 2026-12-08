import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums';
import { CreateSaleDto, ListSalesDto, SaleActionDto } from './dto/sales.dto';
import { SalesService } from './sales.service';

@ApiTags('Sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  findAll(@Query() query: ListSalesDto) {
    return this.salesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.findOne(id);
  }

  @Get(':id/receipt')
  receipt(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthUser) {
    return this.salesService.create(dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post(':id/void')
  voidSale(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaleActionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.voidSale(id, dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post(':id/refund')
  refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaleActionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.refundSale(id, dto, user);
  }
}
