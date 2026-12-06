import { Request, Response } from 'express';
import prisma from '../config/database';
import { safePriceValue, webhookCustomerSchema } from '../utils/validation';

// Webhook nhận dữ liệu từ Google Form/Sheet (Cho phép mua nhiều lần)
export const createCustomerFromGoogleForm = async (req: Request, res: Response) => {
  const parsed = webhookCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Dữ liệu webhook không hợp lệ',
    });
  }

  try {
    const data = parsed.data;
    const fullName = data.fullName;
    const phone = data.phone || '';
    const validPrice = safePriceValue(data.price ?? data.giaBan ?? data.salePrice) ?? 0;

    const vehicleName = [data.brand, data.model].filter(Boolean).join(' ').trim() || data.vehicleName || null;

    if (phone && fullName) {
      const duplicateRecord = await prisma.customer.findFirst({
        where: {
          fullName,
          phone,
          vehicleName,
          price: validPrice,
        },
      });

      if (duplicateRecord) {
        return res.status(200).json({
          success: true,
          message: 'Dữ liệu đơn hàng này đã tồn tại, bỏ qua trùng lặp.',
        });
      }
    }

    const customer = await prisma.customer.create({
      data: {
        fullName,
        phone: phone || null,
        address: data.address,
        vehicleName,
        price: validPrice,
        staffName: data.staffName,
        branchName: data.branchName,
        imageUrl: data.imageUrl || null,
      },
    });

    return res.status(200).json({ success: true, data: customer });
  } catch (error) {
    console.error('❌ Lỗi Prisma khi lưu dữ liệu:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi lưu cơ sở dữ liệu',
    });
  }
};

// Lấy danh sách khách hàng truyền về cho Frontend React
export const getCustomers = async (_req: Request, res: Response) => {
  try {
    const customers = await prisma.customer.findMany({
      orderBy: { id: 'desc' },
      take: 5000,
    });

    const formattedCustomers = customers.map((c) => ({
      ...c,
      price: c.price ? Number(c.price) : 0,
    }));

    return res.status(200).json({
      success: true,
      data: formattedCustomers,
    });
  } catch (error) {
    console.error('❌ Lỗi truy vấn danh sách khách hàng:', error);
    return res.status(500).json({ success: false, message: 'Lỗi truy vấn cơ sở dữ liệu' });
  }
};
