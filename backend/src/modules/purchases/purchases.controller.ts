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
import { GoodsReceiptsService } from '../goods-receipts/goods-receipts.service';
import {
  CreatePurchaseDto,
  ListPurchasesDto,
  ReceivePurchaseDto,
  UpdatePurchaseDto,
} from './dto/purchases.dto';
import { PurchasesService } from './purchases.service';

@ApiTags('Purchases')
@ApiBearerAuth()
@Controller('purchases')
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
export class PurchasesController {
  constructor(
    private readonly purchasesService: PurchasesService,
    private readonly receiptsService: GoodsReceiptsService,
  ) {}

  @Get()
  findAll(@Query() query: ListPurchasesDto) {
    return this.purchasesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.purchasesService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreatePurchaseDto, @CurrentUser() user: AuthUser) {
    return this.purchasesService.create(dto, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.purchasesService.update(id, dto, user);
  }

  @Post(':id/submit')
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.purchasesService.submit(id, user);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.purchasesService.cancel(id, user);
  }

  @Post(':id/receipts')
  receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.receiptsService.receive(id, dto, user);
  }
}
