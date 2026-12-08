import {
  Body,
  Controller,
  Delete,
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
  AddOpeningStockItemDto,
  BulkOpeningItemsDto,
  CreateOpeningStockDto,
  ListOpeningStockDto,
  ReverseOpeningStockDto,
  UpdateOpeningStockDto,
  UpdateOpeningStockItemDto,
} from './dto/opening-stock.dto';
import { OpeningStockService } from './opening-stock.service';

@ApiTags('Opening Stock')
@ApiBearerAuth()
@Controller('opening-stock')
@Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
export class OpeningStockController {
  constructor(private readonly service: OpeningStockService) {}

  @Get()
  findAll(@Query() query: ListOpeningStockDto) {
    return this.service.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateOpeningStockDto, @CurrentUser() user: AuthUser) {
    return this.service.create(dto, user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOpeningStockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.service.remove(id, user);
  }

  @Post(':id/items')
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOpeningStockItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.addItem(id, dto, user);
  }

  @Post(':id/items/import')
  importRows(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BulkOpeningItemsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.importRows(id, dto, user);
  }

  @Patch(':id/items/:itemId')
  updateItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateOpeningStockItemDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.updateItem(id, itemId, dto, user);
  }

  @Delete(':id/items/:itemId')
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.removeItem(id, itemId, user);
  }

  @Post(':id/post')
  post(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.service.post(id, user);
  }

  @Post(':id/reverse')
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseOpeningStockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.reverse(id, dto, user);
  }

  @Post(':id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.service.cancel(id, user);
  }
}
