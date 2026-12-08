import { Module } from '@nestjs/common';
import { GoodsReceiptsModule } from '../goods-receipts/goods-receipts.module';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';

@Module({
  imports: [GoodsReceiptsModule],
  controllers: [PurchasesController],
  providers: [PurchasesService],
  exports: [PurchasesService],
})
export class PurchasesModule {}
