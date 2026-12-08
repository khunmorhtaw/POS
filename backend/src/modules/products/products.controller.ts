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
  CreateProductDto,
  CreateUnitDto,
  ListProductsDto,
  ProductStatusDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './dto/products.dto';
import { ProductsService } from './products.service';

@ApiTags('Products')
@ApiBearerAuth()
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(@Query() query: ListProductsDto) {
    return this.productsService.findAll(query);
  }

  @Get('barcode/:barcode')
  findByBarcode(@Param('barcode') barcode: string) {
    return this.productsService.findByBarcode(barcode);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.findOne(id);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post()
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.productsService.create(dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.update(id, dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProductStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.setStatus(id, dto.isActive, user);
  }

  @Get(':id/units')
  getUnits(@Param('id', ParseUUIDPipe) id: string) {
    return this.productsService.getUnits(id);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post(':id/units')
  addUnit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateUnitDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.addUnit(id, dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Patch(':id/units/:unitId')
  updateUnit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @Body() dto: UpdateUnitDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.updateUnit(id, unitId, dto, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Delete(':id/units/:unitId')
  deactivateUnit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.deactivateUnit(id, unitId, user);
  }

  @Roles(UserRole.OWNER, UserRole.MANAGER, UserRole.PHARMACIST)
  @Post(':id/units/:unitId/base')
  setBaseUnit(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('unitId', ParseUUIDPipe) unitId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.productsService.setBaseUnit(id, unitId, user);
  }
}
