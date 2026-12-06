import { Router } from 'express';
import {
  batchDeleteInventory,
  batchImportInventory,
  batchTransferInventory,
  createInventoryItem,
  deleteInventoryItem,
  getInventoryOverview,
  syncSoldInventory,
  toggleInventoryStatus,
  transferInventoryItem,
} from '../controllers/inventoryController';
import { requireAuth } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);

router.get('/', getInventoryOverview);
router.post('/', createInventoryItem);
router.post('/batch-import', batchImportInventory);
router.post('/sync-sold', syncSoldInventory);
router.post('/transfer', transferInventoryItem);
router.post('/batch-transfer', batchTransferInventory);
router.post('/batch-delete', batchDeleteInventory);
router.patch('/:id/status', toggleInventoryStatus);
router.delete('/:id', deleteInventoryItem);

export default router;
