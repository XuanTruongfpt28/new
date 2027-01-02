import { Router } from 'express';
import {
  createSparePart,
  deleteSparePart,
  getSparePartsAnalytics,
  getSparePartsOverview,
  importSparePartStock,
  sellSparePart,
  syncCustomerBatteryOrders,
  transferSparePart,
  updateSparePart,
} from '../controllers/sparePartController';
import { requireAdmin, requireAuth } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);

router.get('/', getSparePartsOverview);
router.get('/analytics', requireAdmin, getSparePartsAnalytics);
router.post('/sync-customer-orders', syncCustomerBatteryOrders);
router.post('/', requireAdmin, createSparePart);
router.put('/:id', requireAdmin, updateSparePart);
router.delete('/:id', requireAdmin, deleteSparePart);
router.post('/:id/import', requireAdmin, importSparePartStock);
router.post('/:id/sell', sellSparePart);
router.post('/:id/transfer', transferSparePart);

export default router;
