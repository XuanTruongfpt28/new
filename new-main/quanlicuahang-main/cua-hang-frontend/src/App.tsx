import { Suspense, lazy, useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Table,
  Input,
  Button,
  Card,
  Tag,
  Typography,
  Modal,
  Form,
  InputNumber,
  message,
  Popconfirm,
  Space,
  DatePicker,
  Select,
  Radio,
  Tabs,
  Tooltip,
  Row,
  Col,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  SearchOutlined,
  ReloadOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PrinterOutlined,
  ShopOutlined,
  LockOutlined,
  UserOutlined,
  LogoutOutlined,
  KeyOutlined,
  SafetyCertificateOutlined,
  OrderedListOutlined,
  BarChartOutlined,
  InboxOutlined,
  HistoryOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import {
  authService,
  clearAuthToken,
  customerService,
  getAuthToken,
  setAuthToken,
  setOnUnauthorizedHandler,
} from './services/api';
import { escapeHtml, sanitizePhoneHref } from './utils/sanitize';
import type { CustomerExportType } from './utils/exportCustomersExcel';

const SalesAnalytics = lazy(() =>
  import('./components/SalesAnalytics').then((m) => ({ default: m.SalesAnalytics }))
);
const InventoryManagement = lazy(() =>
  import('./components/InventoryManagement').then((m) => ({ default: m.InventoryManagement }))
);
const ActivityLogView = lazy(() =>
  import('./components/ActivityLogView').then((m) => ({ default: m.ActivityLogView }))
);
const SparePartsManagement = lazy(() =>
  import('./components/SparePartsManagement').then((m) => ({ default: m.SparePartsManagement }))
);

dayjs.extend(customParseFormat);

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

export interface Customer {
  id?: number;
  fullName?: string;
  ho_ten?: string;
  phone?: string;
  dien_thoai?: string;
  address?: string;
  dia_chi?: string;
  brand?: string;
  model?: string;
  vehicleName?: string;
  color?: string;
  mau?: string;
  price?: number | string;
  gia_xe?: number | string;
  staffName?: string;
  nhan_vien?: string;
  branchName?: string;
  chi_nhanh?: string;
  frameNumber?: string;
  so_khung?: string;
  batteryNumber?: string;
  so_pin?: string;
  imageUrl?: string;
  formTimestamp?: string;
  timestamp?: string;
  ngay_mua?: string;
  created_at?: string;
  createdAt?: string;
  frameNeedsCheck?: boolean;
  frameCheckStatus?: 'matched' | 'not_in_inventory' | 'missing_frame' | 'not_applicable';
  [key: string]: any;
}

export interface SystemAccount {
  username: string;
  fullName: string;
  branch: string;
  role: 'admin' | 'staff';
}

export const extractVehicleInfo = (item: Customer) => {
  if (item.vehicleName && item.vehicleName.trim() && item.vehicleName.trim() !== '---') {
    return item.vehicleName.trim();
  }

  const excludedKeys = [
    'id', 'fullname', 'ho_ten', 'phone', 'dien_thoai', 'address', 'dia_chi',
    'color', 'mau', 'price', 'gia_xe', 'staffname', 'nhan_vien', 'branchname',
    'chi_nhanh', 'framenumber', 'so_khung', 'batterynumber', 'so_pin', 'imageurl',
    'formtimestamp', 'timestamp', 'ngay_mua', 'created_at', 'createdat', 'dấu thời gian'
  ];

  const foundText: string[] = [];

  Object.keys(item).forEach((key) => {
    const lowerKey = key.toLowerCase().trim();
    if (excludedKeys.some((ex) => lowerKey.includes(ex))) return;

    const val = item[key];
    if (typeof val === 'string') {
      const clean = val.trim();
      if (
        clean &&
        clean !== '---' &&
        clean !== 'SUCCESS' &&
        !clean.startsWith('http') &&
        isNaN(Number(clean)) &&
        !foundText.includes(clean)
      ) {
        foundText.push(clean);
      }
    }
  });

  return foundText.length > 0 ? foundText.join(' ') : '---';
};

export const parseDateDetails = (customerData: any) => {
  if (!customerData) {
    const now = new Date();
    return {
      day: String(now.getDate()).padStart(2, '0'),
      month: String(now.getMonth() + 1).padStart(2, '0'),
      year: String(now.getFullYear()),
      fullDate: `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`,
      dayjsObj: dayjs(),
    };
  }

  const rawDateStr =
    (typeof customerData === 'string' ? customerData : null) ||
    customerData.formTimestamp ||
    customerData.timestamp ||
    customerData.ngay_mua ||
    customerData.created_at ||
    customerData.createdAt ||
    '';

  if (rawDateStr.includes('/')) {
    const cleanDate = rawDateStr.split(' ')[0].trim();
    const parts = cleanDate.split('/');
    if (parts.length >= 3) {
      const d = parts[0].padStart(2, '0');
      const m = parts[1].padStart(2, '0');
      const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      return { day: d, month: m, year: y, fullDate: `${d}/${m}/${y}`, dayjsObj: dayjs(`${y}-${m}-${d}`) };
    }
  }

  if (rawDateStr.includes('-')) {
    const cleanDate = rawDateStr.split('T')[0].split(' ')[0].trim();
    const parts = cleanDate.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        return {
          day: parts[2].padStart(2, '0'),
          month: parts[1].padStart(2, '0'),
          year: parts[0],
          fullDate: `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`,
          dayjsObj: dayjs(`${parts[0]}-${parts[1]}-${parts[2]}`),
        };
      }
      return {
        day: parts[0].padStart(2, '0'),
        month: parts[1].padStart(2, '0'),
        year: parts[2],
        fullDate: `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`,
        dayjsObj: dayjs(`${parts[2]}-${parts[1]}-${parts[0]}`),
      };
    }
  }

  const dateObj = new Date(rawDateStr);
  if (!isNaN(dateObj.getTime())) {
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const y = String(dateObj.getFullYear());
    return { day: d, month: m, year: y, fullDate: `${d}/${m}/${y}`, dayjsObj: dayjs(dateObj) };
  }

  return { day: '....', month: '....', year: '2026', fullDate: '---', dayjsObj: null };
};

const BRANCH_PRINT_CONFIG: Record<
  string,
  {
    headerAddress: string;
    sellerTitle: string;
    bankAccount: string;
    qrPath: string;
  }
> = {
  'Chợ Mới': {
    headerAddress: 'Tỉnh lộ 942, xã Chợ Mới, tỉnh An Giang',
    sellerTitle: 'Bên A ( Bên bán xe): Công ty TNHH XE ĐIỆN THANH TƯƠI CHỢ MỚI:',
    bankAccount: 'Tài khoản: Công ty TNHH Xe điện Thanh Tươi Chợ Mới - MBBANK- 1867676868',
    qrPath: '/qr/cho-moi.png',
  },
  'Lấp Vò': {
    headerAddress: 'Bình Hiệp A, xã Lấp Vò, tỉnh Đồng Tháp',
    sellerTitle: 'I. Bên A ( Bên bán xe):  Công ty TNHH XE ĐIỆN THANH TƯƠI',
    bankAccount: 'Tài khoản: Công ty TNHH Xe điện Thanh Tươi - MBBANK- 6167676868',
    qrPath: '/qr/lap-vo-1.png',
  },
  'Lấp Vò 5': {
    headerAddress: 'QL80, Bình Thạnh 2, xã Lấp Vò, tỉnh Đồng Tháp',
    sellerTitle: 'I. Bên A ( Bên bán xe):  Công ty TNHH XE ĐIỆN THANH TƯƠI',
    bankAccount: 'Tài khoản: Công ty TNHH Xe điện Thanh Tươi - MBBANK- 6167676868',
    qrPath: '/qr/lap-vo-5.png',
  },
  'Mỹ Luông 3': {
    headerAddress: 'Châu Văn Liêm, ấp Thị 2, xã Long Điền, tỉnh An Giang',
    sellerTitle: 'Bên A ( Bên bán xe): Công ty TNHH XE ĐIỆN THANH TƯƠI ',
    bankAccount: 'Tài khoản: Công ty TNHH Xe điện Thanh Tươi Chợ Mới - MBBANK- 1867676868',
    qrPath: '/qr/my-luong-3.png',
  },
  'Mỹ Luông 4': {
    headerAddress: '293 Châu Văn Liêm, xã Long Điền, tỉnh An Giang',
    sellerTitle: 'Bên A ( Bên bán xe): Công ty TNHH XE ĐIỆN THANH TƯƠI ',
    bankAccount: 'Tài khoản: Công ty TNHH Xe điện Thanh Tươi Chợ Mới - MBBANK- 1867676868',
    qrPath: '/qr/my-luong-4.png',
  },
};

const loadAssetAsDataUrl = async (assetPath: string): Promise<string> => {
  const absoluteUrl = `${window.location.origin}${assetPath}`;
  try {
    const response = await fetch(absoluteUrl);
    if (!response.ok) return absoluteUrl;
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : absoluteUrl);
      };
      reader.onerror = () => resolve(absoluteUrl);
      reader.readAsDataURL(blob);
    });
  } catch {
    return absoluteUrl;
  }
};

const executePrintContract = async (customer: Customer, selectedBranch: string = 'Chợ Mới') => {
  const { day, month, year } = parseDateDetails(customer);

  const hoTen = escapeHtml(customer.fullName || customer.ho_ten || '');
  const dienThoai = escapeHtml(customer.phone || customer.dien_thoai || '');
  const diaChi = escapeHtml(customer.address || customer.dia_chi || '');
  const modelXe = escapeHtml(extractVehicleInfo(customer));
  const mauXe = escapeHtml(customer.color || customer.mau || '');
  const soKhung = escapeHtml(customer.frameNumber || customer.so_khung || '');
  const soPin = escapeHtml(customer.batteryNumber || customer.so_pin || '');

  const formatMoney = (val?: any) => {
    if (!val) return '';
    const num = Number(String(val).replace(/[^0-9]/g, ''));
    return isNaN(num) || num === 0 ? escapeHtml(val) : `${num.toLocaleString('vi-VN')} VNĐ`;
  };

  const giaXe = formatMoney(customer.price || customer.gia_xe);
  const tongThanhToan = formatMoney(customer.price || customer.gia_xe);

  const branchConfig = BRANCH_PRINT_CONFIG[selectedBranch] || BRANCH_PRINT_CONFIG['Chợ Mới'];
  const { headerAddress, sellerTitle, bankAccount } = branchConfig;
  const qrDataUrl = await loadAssetAsDataUrl(branchConfig.qrPath);
  const qrImageSrc = escapeHtml(qrDataUrl);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '210mm';
  iframe.style.height = '297mm';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    alert('Không thể khởi tạo khung in hợp đồng!');
    return;
  }

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="utf-8">
      <title>Hop_dong_${hoTen || 'khach_hang'}</title>
      <style>
        @page { size: A4 portrait; margin: 4mm 6mm; }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        html, body { margin: 0; padding: 0; background: #fff; font-family: "Times New Roman", Times, serif; font-size: 11px; line-height: 1.25; color: #000; }
        .page { width: 100%; }
        table { width: 100%; border-collapse: collapse; }
        table.main-grid { border: 1px solid #000; margin: 4px 0; table-layout: fixed; }
        table.main-grid td, table.main-grid th { border: 1px solid #000; padding: 3px 4px; vertical-align: top; }
        .bold { font-weight: bold; }
        .italic { font-style: italic; }
      </style>
    </head>
    <body>
      <div class="page">
        <table style="margin-bottom: 2px;">
          <tbody>
            <tr>
              <td style="width: 50%; vertical-align: top; text-align: center;">
                <strong style="font-size: 11.5px;">CÔNG TY TNHH XE ĐIỆN THANH TƯƠI</strong><br />
                <span style="font-size: 10px;">${escapeHtml(headerAddress)}</span><br />
                <span style="font-size: 10px;">ĐT: 0939.30.90.91</span>
              </td>
              <td style="width: 50%; vertical-align: top; text-align: center;">
                <strong style="font-size: 11.5px;">CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong><br />
                <strong style="font-size: 11px;">Độc lập - Tự do - Hạnh phúc</strong><br />
                <i style="font-size: 10px;">..., Ngày ${escapeHtml(day)} Tháng ${escapeHtml(month)} Năm ${escapeHtml(year)}</i>
              </td>
            </tr>
          </tbody>
        </table>

        <div style="text-align: center; margin: 2px 0 4px 0;">
          <div class="bold" style="font-size: 14px;">BIÊN NHẬN</div>
          <div class="bold" style="font-size: 11.5px;">(KIÊM HỢP ĐỒNG BÁN XE)</div>
        </div>

        <table>
          <tbody>
            <tr>
              <td style="vertical-align: top; padding-right: 6px;">
                <div><strong>${escapeHtml(sellerTitle)}</strong></div>
                <div>${escapeHtml(bankAccount)}</div>
                <div>Điện thoại liên hệ : 0939.30.90.91</div>
                <div>CN1: Bình Hiệp A, xã Lấp Vò, tỉnh Đồng Tháp</div>
                <div>CN2: Tỉnh lộ 942, xã Chợ Mới, tỉnh An Giang</div>
                <div>CN3: Châu Văn Liêm, ấp Thị 2, xã Long Điền, tỉnh An Giang</div>
                <div>CN4: 293 Châu Văn Liêm, xã Long Điền, tỉnh An Giang</div>
                <div>CN5: QL80, Bình Thạnh 2, xã Lấp Vò, tỉnh Đồng Tháp</div>

                <div style="margin-top: 3px;"><strong>Bên B ( Bên mua xe):</strong></div>
                <div>
                  Họ và tên: <strong>${hoTen || '...................................................'}</strong>
                  &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                  Điện thoại: <strong>${dienThoai || '.........................'}</strong>
                </div>
                <div>Địa chỉ: <strong>${diaChi || '.........................................................................................'}</strong></div>
              </td>
              <td style="width: 70mm; vertical-align: top; text-align: right; padding-top: 2px;">
                <img
                  id="branch-qr-img"
                  src="${qrImageSrc}"
                  alt="QR ${escapeHtml(selectedBranch)}"
                  style="display: inline-block; width: 68mm; height: 24.7mm; object-fit: contain; background: #fff;"
                />
              </td>
            </tr>
          </tbody>
        </table>
        <div>CCCD số: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Ngày cấp: &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Nơi cấp: Cục Cảnh sát quản lý hành chính về TTXH</div>

        <div style="margin: 3px 0 2px 0;">
          Sau khi bàn bạc và đi đến thống nhất, bên A đồng ý bán xe và bên B đồng ý mua xe với các điều khoản sau:
        </div>

        <table class="main-grid">
          <thead>
            <tr>
              <th style="width: 33.33%; text-align: center; font-weight: bold;">I.ĐIỀU KHOẢN VỀ BẢO HÀNH</th>
              <th style="width: 33.33%; text-align: center; font-weight: bold;">II. THÔNG TIN VỀ XE</th>
              <th style="width: 33.34%; text-align: center; font-weight: bold;">III. HƯỚNG DẪN SỬ DỤNG ẮC QUY</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <div class="bold">YADEA</div>
                <div style="margin: 2px 0;">Động cơ, IC, bộ sạc bảo hành 24 tháng. Bình bảo hành 24 tháng, cụ thể lỗi 1 bình đổi cả bộ trong 18 tháng, lỗi bình nào đổi bình đó trong 6 tháng còn lại (Hoặc 20.000km)</div>
                <div style="margin: 2px 0;">Động cơ, IC, bộ sạc bảo hành 36 tháng. Pin bảo hành 36 tháng (Hoặc 30.000km)</div>
              </td>
              <td>
                <div>*Model : <strong>${modelXe}</strong></div>
                <div>*Màu: <strong>${mauXe}</strong></div>
                <div>*Số khung: <strong>${soKhung}</strong></div>
                <div>* Số ắc quy/pin: <strong>${soPin}</strong></div>
                <div>* Số động cơ:</div>
                <div>* Mua thêm phụ kiện:</div>
                <div>* Thu xe cũ:</div>
                <div>Còn lại:</div>
                <div>* Đã cọc:</div>
                <div>* Giá xe: <strong>${giaXe}</strong></div>
                <div>* <strong>Tổng thanh toán: ${tongThanhToan}</strong></div>
                <div>Hình thức thanh toán:<br /> *Trả trước: &nbsp;&nbsp;&nbsp;&nbsp;<br /> *Còn lại:</div><br />
                <div>* Phụ kiện theo xe: Bộ sạc</div>
              </td>
              <td>
                <div class="italic" style="font-size: 10px;">
                  <strong>Lần sạc đầu tiên:</strong> sau khi sạc ắc quy đầy, sạc báo đèn xanh, rút sạc ra đợi khoảng 20 phút, cắm lại cho sạc tiếp tục khoảng 1 tiếng.
                </div>
                <div class="italic" style="font-size: 10px; margin-top: 2px;">
                  <strong>Trong quá trình sử dụng:</strong><br />
                  + Bạn nên để xe khoảng 30 phút để ắc quy nguội bớt rồi hãy sạc.<br />
                  + Nên sạc đầy rồi mới sử dụng. Hạn chế tối đa tình trạng xe cạn ắc quy và sạc nhiều lần trong ngày.<br />
                  + Trường hợp có việc bận không có nhu cầu sử dụng xe, thì mỗi tuần nên sạc 1 lần.
                </div>
                <div class="bold" style="font-size: 9.5px; margin-top: 3px;">
                  ẮC QUY SẼ XUỐNG CẤP DẦN THEO THỜI GIAN NÊN HÃY SỬ DỤNG ĐÚNG CÁCH ĐỂ SỬ DỤNG ẮC QUY ĐƯỢC LÂU HƠN
                </div>
              </td>
            </tr>
            <tr>
              <td>
                <div class="bold">BMX, PEGA, DK, SONSU…<br />JP, UNI</div><br />
                <div style="margin: 2px 0;">Bình bảo hành 12 tháng, phù 06 tháng ( nên xem hướng dẫn sử dụng ắc quy).</div><br />
                <div style="margin: 2px 0;">Động cơ, IC, bộ sạc bảo hành 12 tháng.</div><br />
                <div style="margin: 2px 0;">Bình bảo hành 12 tháng, phù 09 tháng ( nên xem hướng dẫn sử dụng ắc quy).</div><br />
              </td>
              <td>
                <div class="bold">IV: Thoả thuận và thống nhất giữa hai bên như sau</div>
                <div>* Giá bán xe chưa bao gồm phí trước bạ, phí bấm biển số và phí dịch vụ ( đối với xe máy điện)</div>
                <div>* Dịch vụ bấm biển số (không bao bảo hiểm và phí kẹp biển số):</div>
                <div class="bold">* Quà tặng: NÓN BẢO HIỂM</div><br /><br />
                <div class="bold italic" style="margin-top: 2px;">*ƯU ĐÃI ĐẶC BIỆT: Miễn công cứu hộ tận nhà 12 tháng khi xe KÉO GA KHÔNG CHẠY (15km)</div>
              </td>
              <td>
                <div class="bold">V: Điều khoản chung</div>
                <div>* Bên B đã kiểm tra xe mới 100%, không trầy xước, phụ tùng theo xe đầy đủ.</div>
                <div>* Bên B đã được bên A hướng dẫn sử dụng xe, chế độ bảo hành và kỹ năng lái xe an toàn, nhận quà khuyến mãi đầy đủ, bên B đã đọc và xác nhận những nội dung trên.</div>
                <div>* Biên nhận được lập thành 02 bản có giá trị như nhau , mỗi bên giữ 1 bản</div>
              </td>
            </tr>
          </tbody>
        </table>

        <div style="margin-top: 3px;">
          <div class="bold">*LƯU Ý :</div>
          <table style="font-size: 9.5px; line-height: 1.15;">
            <tbody>
              <tr><td style="width: 14px; vertical-align: top;">✓</td><td class="bold italic">LUÔN ĐỘI NÓN BẢO HIỂM KHI THAM GIA GIAO THÔNG (Kể cả xe đạp điện).</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">NHỮNG PHẦN HAO MÒN TRONG QUÁ TRÌNH SỬ DỤNG KHÔNG BẢO HÀNH .</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">KHÔNG BẢO HÀNH ĐỐI VỚI XE ĐÃ THAY ĐỔI KẾT CẤU VỀ ĐIỆN.</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">BẢO HÀNH SỬA CHỮA KHÔNG BẢO HÀNH ĐỔI MỚI.</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">BẢO HÀNH PHẢI CHO THÁO XE, ĐỒNG THỜI XE PHẢI ĐƯỢC ĐEM ĐẾN CỬA HÀNG.</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">MỌI VẤN ĐỀ PHÁT SINH VỚI XE TRONG QUÁ TRÌNH SỬ DỤNG PHẢI ĐEM ĐẾN CỬA HÀNG TRONG THỜI GIAN NHANH NHẤT (1-3 NGÀY) ĐỂ ĐƯỢC GIẢI QUYẾT. NẾU SAU THỜI GIAN TRÊN CỬA HÀNG HOÀN TOÀN KHÔNG CHỊU TRÁCH NHIỆM.</td></tr>
              <tr><td style="vertical-align: top;">✓</td><td class="bold">PHÍ ĐỔI - TRẢ SẢN PHẨM 30% TRONG VÒNG 30 NGÀY, KỂ TỪ NGÀY MUA.</td></tr>
            </tbody>
          </table>
          <div style="text-align: right; font-style: italic; margin-top: 2px; font-size: 9.5px;">
            Tôi (bên B) hoàn toàn đồng ý với những thoả thuận trên.
          </div>
        </div>

        <table style="margin-top: 10px; text-align: center;">
          <tbody>
            <tr>
              <td style="width: 50%; vertical-align: top;">
                <strong style="font-size: 11.5px;">Bên bán A</strong><br />
                <i style="font-size: 9.5px;">( Ký và ghi rõ họ tên)</i>
              </td>
              <td style="width: 50%; vertical-align: top;">
                <strong style="font-size: 11.5px;">Bên mua B</strong><br />
                <i style="font-size: 9.5px;">( Ký và ghi rõ họ tên)</i>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </body>
    </html>
  `;

  doc.open();
  doc.write(htmlContent);
  doc.close();

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }, 100);
  };

  const qrImg = doc.getElementById('branch-qr-img') as HTMLImageElement | null;
  const printAfterDecode = () => {
    if (qrImg && typeof qrImg.decode === 'function') {
      qrImg.decode().then(triggerPrint).catch(triggerPrint);
    } else {
      triggerPrint();
    }
  };

  if (qrImg && !qrImg.complete) {
    qrImg.onload = printAfterDecode;
    qrImg.onerror = triggerPrint;
    setTimeout(triggerPrint, 2500);
  } else {
    printAfterDecode();
  }
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<SystemAccount | null>(null);
  const [sessionChecking, setSessionChecking] = useState<boolean>(() => Boolean(getAuthToken()));

  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<SystemAccount[]>([]);
  const [activeTab, setActiveTab] = useState<string>('customers');
  const [isSparePartsPage, setIsSparePartsPage] = useState<boolean>(() =>
    window.location.pathname.startsWith('/phu-tung')
  );

  const navigateToPage = (path: '/' | '/phu-tung') => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setIsSparePartsPage(path.startsWith('/phu-tung'));
  };

  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState<boolean>(false);
  const [selectedAccountToEdit, setSelectedAccountToEdit] = useState<SystemAccount | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [searchText, setSearchText] = useState<string>('');
  const deferredSearchText = useDeferredValue(searchText);
  const [onlyFrameIssues, setOnlyFrameIssues] = useState<boolean>(false);
  const initialCustomersFetchedRef = useRef<boolean>(false);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [exportForm] = Form.useForm();
  const [form] = Form.useForm();
  const [loginForm] = Form.useForm();
  const [passwordForm] = Form.useForm();

  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [selectedPrintCustomer, setSelectedPrintCustomer] = useState<Customer | null>(null);
  const [selectedBranchToPrint, setSelectedBranchToPrint] = useState<string>('Chợ Mới');

  const fetchAccountsFromCloud = async () => {
    try {
      const res = await authService.listAccounts();
      if (res.data?.success && Array.isArray(res.data.data)) {
        setAccounts(res.data.data);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách tài khoản:', err);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setIsSparePartsPage(window.location.pathname.startsWith('/phu-tung'));
    };
    window.addEventListener('popstate', handlePopState);

    setOnUnauthorizedHandler(() => {
      initialCustomersFetchedRef.current = false;
      setCurrentUser(null);
      setCustomers([]);
      setAccounts([]);
    });

    // Clear legacy insecure localStorage entry
    localStorage.removeItem('currentUser');

    const token = getAuthToken();
    if (!token) {
      setSessionChecking(false);
      return () => {
        window.removeEventListener('popstate', handlePopState);
        setOnUnauthorizedHandler(null);
      };
    }

    // Only fetch vehicle customers in parallel if user is on the main Vehicle/Customer page
    if (!window.location.pathname.startsWith('/phu-tung')) {
      initialCustomersFetchedRef.current = true;
      fetchCustomers();
    }

    authService
      .me()
      .then((res) => {
        if (res.data?.success && res.data.user) {
          setCurrentUser(res.data.user);
        } else {
          initialCustomersFetchedRef.current = false;
          clearAuthToken();
          setCurrentUser(null);
        }
      })
      .catch(() => {
        initialCustomersFetchedRef.current = false;
        clearAuthToken();
        setCurrentUser(null);
      })
      .finally(() => {
        setSessionChecking(false);
      });

    return () => {
      window.removeEventListener('popstate', handlePopState);
      setOnUnauthorizedHandler(null);
    };
  }, []);

  const handleLogin = async (values: any) => {
    setAuthLoading(true);
    const { username, password } = values;
    const cleanUsername = username.trim().toLowerCase();
    const cleanPassword = password.trim();

    try {
      const res = await authService.login(cleanUsername, cleanPassword);
      if (res.data?.success && res.data.token && res.data.user) {
        setAuthToken(res.data.token);
        setCurrentUser(res.data.user);
        message.success(`Đăng nhập thành công: ${res.data.user.fullName}!`);
        setAuthLoading(false);
        return;
      }
    } catch (err: any) {
      if (!err?.response) {
        message.error('Không thể kết nối máy chủ (lỗi mạng hoặc CORS)!');
      } else {
        const serverMsg = err?.response?.data?.message;
        message.error(serverMsg || 'Tên tài khoản hoặc mật khẩu không chính xác!');
      }
      setAuthLoading(false);
      return;
    }

    message.error('Tên tài khoản hoặc mật khẩu không chính xác!');
    setAuthLoading(false);
  };

  const handleChangePassword = async (values: any) => {
    if (!selectedAccountToEdit) return;
    const { newPassword } = values;
    const cleanNewPassword = newPassword.trim();

    try {
      const res = await authService.changePassword(selectedAccountToEdit.username, cleanNewPassword);
      message.success(
        res.data?.message ||
          `Đã đổi mật khẩu cho tài khoản [${selectedAccountToEdit.username}] thành công trên toàn hệ thống!`
      );

      setIsPasswordModalOpen(false);
      passwordForm.resetFields();
      await fetchAccountsFromCloud();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Lỗi khi cập nhật mật khẩu!');
    }
  };

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // Best-effort logout audit
    }
    initialCustomersFetchedRef.current = false;
    clearAuthToken();
    setCurrentUser(null);
    setCustomers([]);
    setAccounts([]);
    loginForm.resetFields();
    message.info('Đã đăng xuất khỏi hệ thống');
  };

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const response = await customerService.getAll(10000);
      if (response.data && response.data.success && Array.isArray(response.data.data)) {
        setCustomers(response.data.data);
      } else if (Array.isArray(response.data)) {
        setCustomers(response.data);
      }
    } catch (error) {
      console.error('Lỗi khi tải dữ liệu:', error);
      message.error('Không thể tải dữ liệu từ máy chủ!');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser && !isSparePartsPage && !initialCustomersFetchedRef.current) {
      initialCustomersFetchedRef.current = true;
      fetchCustomers();
    }
  }, [currentUser, isSparePartsPage]);

  const staffOptions = useMemo(() => {
    const staffSet = new Set<string>();
    customers.forEach((c) => {
      const name = c.staffName || c.nhan_vien;
      if (name && name.trim()) staffSet.add(name.trim());
    });
    return Array.from(staffSet).map((name) => ({ label: name, value: name }));
  }, [customers]);

  const branchOptions = useMemo(() => {
    const branchSet = new Set<string>();
    customers.forEach((c) => {
      const name = c.branchName || c.chi_nhanh;
      if (name && name.trim()) branchSet.add(name.trim());
    });
    return Array.from(branchSet).map((name) => ({ label: name, value: name }));
  }, [customers]);

  const brandOptions = useMemo(() => {
    const brandSet = new Set<string>();
    customers.forEach((c) => {
      const fullVName = extractVehicleInfo(c);
      const b = (c.brand || fullVName.split(' ')[0] || '').trim();
      if (b && b !== '---') brandSet.add(b);
    });
    return Array.from(brandSet).map((b) => ({ label: b, value: b }));
  }, [customers]);

  const handleOpenPrintModal = (record: Customer) => {
    setSelectedPrintCustomer(record);
    const currentBranch = (record.branchName || record.chi_nhanh || '').trim().toLowerCase();
    if (
      currentBranch.includes('lấp vò 5') ||
      currentBranch.includes('lap vo 5') ||
      currentBranch.includes('cn 5') ||
      currentBranch.includes('cn5')
    ) {
      setSelectedBranchToPrint('Lấp Vò 5');
    } else if (currentBranch.includes('lấp vò') || currentBranch.includes('lap vo')) {
      setSelectedBranchToPrint('Lấp Vò');
    } else if (currentBranch.includes('cn 4') || currentBranch.includes('cn4') || currentBranch.includes('4')) {
      setSelectedBranchToPrint('Mỹ Luông 4');
    } else if (
      currentBranch.includes('cn 3') ||
      currentBranch.includes('cn3') ||
      currentBranch.includes('3') ||
      currentBranch.includes('mỹ luông') ||
      currentBranch.includes('my luong')
    ) {
      setSelectedBranchToPrint('Mỹ Luông 3');
    } else {
      setSelectedBranchToPrint('Chợ Mới');
    }
    setIsPrintModalOpen(true);
  };

  const handleConfirmPrint = () => {
    if (selectedPrintCustomer) {
      executePrintContract(selectedPrintCustomer, selectedBranchToPrint);
      setIsPrintModalOpen(false);
    }
  };

  const handleOpenAddModal = () => {
    setEditingCustomer(null);
    form.resetFields();
    form.setFieldsValue({
      branchName: currentUser?.branch,
      quantity: 1,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (record: Customer) => {
    setEditingCustomer(record);
    const fullVName = extractVehicleInfo(record);
    const nameParts = fullVName !== '---' ? fullVName.split(' ') : [];
    const brand = record.brand || nameParts[0] || '';
    const model = record.model || nameParts.slice(1).join(' ') || '';

    form.setFieldsValue({
      fullName: record.fullName || record.ho_ten || '',
      phone: record.phone || record.dien_thoai || '',
      address: record.address || record.dia_chi || '',
      brand,
      model,
      color: record.color || record.mau || '',
      price: record.price ? Number(record.price) : (record.gia_xe ? Number(record.gia_xe) : 0),
      staffName: record.staffName || record.nhan_vien || '',
      branchName: record.branchName || record.chi_nhanh || '',
      frameNumber: record.frameNumber || record.so_khung || '',
      batteryNumber: record.batteryNumber || record.so_pin || '',
      quantity: 1,
    });
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (values: any) => {
    setSubmitting(true);
    try {
      const isEdit = Boolean(editingCustomer && editingCustomer.id);
      const res = isEdit
        ? await customerService.update(editingCustomer!.id!, values)
        : await customerService.create(values);

      message.success(isEdit ? 'Cập nhật thành công!' : 'Thêm mới thành công!');

      const frameNum = (values.frameNumber || '').trim();
      if (res.data?.inventorySoldSynced && frameNum) {
        message.info(`Đã trừ kho: cập nhật xe số khung [${frameNum}] sang trạng thái ĐÃ BÁN.`);
      } else if (res.data?.frameNeedsCheck) {
        message.warning(
          frameNum
            ? `Số khung [${frameNum}] chưa có trong kho hoặc nhập sai! Đã đánh dấu chấm đỏ để kiểm tra lại.`
            : 'Chưa có số khung xe hợp lệ trong kho! Đã đánh dấu chấm đỏ để kiểm tra lại.',
          5
        );
      }

      if (res.data?.sparePartSoldSynced && res.data?.sparePartSyncMessage) {
        message.success(res.data.sparePartSyncMessage, 5);
      } else if (
        res.data?.sparePartSync?.applicable &&
        !res.data?.sparePartSync?.deducted &&
        !res.data?.sparePartSync?.alreadySynced &&
        res.data?.sparePartSyncMessage
      ) {
        message.warning(res.data.sparePartSyncMessage, 6);
      }

      setIsModalOpen(false);
      form.resetFields();
      fetchCustomers();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Lưu dữ liệu thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    try {
      await customerService.delete(id);
      message.success('Đã xóa thành công!');
      fetchCustomers();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Xóa thất bại!');
    }
  };

  const handleExportExcel = async (values: any) => {
    const { dateRange, staffName, branchName, exportType = 'all' } = values as {
      dateRange?: any;
      staffName?: string;
      branchName?: string;
      exportType?: CustomerExportType;
    };
    const hideLoading = message.loading('Đang tải toàn bộ dữ liệu để xuất Excel...', 0);

    try {
      let allCustomers: Customer[] = customers;
      if (allCustomers.length === 0) {
        const response = await customerService.getAll(10000);
        if (response.data && response.data.success && Array.isArray(response.data.data)) {
          allCustomers = response.data.data;
        } else if (Array.isArray(response.data)) {
          allCustomers = response.data;
        }
      }

      let filtered = [...allCustomers];

      if (exportType === 'frame_issues') {
        filtered = filtered.filter((item) => Boolean(item.frameNeedsCheck));
      }

      if (dateRange && dateRange[0] && dateRange[1]) {
        const startDate = dateRange[0].startOf('day');
        const endDate = dateRange[1].endOf('day');

        filtered = filtered.filter((item) => {
          const { fullDate } = parseDateDetails(item);
          if (!fullDate || fullDate === '---') return false;

          const itemDate = dayjs(fullDate, 'DD/MM/YYYY');
          if (!itemDate.isValid()) return false;

          return (
            (itemDate.isAfter(startDate) || itemDate.isSame(startDate)) &&
            (itemDate.isBefore(endDate) || itemDate.isSame(endDate))
          );
        });
      }

      if (staffName) {
        filtered = filtered.filter((item) => (item.staffName || item.nhan_vien) === staffName);
      }
      if (branchName) {
        filtered = filtered.filter((item) => (item.branchName || item.chi_nhanh) === branchName);
      }

      hideLoading();

      if (filtered.length === 0) {
        message.warning('Không tìm thấy dữ liệu phù hợp với bộ lọc!');
        return;
      }

      const { exportCustomersToExcel } = await import('./utils/exportCustomersExcel');
      await exportCustomersToExcel({
        filtered,
        exportType,
        parseDateDetails,
        extractVehicleInfo,
      });

      message.success(
        exportType === 'frame_issues'
          ? `Đã xuất file kiểm tra số khung (${filtered.length} xe) theo tổng hợp và từng chi nhánh!`
          : `Đã xuất thành công toàn bộ ${filtered.length} dòng dữ liệu!`
      );
      setIsExportModalOpen(false);
    } catch (error) {
      hideLoading();
      message.error('Lỗi khi tải toàn bộ dữ liệu xuất Excel!');
      console.error(error);
    }
  };

  const frameIssueCount = useMemo(
    () => customers.filter((item) => item.frameNeedsCheck).length,
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const searchLower = deferredSearchText.toLowerCase();
    if (!onlyFrameIssues && !searchLower) {
      return customers;
    }

    return customers.filter((item) => {
      if (onlyFrameIssues && !item.frameNeedsCheck) {
        return false;
      }

      if (!searchLower) return true;

      const fullVehicleName = extractVehicleInfo(item);
      const name = item.fullName || item.ho_ten || '';
      const phone = item.phone || item.dien_thoai || '';
      const address = item.address || item.dia_chi || '';
      const color = item.color || item.mau || '';
      const frameNumber = item.frameNumber || item.so_khung || '';
      const batteryNumber = item.batteryNumber || item.so_pin || '';
      const staff = item.staffName || item.nhan_vien || '';
      const branch = item.branchName || item.chi_nhanh || '';

      return (
        name.toLowerCase().includes(searchLower) ||
        phone.includes(searchLower) ||
        address.toLowerCase().includes(searchLower) ||
        color.toLowerCase().includes(searchLower) ||
        fullVehicleName.toLowerCase().includes(searchLower) ||
        frameNumber.toLowerCase().includes(searchLower) ||
        batteryNumber.toLowerCase().includes(searchLower) ||
        staff.toLowerCase().includes(searchLower) ||
        branch.toLowerCase().includes(searchLower)
      );
    });
  }, [customers, onlyFrameIssues, deferredSearchText]);

  const columns: ColumnsType<Customer> = [
    {
      title: 'ID',
      dataIndex: 'id',
      key: 'id',
      render: (id?: number) => <Text type="secondary" style={{ whiteSpace: 'nowrap' }}>#{id || '---'}</Text>,
      width: 65,
      align: 'center',
    },
    {
      title: 'THỜI GIAN MUA',
      dataIndex: 'formTimestamp',
      key: 'formTimestamp',
      render: (_: any, record: Customer) => {
        const { fullDate } = parseDateDetails(record);
        return (
          <Text style={{ fontSize: '13px', color: '#1677ff', fontWeight: 600, whiteSpace: 'nowrap' }}>
            {fullDate}
          </Text>
        );
      },
      width: 125,
      align: 'center',
    },
    {
      title: 'KHÁCH HÀNG',
      dataIndex: 'fullName',
      key: 'fullName',
      render: (_: any, record: Customer) => {
        const warningText =
          record.frameCheckStatus === 'missing_frame'
            ? 'Thiếu số khung xe — Yêu cầu kiểm tra lại!'
            : 'Số khung chưa có trong kho hoặc nhập sai — Yêu cầu kiểm tra lại!';
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {record.frameNeedsCheck && (
              <Tooltip title={warningText}>
                <span
                  aria-label={warningText}
                  style={{
                    width: 9,
                    height: 9,
                    minWidth: 9,
                    borderRadius: '50%',
                    backgroundColor: '#ff4d4f',
                    boxShadow: '0 0 0 2px rgba(255, 77, 79, 0.22)',
                    display: 'inline-block',
                  }}
                />
              </Tooltip>
            )}
            <span style={{ fontWeight: 600, color: '#1f1f1f' }}>
              {record.fullName || record.ho_ten || '---'}
            </span>
          </div>
        );
      },
      width: 185,
    },
    {
      title: 'SỐ ĐIỆN THOẠI',
      dataIndex: 'phone',
      key: 'phone',
      render: (_: any, record: Customer) => {
        const phoneVal = record.phone || record.dien_thoai || '';
        const safeHref = sanitizePhoneHref(phoneVal);
        return (
          <a href={safeHref ? `tel:${safeHref}` : undefined} style={{ color: '#1677ff', fontWeight: 500, whiteSpace: 'nowrap' }}>
            {phoneVal || '---'}
          </a>
        );
      },
      width: 120,
    },
    {
      title: 'ĐỊA CHỈ',
      dataIndex: 'address',
      key: 'address',
      render: (_: any, record: Customer) => <span style={{ fontSize: '13px', color: '#595959' }}>{record.address || record.dia_chi || '---'}</span>,
      width: 250,
    },
    {
      title: 'TÊN XE / HÃNG',
      key: 'vehicleName',
      render: (_: any, record: Customer) => {
        const name = extractVehicleInfo(record);
        return <strong style={{ color: '#262626', whiteSpace: 'nowrap' }}>{name}</strong>;
      },
      width: 170,
    },
    {
      title: 'MÀU XE',
      dataIndex: 'color',
      key: 'color',
      render: (_: any, record: Customer) => {
        const colorVal = record.color || record.mau;
        return colorVal ? (
          <Tag color="cyan" style={{ borderRadius: 4, fontWeight: 500, whiteSpace: 'nowrap', textTransform: 'capitalize' }}>
            {colorVal}
          </Tag>
        ) : (
          <Text type="secondary">---</Text>
        );
      },
      width: 110,
      align: 'center',
    },
    {
      title: 'SỐ KHUNG',
      dataIndex: 'frameNumber',
      key: 'frameNumber',
      render: (_: any, record: Customer) => {
        const frameVal = record.frameNumber || record.so_khung;
        if (record.frameNeedsCheck) {
          const tip =
            record.frameCheckStatus === 'missing_frame'
              ? 'Chưa có số khung — Yêu cầu kiểm tra lại!'
              : 'Số khung chưa có trong kho hoặc nhập sai — Yêu cầu kiểm tra lại!';
          return (
            <Tooltip title={tip}>
              <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                {frameVal ? (
                  <Text
                    code
                    style={{
                      color: '#cf1322',
                      backgroundColor: '#fff1f0',
                      borderColor: '#ffa39e',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {frameVal}
                  </Text>
                ) : (
                  <Text type="danger" strong>---</Text>
                )}
                <span style={{ fontSize: 11, color: '#ff4d4f', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  ● Kiểm tra lại SK
                </span>
              </div>
            </Tooltip>
          );
        }
        return frameVal ? <Text code style={{ color: '#d46b08', fontWeight: 600, whiteSpace: 'nowrap' }}>{frameVal}</Text> : <Text type="secondary">---</Text>;
      },
      width: 135,
      align: 'center',
    },
    {
      title: 'SỐ ACQUY',
      dataIndex: 'batteryNumber',
      key: 'batteryNumber',
      render: (_: any, record: Customer) => {
        const batVal = record.batteryNumber || record.so_pin;
        return batVal ? <Text code style={{ color: '#389e0d', fontWeight: 600, whiteSpace: 'nowrap' }}>{batVal}</Text> : <Text type="secondary">---</Text>;
      },
      width: 110,
      align: 'center',
    },
    {
      title: 'GIÁ BÁN',
      dataIndex: 'price',
      key: 'price',
      render: (_: any, record: Customer) => {
        const numPrice = Number(record.price || record.gia_xe);
        if (!isNaN(numPrice) && numPrice > 0) {
          return (
            <span style={{ fontWeight: 600, color: '#389e0d', whiteSpace: 'nowrap' }}>
              {numPrice.toLocaleString('vi-VN')} VNĐ
            </span>
          );
        }
        return <Text type="secondary">---</Text>;
      },
      width: 140,
      align: 'right',
    },
    {
      title: 'NHÂN VIÊN',
      dataIndex: 'staffName',
      key: 'staffName',
      render: (_: any, record: Customer) => {
        const staffVal = record.staffName || record.nhan_vien;
        return staffVal ? (
          <Tag color="gold" style={{ borderRadius: 4, fontWeight: 500, whiteSpace: 'nowrap' }}>
            {staffVal}
          </Tag>
        ) : (
          <Text type="secondary">---</Text>
        );
      },
      width: 120,
      align: 'center',
    },
    {
      title: 'CHI NHÁNH',
      dataIndex: 'branchName',
      key: 'branchName',
      render: (_: any, record: Customer) => {
        const branchVal = record.branchName || record.chi_nhanh;
        return branchVal ? (
          <Tag color="blue" style={{ borderRadius: 4, fontWeight: 500, whiteSpace: 'nowrap' }}>
            {branchVal}
          </Tag>
        ) : (
          <Text type="secondary">---</Text>
        );
      },
      width: 110,
      align: 'center',
    },
    {
      title: 'THAO TÁC',
      key: 'actions',
      render: (_: any, record: Customer) => (
        <Space size="small">
          <Button
            type="primary"
            size="small"
            icon={<PrinterOutlined />}
            style={{ backgroundColor: '#722ed1', borderColor: '#722ed1', borderRadius: 4, fontWeight: 500 }}
            onClick={() => handleOpenPrintModal(record)}
          >
            In HD
          </Button>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleOpenEditModal(record)}>
            Sửa
          </Button>
          {currentUser?.role === 'admin' && (
            <Popconfirm
              title="Xác nhận xóa"
              description="Bạn có chắc chắn muốn xóa khách hàng này?"
              onConfirm={() => handleDelete(record.id)}
              okText="Xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
            >
              <Button type="link" size="small" danger icon={<DeleteOutlined />}>
                Xóa
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
      width: 180,
      align: 'center',
    },
  ];

  if (sessionChecking) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          background: 'linear-gradient(135deg, #096dd9 0%, #001529 100%)',
          color: '#fff',
          fontSize: 16,
        }}
      >
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div
        style={{
          minHeight: '100vh',
          width: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          background: 'linear-gradient(135deg, #096dd9 0%, #001529 100%)',
          padding: '12px',
          boxSizing: 'border-box',
        }}
      >
        <Card
          bordered={false}
          style={{
            width: '100%',
            maxWidth: 420,
            borderRadius: 16,
            boxShadow: '0 12px 32px rgba(0,0,0,0.3)',
            padding: '24px 16px',
            textAlign: 'center',
          }}
        >
          <div style={{ marginBottom: 24 }}>
            <div
              style={{
                width: 64,
                height: 64,
                background: '#e6f7ff',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px auto',
                color: '#1890ff',
                fontSize: 28,
              }}
            >
              <ShopOutlined />
            </div>
            <Title level={3} style={{ margin: 0, color: '#1f1f1f', fontWeight: 700 }}>
              XE ĐIỆN THANH TƯƠI
            </Title>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Hệ thống Quản lý Bán xe &amp; In Hợp đồng
            </Text>
          </div>

          <Form form={loginForm} layout="vertical" onFinish={handleLogin} size="large">
            <Form.Item
              name="username"
              rules={[{ required: true, message: 'Vui lòng nhập tên tài khoản!' }]}
            >
              <Input
                prefix={<UserOutlined style={{ color: '#bfbfbf' }} />}
                placeholder="Tên tài khoản"
                autoComplete="username"
                style={{ borderRadius: 8 }}
              />
            </Form.Item>

            <Form.Item
              name="password"
              rules={[{ required: true, message: 'Vui lòng nhập mật khẩu!' }]}
            >
              <Input.Password
                prefix={<LockOutlined style={{ color: '#bfbfbf' }} />}
                placeholder="Mật khẩu"
                autoComplete="current-password"
                style={{ borderRadius: 8 }}
              />
            </Form.Item>

            <Form.Item style={{ marginTop: 24, marginBottom: 12 }}>
              <Button
                type="primary"
                htmlType="submit"
                loading={authLoading}
                block
                style={{
                  height: 44,
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 15,
                  backgroundColor: '#1890ff',
                }}
              >
                ĐĂNG NHẬP HỆ THỐNG
              </Button>
            </Form.Item>
          </Form>
        </Card>
      </div>
    );
  }

  const tabItems = [
    {
      key: 'customers',
      label: (
        <span>
          <OrderedListOutlined /> Danh Sách Khách Hàng ({customers.length})
        </span>
      ),
      children: (
        <div style={{ width: '100%', overflowX: 'hidden' }}>
          <div style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Input
              placeholder="Tìm theo tên khách, SĐT, địa chỉ, màu sắc, tên xe, Số Khung, Số Acquy hoặc chi nhánh..."
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={searchText}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchText(e.target.value)}
              allowClear
              size="middle"
              style={{ borderRadius: 8, width: '100%', maxWidth: 540 }}
            />
            <Button
              danger={onlyFrameIssues}
              type={onlyFrameIssues ? 'primary' : 'default'}
              onClick={() => setOnlyFrameIssues((prev) => !prev)}
              style={{ borderRadius: 8, fontWeight: 500 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: onlyFrameIssues ? '#fff' : '#ff4d4f',
                    display: 'inline-block',
                  }}
                />
                Cần kiểm tra số khung ({frameIssueCount})
              </span>
            </Button>
          </div>

          <Table<Customer>
            dataSource={filteredCustomers}
            columns={columns}
            rowKey={(record) => record.id || Math.random()}
            loading={loading}
            pagination={{
              pageSize: 10,
              showTotal: (total) => `Tổng cộng ${total} khách hàng`,
              showSizeChanger: false,
              simple: window.innerWidth < 768,
            }}
            scroll={{ x: 1750 }}
            size="small"
          />
        </div>
      ),
    },
    {
      key: 'inventory',
      label: (
        <span>
          <InboxOutlined /> Quản Lý Tồn Kho & Luân Chuyển
        </span>
      ),
      children: (
        <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Đang tải quản lý kho...</div>}>
          <InventoryManagement currentUser={currentUser} />
        </Suspense>
      ),
    },
    ...(currentUser.role === 'admin'
      ? [
          {
            key: 'analytics',
            label: (
              <span>
                <BarChartOutlined /> Báo Cáo & Thống Kê Doanh Số Chi Nhánh
              </span>
            ),
            children: (
              <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Đang tải báo cáo...</div>}>
                <SalesAnalytics
                  customers={customers}
                  brandOptions={brandOptions}
                  parseDateDetails={parseDateDetails}
                />
              </Suspense>
            ),
          },
          {
            key: 'activity-log',
            label: (
              <span>
                <HistoryOutlined /> Lịch Sử Thao Tác
              </span>
            ),
            children: (
              <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Đang tải nhật ký...</div>}>
                <ActivityLogView />
              </Suspense>
            ),
          },
        ]
      : []),
  ];

  return (
    <div
      style={{
        padding: '8px',
        backgroundColor: '#f0f2f5',
        minHeight: '100vh',
        width: '100%',
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <Card
        bordered={false}
        bodyStyle={{ padding: window.innerWidth < 768 ? '12px 8px' : '20px' }}
        style={{
          borderRadius: 12,
          boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
          width: '100%',
          maxWidth: 1600,
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {/* HEADER RESPONSIVE CHO MOBILE & DESKTOP */}
        <div
          style={{
            display: 'flex',
            flexDirection: window.innerWidth < 768 ? 'column' : 'row',
            justifyContent: 'space-between',
            alignItems: window.innerWidth < 768 ? 'flex-start' : 'center',
            gap: '12px',
            marginBottom: 16,
            borderBottom: '1px solid #f0f0f0',
            paddingBottom: 12,
            width: '100%',
          }}
        >
          <div>
            <Title level={3} style={{ margin: 0, fontSize: window.innerWidth < 768 ? '18px' : '22px', color: '#1f1f1f' }}>
              {isSparePartsPage ? 'XE ĐIỆN THANH TƯƠI — QUẢN LÝ PHỤ TÙNG' : 'XE ĐIỆN THANH TƯƠI'}
            </Title>
            <Space wrap style={{ marginTop: 4 }}>
              <Text type="secondary" style={{ fontSize: '13px' }}>
                Đang làm việc: <strong>{currentUser.fullName}</strong>
              </Text>
              <Tag color={currentUser.role === 'admin' ? 'red' : 'blue'}>
                {currentUser.role === 'admin' ? '👑 Admin' : `CN: ${currentUser.branch}`}
              </Tag>
            </Space>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px',
              width: window.innerWidth < 768 ? '100%' : 'auto',
            }}
          >
            {isSparePartsPage ? (
              <Button
                type="primary"
                icon={<OrderedListOutlined />}
                style={{ borderRadius: 6, fontWeight: 500 }}
                onClick={() => navigateToPage('/')}
              >
                Trang Quản Lý Xe &amp; Khách Hàng
              </Button>
            ) : (
              <Button
                type="primary"
                icon={<ToolOutlined />}
                style={{ backgroundColor: '#722ed1', borderColor: '#722ed1', borderRadius: 6, fontWeight: 500 }}
                onClick={() => navigateToPage('/phu-tung')}
              >
                Trang Phụ Tùng
              </Button>
            )}

            {currentUser.role === 'admin' && (
              <Button
                type="primary"
                style={{ backgroundColor: '#fa8c16', borderColor: '#fa8c16', borderRadius: 6, fontWeight: 500 }}
                icon={<SafetyCertificateOutlined />}
                onClick={() => {
                  fetchAccountsFromCloud();
                  setSelectedAccountToEdit(null);
                  setIsPasswordModalOpen(true);
                }}
              >
                Đổi MK Cloud
              </Button>
            )}

            {!isSparePartsPage && (
              <>
                <Button
                  type="primary"
                  style={{ backgroundColor: '#217346', borderColor: '#217346', borderRadius: 6, fontWeight: 500 }}
                  icon={<FileExcelOutlined />}
                  onClick={() => {
                    exportForm.resetFields();
                    exportForm.setFieldsValue({
                      exportType: onlyFrameIssues ? 'frame_issues' : 'all',
                    });
                    setIsExportModalOpen(true);
                  }}
                >
                  Xuất Excel
                </Button>
                <Button type="primary" icon={<PlusOutlined />} onClick={handleOpenAddModal} style={{ borderRadius: 6, fontWeight: 500 }}>
                  Thêm mới
                </Button>
                <Button icon={<ReloadOutlined />} loading={loading} onClick={fetchCustomers} style={{ borderRadius: 6 }}>
                  Tải lại
                </Button>
              </>
            )}
            <Button danger icon={<LogoutOutlined />} onClick={handleLogout} style={{ borderRadius: 6 }}>
              Đăng xuất
            </Button>
          </div>
        </div>

        {isSparePartsPage ? (
          <Suspense fallback={<div style={{ padding: 24, textAlign: 'center' }}>Đang tải trang phụ tùng...</div>}>
            <SparePartsManagement currentUser={currentUser} />
          </Suspense>
        ) : (
          <Tabs
            activeKey={activeTab}
            onChange={(k) => setActiveTab(k)}
            type="card"
            items={tabItems}
          />
        )}
      </Card>

      {/* Modal Admin Đổi Mật Khẩu */}
      <Modal
        title={
          <Space>
            <SafetyCertificateOutlined style={{ color: '#fa8c16' }} />
            <span>Quản Lý Mật Khẩu 5 Tài Khoản (Đồng Bộ Cloud)</span>
          </Space>
        }
        open={isPasswordModalOpen}
        onCancel={() => setIsPasswordModalOpen(false)}
        footer={null}
        width="95%"
        style={{ maxWidth: '750px' }}
        destroyOnClose
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary">
            Mật khẩu được lưu trực tiếp trên Cloud. Khi Admin đổi mật khẩu tại đây, tất cả điện thoại và máy tính khác đều phải dùng mật khẩu mới để đăng nhập.
          </Text>
        </div>

        <Table<SystemAccount>
          dataSource={accounts}
          rowKey="username"
          pagination={false}
          size="small"
          bordered
          columns={[
            {
              title: 'TÊN TÀI KHOẢN',
              dataIndex: 'username',
              key: 'username',
              render: (text, record) => (
                <Space>
                  <Text code strong>{text}</Text>
                  {record.role === 'admin' && <Tag color="red">Admin</Tag>}
                </Space>
              ),
            },
            {
              title: 'TÊN CHI NHÁNH',
              dataIndex: 'fullName',
              key: 'fullName',
            },
            {
              title: 'VAI TRÒ',
              dataIndex: 'role',
              key: 'role',
              render: (role) => (
                <Tag color={role === 'admin' ? 'red' : 'blue'}>
                  {role === 'admin' ? 'Admin' : 'Nhân viên'}
                </Tag>
              ),
            },
            {
              title: 'THAO TÁC',
              key: 'action',
              render: (_, record) => (
                <Button
                  size="small"
                  icon={<KeyOutlined />}
                  onClick={() => {
                    setSelectedAccountToEdit(record);
                    passwordForm.resetFields();
                  }}
                >
                  Đổi MK
                </Button>
              ),
            },
          ]}
        />

        {selectedAccountToEdit && (
          <Card
            type="inner"
            title={`Đổi mật khẩu cho: [${selectedAccountToEdit.username}] - ${selectedAccountToEdit.fullName}`}
            style={{ marginTop: 16 }}
          >
            <Form form={passwordForm} layout="vertical" onFinish={handleChangePassword}>
              <Form.Item
                name="newPassword"
                rules={[
                  { required: true, message: 'Nhập MK mới!' },
                  { min: 8, message: 'Mật khẩu mới phải có tối thiểu 8 ký tự!' },
                ]}
              >
                <Input.Password placeholder="Nhập mật khẩu mới..." style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" block>
                  Lưu Lên Toàn Hệ Thống
                </Button>
              </Form.Item>
            </Form>
          </Card>
        )}
      </Modal>

      {/* Modal Chọn Chi Nhánh In Hợp Đồng */}
      <Modal
        title={
          <Space>
            <ShopOutlined style={{ color: '#722ed1' }} />
            <span>Chọn Chi Nhánh In Hợp Đồng</span>
          </Space>
        }
        open={isPrintModalOpen}
        onCancel={() => setIsPrintModalOpen(false)}
        onOk={handleConfirmPrint}
        okText="In Hợp Đồng Ngay"
        cancelText="Hủy"
        okButtonProps={{ style: { backgroundColor: '#722ed1', borderColor: '#722ed1' } }}
        destroyOnClose
        width="95%"
        style={{ maxWidth: '420px' }}
      >
        <div style={{ padding: '12px 0' }}>
          <Text style={{ display: 'block', marginBottom: 10 }}>
            Khách hàng: <strong>{selectedPrintCustomer?.fullName || selectedPrintCustomer?.ho_ten}</strong>
          </Text>
          <Text style={{ display: 'block', marginBottom: 8, color: '#595959' }}>
            Vui lòng chọn chi nhánh xuất hợp đồng:
          </Text>
          <Radio.Group
            value={selectedBranchToPrint}
            onChange={(e) => setSelectedBranchToPrint(e.target.value)}
            style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
          >
            <Radio value="Chợ Mới"><strong>Chi nhánh Chợ Mới</strong></Radio>
            <Radio value="Lấp Vò"><strong>Chi nhánh Lấp Vò</strong></Radio>
            <Radio value="Mỹ Luông 3"><strong>Chi nhánh Mỹ Luông 3</strong></Radio>
            <Radio value="Mỹ Luông 4"><strong>Chi nhánh Mỹ Luông 4</strong></Radio>
            <Radio value="Lấp Vò 5"><strong>Chi nhánh Lấp Vò 5</strong></Radio>
          </Radio.Group>
        </div>
      </Modal>

      {/* Modal Thêm / Sửa */}
      <Modal
        title={editingCustomer ? `Sửa thông tin #${editingCustomer.id}` : 'Thêm Mới Khách Hàng'}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        destroyOnClose
        width="95%"
        style={{ maxWidth: '600px' }}
      >
        <Form form={form} layout="vertical" onFinish={handleFormSubmit} style={{ marginTop: 16 }}>
          <Form.Item name="fullName" label="Tên khách hàng" rules={[{ required: true, message: 'Vui lòng nhập tên!' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Số điện thoại" rules={[{ required: true, message: 'Vui lòng nhập SĐT!' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input placeholder="Nhập địa chỉ..." />
          </Form.Item>
          <Form.Item name="brand" label="Hãng xe">
            <Input />
          </Form.Item>
          <Form.Item name="model" label="Model xe">
            <Input />
          </Form.Item>
          <Form.Item name="color" label="Màu xe">
            <Input placeholder="Nhập màu xe (vd: Xám bóng, Trắng đen...)" />
          </Form.Item>
          <Form.Item name="frameNumber" label="Số Khung">
            <Input placeholder="Nhập số khung..." />
          </Form.Item>
          <Form.Item name="batteryNumber" label="Số Acquy">
            <Input placeholder="Nhập số acquy..." />
          </Form.Item>
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="quantity" label="Số lượng" initialValue={1}>
                <InputNumber<number> min={1} max={1000} style={{ width: '100%' }} />
              </Form.Item>
              <div style={{ marginTop: -12, marginBottom: 12 }}>
                <Space size={4} wrap>
                  {[1, 2, 3, 5, 10].map((q) => (
                    <Button
                      key={q}
                      size="small"
                      onClick={() => form.setFieldsValue({ quantity: q })}
                    >
                      {q}
                    </Button>
                  ))}
                </Space>
              </div>
            </Col>
            <Col span={14}>
              <Form.Item name="price" label="Giá bán (VNĐ)">
                <InputNumber<number>
                  style={{ width: '100%' }}
                  formatter={(val) => `${val}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(val) => Number(val?.replace(/\./g, '') || 0)}
                />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="staffName" label="Nhân viên">
            <Input />
          </Form.Item>
          <Form.Item name="branchName" label="Chi nhánh">
            <Select
              options={[
                { label: 'Chi nhánh Chợ Mới', value: 'Chợ Mới' },
                { label: 'Chi nhánh Lấp Vò', value: 'Lấp Vò' },
                { label: 'Chi nhánh Lấp Vò 5', value: 'Lấp Vò 5' },
                { label: 'Chi nhánh Mỹ Luông 3', value: 'Mỹ Luông 3' },
                { label: 'Chi nhánh Mỹ Luông 4', value: 'Mỹ Luông 4' },
              ]}
            />
          </Form.Item>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 24 }}>
            <Button onClick={() => setIsModalOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              {editingCustomer ? 'Lưu thay đổi' : 'Tạo mới'}
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Modal Xuất Excel */}
      <Modal
        title={
          <Space>
            <FilterOutlined style={{ color: '#217346' }} />
            <span>Tùy Chọn Lọc Xuất File Excel</span>
          </Space>
        }
        open={isExportModalOpen}
        onCancel={() => setIsExportModalOpen(false)}
        footer={null}
        width="95%"
        style={{ maxWidth: '500px' }}
      >
        <Form form={exportForm} layout="vertical" onFinish={handleExportExcel} style={{ marginTop: 16 }}>
          <Form.Item name="exportType" label="Loại dữ liệu xuất" initialValue="all">
            <Radio.Group style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Radio value="all">Toàn bộ danh sách khách hàng</Radio>
              <Radio value="frame_issues">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: '#ff4d4f',
                      display: 'inline-block',
                    }}
                  />
                  Chỉ xe cần kiểm tra lại số khung ({frameIssueCount}) — tách sheet Tổng hợp &amp; Từng chi nhánh
                </span>
              </Radio>
            </Radio.Group>
          </Form.Item>

          <Form.Item name="dateRange" label="Khoảng thời gian mua xe (Từ ngày -> Đến ngày)">
            <RangePicker format="DD/MM/YYYY" style={{ width: '100%' }} placeholder={['Từ ngày', 'Đến ngày']} />
          </Form.Item>

          <Form.Item name="staffName" label="Lọc theo Nhân viên">
            <Select allowClear placeholder="Tất cả nhân viên" options={staffOptions} showSearch />
          </Form.Item>

          <Form.Item name="branchName" label="Lọc theo Chi nhánh">
            <Select allowClear placeholder="Tất cả chi nhánh" options={branchOptions} showSearch />
          </Form.Item>

          <Text type="secondary" style={{ display: 'block', marginBottom: 20, fontSize: '13px' }}>
            💡 Mẹo: Bạn có thể để trống các ô nếu muốn xuất toàn bộ dữ liệu.
          </Text>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setIsExportModalOpen(false)}>Hủy</Button>
            <Button
              type="primary"
              htmlType="submit"
              icon={<FileExcelOutlined />}
              style={{ backgroundColor: '#217346', borderColor: '#217346' }}
            >
              Tải File Excel
            </Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}