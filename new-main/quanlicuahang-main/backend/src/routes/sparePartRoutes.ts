import { Router } from 'express';
import {
  createSparePart,
  deleteSparePart,
  getSparePartsAnalytics,
  getSparePartsOverview,
  importSparePartStock,
  sellSparePart,
  updateSparePart,
} from '../controllers/sparePartController';
import { requireAdmin, requireAuth } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);

router.get('/', getSparePartsOverview);
router.get('/analytics', requireAdmin, getSparePartsAnalytics);
router.post('/', requireAdmin, createSparePart);
router.put('/:id', requireAdmin, updateSparePart);
router.delete('/:id', requireAdmin, deleteSparePart);
router.post('/:id/import', requireAdmin, importSparePartStock);
router.post('/:id/sell', sellSparePart);

export default router;
