import { Router } from 'express';
import {
  createBranch,
  getAllBranches,
  getBranchById,
  updateBranch,
  deleteBranch,
} from '../controllers/branchController';
import { requireAdmin, requireAuth } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);

router.post('/', requireAdmin, createBranch);
router.get('/', getAllBranches);
router.get('/:id', getBranchById);
router.put('/:id', requireAdmin, updateBranch);
router.delete('/:id', requireAdmin, deleteBranch);

export default router;
