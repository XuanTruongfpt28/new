import { Router } from 'express';
import {
  getActivityLogs,
  getBranchTargets,
  upsertBranchTargets,
} from '../controllers/analyticsController';
import { requireAdmin, requireAuth } from '../middlewares/auth';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/targets', getBranchTargets);
router.put('/targets', upsertBranchTargets);
router.get('/activity-logs', getActivityLogs);

export default router;
