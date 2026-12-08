import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { OpeningStockController } from './opening-stock.controller';
import { OpeningStockService } from './opening-stock.service';

@Module({
  imports: [InventoryModule],
  controllers: [OpeningStockController],
  providers: [OpeningStockService],
})
export class OpeningStockModule {}
