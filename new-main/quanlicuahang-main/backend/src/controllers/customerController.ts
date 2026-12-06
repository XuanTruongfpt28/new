import { Request, Response } from 'express';
import prisma from '../config/database';
import { customerBodySchema, parsePositiveIntId, safePriceValue, webhookCustomerSchema } from '../utils/validation';

// 1. Webhook nhận tự động từ Google Form / Sheet
export const createCustomerFromGoogleForm = async (req: Request, res: Response) => {
  const parsed = webhookCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Dữ liệu webhook không hợp lệ' });
  }

  try {
    const data = parsed.data;
    const fullVehicle = [data.brand, data.model].filter(Boolean).join(' ').trim() || data.vehicleName || null;
    const validPrice = safePriceValue(data.price ?? data.giaBan ?? data.salePrice) ?? 0;

    const customer = await prisma.customer.create({
      data: {
        fullName: data.fullName,
        phone: data.phone,
        address: data.address,
        vehicleName: fullVehicle,
        price: validPrice,
        staffName: data.staffName,
        branchName: data.branchName,
        imageUrl: data.imageUrl || null,
        frameNumber: data.frameNumber,
        batteryNumber: data.batteryNumber,
        formTimestamp: data.timestamp,
      },
    });

    return res.status(200).json({ success: true, data: customer });
  } catch (error) {
    console.error('❌ Lỗi Webhook:', error);
    return res.status(500).json({ success: false, message: 'Lỗi lưu dữ liệu' });
  }
};

// 2. Thêm mới thủ công từ Web React
export const createCustomerManual = async (req: Request, res: Response) => {
  const parsed = customerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Dữ liệu khách hàng không hợp lệ' });
  }

  try {
    const data = parsed.data;
    const vehicleName = data.vehicleName || [data.brand, data.model].filter(Boolean).join(' ').trim() || null;
    const validPrice = safePriceValue(data.price) ?? 0;

    const today = new Date();
    const day = String(today.getDate()).padStart(2, '0');
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const year = today.getFullYear();
    const formTimestamp = `${day}/${month}/${year}`;

    const customer = await prisma.customer.create({
      data: {
        fullName: data.fullName,
        phone: data.phone,
        address: data.address,
        vehicleName,
        price: validPrice,
        staffName: data.staffName,
        branchName: data.branchName,
        frameNumber: data.frameNumber,
        batteryNumber: data.batteryNumber,
        formTimestamp,
      },
    });

    return res.status(200).json({ success: true, data: customer });
  } catch (error) {
    console.error('Error creating customer:', error);
    return res.status(500).json({ success: false, message: 'Không thể thêm khách hàng' });
  }
};

// 3. Sửa thông tin
export const updateCustomer = async (req: Request, res: Response) => {
  const customerId = parsePositiveIntId(req.params.id);
  if (!customerId) {
    return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
  }

  const parsed = customerBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Dữ liệu cập nhật không hợp lệ' });
  }

  try {
    const data = parsed.data;
    const vehicleName = data.vehicleName || [data.brand, data.model].filter(Boolean).join(' ').trim() || null;
    const validPrice = safePriceValue(data.price) ?? 0;

    const updatedCustomer = await prisma.customer.update({
      where: { id: customerId },
      data: {
        fullName: data.fullName,
        phone: data.phone,
        address: data.address,
        vehicleName,
        price: validPrice,
        staffName: data.staffName,
        branchName: data.branchName,
        frameNumber: data.frameNumber,
        batteryNumber: data.batteryNumber,
      },
    });

    return res.status(200).json({ success: true, data: updatedCustomer });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khách hàng' });
    }
    return res.status(500).json({ success: false, message: 'Không thể cập nhật' });
  }
};

// 4. Xóa
export const deleteCustomer = async (req: Request, res: Response) => {
  const customerId = parsePositiveIntId(req.params.id);
  if (!customerId) {
    return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
  }

  try {
    await prisma.customer.delete({ where: { id: customerId } });
    return res.status(200).json({ success: true, message: 'Đã xóa thành công' });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khách hàng' });
    }
    return res.status(500).json({ success: false, message: 'Không thể xóa' });
  }
};

// 5. Lấy danh sách khách hàng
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
    return res.status(200).json({ success: true, data: formattedCustomers });
  } catch (error) {
    console.error('Error querying customers:', error);
    return res.status(500).json({ success: false, message: 'Lỗi truy vấn DB' });
  }
};
