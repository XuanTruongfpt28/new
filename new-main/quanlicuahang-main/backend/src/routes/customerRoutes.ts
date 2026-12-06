import { Router } from 'express';
import {
  createCustomerFromGoogleForm,
  createCustomerManual,
  updateCustomer,
  deleteCustomer,
  getCustomers,
} from '../controllers/customerController';
import { requireAdmin, requireAuth, verifyWebhookSecret } from '../middlewares/auth';

const router = Router();

router.get('/', requireAuth, getCustomers);
router.post('/', requireAuth, createCustomerManual);
router.put('/:id', requireAuth, updateCustomer);
router.delete('/:id', requireAuth, requireAdmin, deleteCustomer);
router.post('/webhook', verifyWebhookSecret, createCustomerFromGoogleForm);

export default router;
