import { Router } from 'express';
import {
  changeAccountPassword,
  getCurrentUser,
  listAccounts,
  login,
  logout,
} from '../controllers/authController';
import { requireAdmin, requireAuth } from '../middlewares/auth';
import { createRateLimiter } from '../middlewares/security';

const router = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau 15 phút.',
});

router.post('/login', loginRateLimiter, login);
router.get('/me', requireAuth, getCurrentUser);
router.post('/logout', requireAuth, logout);
router.get('/accounts', requireAuth, requireAdmin, listAccounts);
router.put('/accounts/:username/password', requireAuth, requireAdmin, changeAccountPassword);

export default router;
