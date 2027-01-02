import express, { Request, Response } from 'express';
import cors from 'cors';
import prisma from './config/database';
import authRoutes from './routes/authRoutes';
import inventoryRoutes from './routes/inventoryRoutes';
import analyticsRoutes from './routes/analyticsRoutes';
import sparePartRoutes from './routes/sparePartRoutes';
import {
  AuthenticatedRequest,
  requireAdmin,
  requireAuth,
  verifyWebhookSecret,
} from './middlewares/auth';
import {
  corsOriginValidator,
  createRateLimiter,
  securityHeaders,
} from './middlewares/security';
import { errorHandler } from './middlewares/errorHandler';
import { logServerActivity } from './utils/activityLogger';
import { cleanFrameStr, isBatteryOnlyOrder, tryDeductInventoryByFrame } from './utils/inventorySync';
import { tryDeductSparePartByCustomerOrder } from './utils/sparePartSync';
import {
  customerBodySchema,
  parsePositiveIntId,
  safePriceValue,
  webhookCustomerSchema,
} from './utils/validation';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(
  cors({
    origin: corsOriginValidator,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Webhook-Secret'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.',
});

app.use('/api', (req, res, next) => {
  // Webhook uses verifyWebhookSecret with failed-attempt throttling so Apps Script batch syncs are not blocked
  if (req.path === '/customers/webhook') {
    return next();
  }
  return apiRateLimiter(req, res, next);
});

// Health check route
app.get('/', (_req: Request, res: Response) => {
  res.json({ message: 'Xe Dien Thanh Tuoi Backend is running!' });
});

// Auth, Inventory & Analytics routes
app.use('/api/auth', authRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/spare-parts', sparePartRoutes);

// Lấy danh sách khách hàng (có phân trang, yêu cầu đăng nhập)
app.get('/api/customers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawLimit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 5000;
    const rawPage = typeof req.query.page === 'string' ? parseInt(req.query.page, 10) : 1;

    const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 10000) : 5000;
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const skip = (page - 1) * take;

    const [customers, inventoryRows] = await Promise.all([
      prisma.customer.findMany({
        orderBy: { id: 'desc' },
        take,
        skip,
        select: {
          id: true,
          fullName: true,
          phone: true,
          address: true,
          vehicleName: true,
          color: true,
          price: true,
          staffName: true,
          branchName: true,
          frameNumber: true,
          batteryNumber: true,
          formTimestamp: true,
          createdAt: true,
        },
      }),
      prisma.$queryRaw<{ frame_number: string | null }[]>`
        SELECT "frame_number" FROM "Inventory"
      `,
    ]);

    const inventoryFrameSet = new Set<string>();
    for (const row of inventoryRows) {
      const clean = cleanFrameStr(row.frame_number);
      if (clean && clean.length >= 5) {
        inventoryFrameSet.add(clean);
      }
    }

    const enrichedCustomers = customers.map((customer) => {
      if (isBatteryOnlyOrder({ vehicleName: customer.vehicleName })) {
        return {
          ...customer,
          frameNeedsCheck: false,
          frameCheckStatus: 'not_applicable' as const,
        };
      }

      const clean = cleanFrameStr(customer.frameNumber);
      if (!clean || clean.length < 5) {
        return {
          ...customer,
          frameNeedsCheck: true,
          frameCheckStatus: 'missing_frame' as const,
        };
      }

      const matched = inventoryFrameSet.has(clean);
      return {
        ...customer,
        frameNeedsCheck: !matched,
        frameCheckStatus: matched ? ('matched' as const) : ('not_in_inventory' as const),
      };
    });

    return res.status(200).json({
      success: true,
      data: enrichedCustomers,
    });
  } catch (error) {
    console.error('Error fetching customers:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Thêm khách hàng thủ công từ Dashboard (yêu cầu đăng nhập)
app.post('/api/customers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = customerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu khách hàng không hợp lệ',
    });
  }

  try {
    const {
      fullName,
      phone,
      address,
      brand,
      model,
      vehicleName,
      color,
      price,
      staffName,
      branchName,
      frameNumber,
      batteryNumber,
      imageUrl,
      formTimestamp,
      quantity,
      sparePartId,
    } = parsed.data;

    const fullVehicle = vehicleName || [brand, model].filter(Boolean).join(' ') || null;
    const safePrice = safePriceValue(price);

    const newCustomer = await prisma.customer.create({
      data: {
        fullName,
        phone,
        address,
        vehicleName: fullVehicle,
        color,
        price: safePrice,
        staffName,
        branchName,
        frameNumber,
        batteryNumber,
        imageUrl: imageUrl || null,
        formTimestamp: formTimestamp || new Date().toLocaleDateString('vi-VN'),
      },
    });

    const branch = branchName || req.user?.branch || 'Chợ Mới';
    await logServerActivity({
      actionType: 'SALE',
      description: `Bán xe [${brand || ''} ${model || ''}] - Khách: [${fullName}] - Số khung: [${frameNumber || 'N/A'}] - Chi nhánh: [${branch}]`,
      user: req.user,
      req,
    });

    const syncResult = await tryDeductInventoryByFrame({
      frameNumber,
      fullName,
      branch,
      actorName: req.user?.fullName || 'Nhân viên',
      vehicleName: fullVehicle,
      brand,
      model,
    });

    const sparePartSync = await tryDeductSparePartByCustomerOrder({
      customerId: newCustomer.id,
      fullName,
      phone,
      branchName: branch,
      vehicleName: fullVehicle,
      brand,
      model,
      color,
      price: safePrice,
      quantity,
      sparePartId: sparePartId != null && sparePartId !== '' ? parsePositiveIntId(String(sparePartId)) : null,
      staffName,
      actorName: req.user?.fullName || staffName || 'Nhân viên',
    });

    return res.status(201).json({
      success: true,
      data: newCustomer,
      inventoryMatched: syncResult.matched,
      inventorySoldSynced: syncResult.deducted,
      frameNeedsCheck: !syncResult.matched,
      sparePartSync,
      sparePartSoldSynced: sparePartSync.deducted,
      sparePartSyncMessage: sparePartSync.message,
    });
  } catch (error) {
    console.error('Error creating customer:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Cập nhật thông tin khách hàng (yêu cầu đăng nhập)
app.put('/api/customers/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const customerId = parsePositiveIntId(req.params.id);
  if (!customerId) {
    return res.status(400).json({ success: false, message: 'Invalid ID' });
  }

  const parsed = customerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ',
    });
  }

  try {
    const {
      fullName,
      phone,
      address,
      brand,
      model,
      vehicleName,
      color,
      price,
      staffName,
      branchName,
      frameNumber,
      batteryNumber,
      quantity,
      sparePartId,
    } = parsed.data;

    const fullVehicle = vehicleName || [brand, model].filter(Boolean).join(' ') || null;
    const safePrice = safePriceValue(price);

    const updatedCustomer = await prisma.customer.update({
      where: { id: customerId },
      data: {
        fullName,
        phone,
        address,
        vehicleName: fullVehicle,
        color,
        price: safePrice,
        staffName,
        branchName,
        frameNumber,
        batteryNumber,
      },
    });

    await logServerActivity({
      actionType: 'STATUS_CHANGE',
      description: `Sửa thông tin khách hàng: [${fullName}] - SĐT: [${phone || 'N/A'}]`,
      user: req.user,
      req,
    });

    const resolvedBranch = branchName || req.user?.branch || 'Chợ Mới';
    const syncResult = await tryDeductInventoryByFrame({
      frameNumber,
      fullName,
      branch: resolvedBranch,
      actorName: req.user?.fullName || 'Nhân viên',
      vehicleName: fullVehicle,
      brand,
      model,
    });

    const sparePartSync = await tryDeductSparePartByCustomerOrder({
      customerId: updatedCustomer.id,
      fullName,
      phone,
      branchName: resolvedBranch,
      vehicleName: fullVehicle,
      brand,
      model,
      color,
      price: safePrice,
      quantity,
      sparePartId: sparePartId != null && sparePartId !== '' ? parsePositiveIntId(String(sparePartId)) : null,
      staffName,
      actorName: req.user?.fullName || staffName || 'Nhân viên',
    });

    return res.status(200).json({
      success: true,
      data: updatedCustomer,
      inventoryMatched: syncResult.matched,
      inventorySoldSynced: syncResult.deducted,
      frameNeedsCheck: !syncResult.matched,
      sparePartSync,
      sparePartSoldSynced: sparePartSync.deducted,
      sparePartSyncMessage: sparePartSync.message,
    });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khách hàng' });
    }
    console.error('Error updating customer:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Xóa khách hàng (chỉ Admin)
app.delete('/api/customers/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const customerId = parsePositiveIntId(req.params.id);
  if (!customerId) {
    return res.status(400).json({ success: false, message: 'Invalid ID' });
  }

  try {
    const targetCustomer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, fullName: true, phone: true },
    });

    if (!targetCustomer) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khách hàng' });
    }

    await prisma.customer.delete({
      where: { id: customerId },
    });

    await logServerActivity({
      actionType: 'DELETE',
      description: `Xóa hồ sơ khách hàng: [${targetCustomer.fullName || customerId}] - SĐT: [${targetCustomer.phone || 'N/A'}]`,
      user: req.user,
      req,
    });

    return res.status(200).json({ success: true, message: 'Deleted successfully' });
  } catch (error) {
    console.error('Error deleting customer:', error);
    return res.status(500).json({ success: false, message: 'Internal Server Error' });
  }
});

// Webhook nhận dữ liệu từ Google Apps Script (bắt buộc X-Webhook-Secret)
app.post(
  '/api/customers/webhook',
  verifyWebhookSecret,
  async (req: Request, res: Response) => {
    const parsed = webhookCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Invalid webhook payload',
      });
    }

    try {
      const {
        timestamp,
        fullName,
        phone,
        address,
        brand,
        model,
        vehicleName,
        price,
        giaBan,
        salePrice,
        staffName,
        branchName,
        imageUrl,
        color,
        frameNumber,
        batteryNumber,
        quantity,
      } = parsed.data;

      const fullVehicle = [brand, model].filter(Boolean).join(' ').trim() || vehicleName || null;
      const parsedPrice = safePriceValue(price ?? giaBan ?? salePrice);

      const newCustomer = await prisma.customer.create({
        data: {
          fullName,
          phone,
          address,
          vehicleName: fullVehicle,
          color,
          price: parsedPrice,
          staffName,
          branchName,
          imageUrl: imageUrl || null,
          frameNumber,
          batteryNumber,
          formTimestamp: timestamp || '',
        },
      });

      const syncResult = await tryDeductInventoryByFrame({
        frameNumber,
        fullName,
        branch: branchName || 'Chợ Mới',
        actorName: staffName || 'Google Form',
        vehicleName: fullVehicle,
        brand,
        model,
      });

      const sparePartSync = await tryDeductSparePartByCustomerOrder({
        customerId: newCustomer.id,
        fullName,
        phone,
        branchName: branchName || 'Chợ Mới',
        vehicleName: fullVehicle,
        brand,
        model,
        color,
        price: parsedPrice,
        quantity,
        staffName,
        actorName: staffName || 'Google Form',
      });

      return res.status(201).json({
        success: true,
        data: newCustomer,
        inventoryMatched: syncResult.matched,
        inventorySoldSynced: syncResult.deducted,
        frameNeedsCheck: !syncResult.matched,
        sparePartSync,
        sparePartSoldSynced: sparePartSync.deducted,
        sparePartSyncMessage: sparePartSync.message,
      });
    } catch (error) {
      console.error('Error processing webhook:', error);
      return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
  }
);

app.use(errorHandler);

export default app;
