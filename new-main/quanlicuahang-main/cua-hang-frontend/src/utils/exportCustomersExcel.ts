import dayjs from 'dayjs';
import { sanitizeExcelCell } from './sanitize';

export interface ExportableCustomer {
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
  formTimestamp?: string;
  frameNeedsCheck?: boolean;
  frameCheckStatus?: 'matched' | 'not_in_inventory' | 'missing_frame' | 'not_applicable';
  [key: string]: any;
}

export type CustomerExportType = 'all' | 'frame_issues';

const CUSTOMER_COL_WIDTHS = [
  { wch: 6 },
  { wch: 10 },
  { wch: 16 },
  { wch: 25 },
  { wch: 15 },
  { wch: 40 },
  { wch: 25 },
  { wch: 15 },
  { wch: 22 },
  { wch: 20 },
  { wch: 18 },
  { wch: 20 },
  { wch: 20 },
  { wch: 28 },
];

export const normalizeExportBranchName = (rawBranch?: string): string => {
  if (!rawBranch || !rawBranch.trim()) return 'Chưa rõ chi nhánh';
  const str = rawBranch.trim().toLowerCase();

  if (
    str.includes('lấp vò - cn 5') ||
    str.includes('lấp vò 5') ||
    str.includes('lap vo 5') ||
    str.includes('cn 5') ||
    str.includes('cn5')
  ) {
    return 'Lấp Vò 5';
  }
  if (str.includes('lấp vò') || str.includes('lap vo')) return 'Lấp Vò';
  if (str.includes('chợ mới') || str.includes('cho moi')) return 'Chợ Mới';
  if (str.includes('mỹ luông - cn 3') || str.includes('mỹ luông 3') || str.includes('cn 3') || str.includes('cn3')) {
    return 'Mỹ Luông 3';
  }
  if (str.includes('mỹ luông - cn 4') || str.includes('mỹ luông 4') || str.includes('cn 4') || str.includes('cn4')) {
    return 'Mỹ Luông 4';
  }
  if (str.includes('mỹ luông') || str.includes('my luong')) return 'Mỹ Luông 3';

  return rawBranch.trim();
};

const makeSafeSheetName = (raw: string, usedNames: Set<string>): string => {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[:\\/?*[\]\s]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'ChiNhanh';

  let base = ascii.slice(0, 31);
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
};

const getFrameStatusLabel = (item: ExportableCustomer): string => {
  if (!item.frameNeedsCheck) {
    return item.frameCheckStatus === 'not_applicable' ? 'Không áp dụng (Acquy)' : 'Hợp lệ';
  }
  return item.frameCheckStatus === 'missing_frame'
    ? 'Thiếu số khung'
    : 'Chưa có trong kho / Sai số khung';
};

const mapCustomerRow = (
  item: ExportableCustomer,
  index: number,
  parseDateDetails: (data: any) => { fullDate: string },
  extractVehicleInfo: (item: any) => string
) => {
  const { fullDate } = parseDateDetails(item);
  return {
    'STT': index + 1,
    'ID Đơn': `#${item.id || index + 1}`,
    'Thời Gian Mua': sanitizeExcelCell(fullDate),
    'Khách Hàng': sanitizeExcelCell(item.fullName || item.ho_ten || '---'),
    'Số Điện Thoại': sanitizeExcelCell(item.phone || item.dien_thoai || '---'),
    'Địa Chỉ': sanitizeExcelCell(item.address || item.dia_chi || '---'),
    'Tên Xe / Hãng': sanitizeExcelCell(extractVehicleInfo(item)),
    'Màu Sắc': sanitizeExcelCell(item.color || item.mau || '---'),
    'Số Khung': sanitizeExcelCell(item.frameNumber || item.so_khung || '---'),
    'Số Acquy': sanitizeExcelCell(item.batteryNumber || item.so_pin || '---'),
    'Giá Bán (VNĐ)': item.price
      ? Number(item.price).toLocaleString('vi-VN')
      : item.gia_xe
      ? Number(item.gia_xe).toLocaleString('vi-VN')
      : '0',
    'Nhân Viên': sanitizeExcelCell(item.staffName || item.nhan_vien || '---'),
    'Chi Nhánh': sanitizeExcelCell(item.branchName || item.chi_nhanh || '---'),
    'Trạng Thái Số Khung': getFrameStatusLabel(item),
  };
};

export const exportCustomersToExcel = async (params: {
  filtered: ExportableCustomer[];
  exportType: CustomerExportType;
  parseDateDetails: (data: any) => { fullDate: string };
  extractVehicleInfo: (item: any) => string;
}) => {
  const XLSX = await import('xlsx');
  const { filtered, exportType, parseDateDetails, extractVehicleInfo } = params;
  const workbook = XLSX.utils.book_new();

  if (exportType === 'all') {
    const excelData = filtered.map((item, idx) =>
      mapCustomerRow(item, idx, parseDateDetails, extractVehicleInfo)
    );
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    worksheet['!cols'] = CUSTOMER_COL_WIDTHS;
    XLSX.utils.book_append_sheet(workbook, worksheet, 'DanhSachKhachHang');
    XLSX.writeFile(workbook, `Danh_Sach_Khach_Hang_${dayjs().format('DDMMYYYY_HHmmss')}.xlsx`);
    return;
  }

  // Group frame-issue customers by branch
  const branchGroups = new Map<string, ExportableCustomer[]>();
  for (const item of filtered) {
    const branch = normalizeExportBranchName(item.branchName || item.chi_nhanh);
    const list = branchGroups.get(branch) || [];
    list.push(item);
    branchGroups.set(branch, list);
  }

  const sortedBranches = Array.from(branchGroups.entries()).sort((a, b) => b[1].length - a[1].length);

  let totalMissingFrame = 0;
  let totalNotInInventory = 0;

  const summaryRows: Record<string, string | number>[] = sortedBranches.map(([branch, items], idx) => {
    const missingCount = items.filter((i) => i.frameCheckStatus === 'missing_frame').length;
    const notInInvCount = items.length - missingCount;
    totalMissingFrame += missingCount;
    totalNotInInventory += notInInvCount;

    return {
      'STT': idx + 1,
      'Chi Nhánh': sanitizeExcelCell(branch),
      'Tổng Xe Cần Kiểm Tra SK': items.length,
      'Thiếu Số Khung': missingCount,
      'Chưa Có Trong Kho / Sai SK': notInInvCount,
    };
  });

  summaryRows.push({
    'STT': '',
    'Chi Nhánh': 'TỔNG CỘNG',
    'Tổng Xe Cần Kiểm Tra SK': filtered.length,
    'Thiếu Số Khung': totalMissingFrame,
    'Chưa Có Trong Kho / Sai SK': totalNotInInventory,
  });

  const usedSheetNames = new Set<string>(['tong_hop', 'tat_ca_can_kiem_tra']);

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 6 }, { wch: 24 }, { wch: 24 }, { wch: 18 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'TONG_HOP');

  const allRows = filtered.map((item, idx) =>
    mapCustomerRow(item, idx, parseDateDetails, extractVehicleInfo)
  );
  const allSheet = XLSX.utils.json_to_sheet(allRows);
  allSheet['!cols'] = CUSTOMER_COL_WIDTHS;
  XLSX.utils.book_append_sheet(workbook, allSheet, 'TAT_CA_CAN_KIEM_TRA');

  for (const [branch, items] of sortedBranches) {
    const branchRows = items.map((item, idx) =>
      mapCustomerRow(item, idx, parseDateDetails, extractVehicleInfo)
    );
    const branchSheet = XLSX.utils.json_to_sheet(branchRows);
    branchSheet['!cols'] = CUSTOMER_COL_WIDTHS;
    const safeName = makeSafeSheetName(`CN_${branch}`, usedSheetNames);
    XLSX.utils.book_append_sheet(workbook, branchSheet, safeName);
  }

  XLSX.writeFile(
    workbook,
    `Xe_Can_Kiem_Tra_So_Khung_${dayjs().format('DDMMYYYY_HHmmss')}.xlsx`
  );
};
