import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AutoComplete,
  Badge,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  Upload,
  message,
} from 'antd';
import {
  AlertOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  DollarCircleOutlined,
  DownloadOutlined,
  EditOutlined,
  FileExcelOutlined,
  HistoryOutlined,
  InboxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  SwapOutlined,
  SyncOutlined,
  ToolOutlined,
  UploadOutlined,
  UserOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { sparePartService } from '../services/api';
import { sanitizeExcelCell } from '../utils/sanitize';
import type { SystemAccount } from '../App';

const { Text } = Typography;

const BRANCH_OPTIONS = [
  { label: 'Chi nhánh Chợ Mới', value: 'Chợ Mới' },
  { label: 'Chi nhánh Lấp Vò', value: 'Lấp Vò' },
  { label: 'Chi nhánh Lấp Vò 5', value: 'Lấp Vò 5' },
  { label: 'Chi nhánh Mỹ Luông 3', value: 'Mỹ Luông 3' },
  { label: 'Chi nhánh Mỹ Luông 4', value: 'Mỹ Luông 4' },
];

const CATEGORY_OPTIONS = [
  { label: 'Ắc quy / Pin', value: 'Ắc quy / Pin' },
  { label: 'Bộ sạc', value: 'Bộ sạc' },
  { label: 'Lốp / Vành', value: 'Lốp / Vành' },
  { label: 'Phanh / Dây', value: 'Phanh / Dây' },
  { label: 'Động cơ / IC', value: 'Động cơ / IC' },
  { label: 'Đèn / Còi / Khóa', value: 'Đèn / Còi / Khóa' },
  { label: 'Quà tặng', value: 'Quà tặng' },
  { label: 'Phụ kiện', value: 'Phụ kiện' },
  { label: 'Khác', value: 'Khác' },
];

const CATEGORY_COLORS: Record<string, string> = {
  'Ắc quy / Pin': 'blue',
  'Bộ sạc': 'cyan',
  'Lốp / Vành': 'geekblue',
  'Phanh / Dây': 'orange',
  'Động cơ / IC': 'volcano',
  'Đèn / Còi / Khóa': 'gold',
  'Quà tặng': 'magenta',
  'Phụ kiện': 'purple',
  'Khác': 'default',
};

const UNIT_OPTIONS = [
  { label: 'Cái', value: 'Cái' },
  { label: 'Bộ', value: 'Bộ' },
  { label: 'Cặp', value: 'Cặp' },
  { label: 'Bình', value: 'Bình' },
  { label: 'Chiếc', value: 'Chiếc' },
  { label: 'Sợi', value: 'Sợi' },
  { label: 'Hộp', value: 'Hộp' },
];

export interface SparePartItem {
  id: number;
  code?: string | null;
  name: string;
  category: string;
  unit: string;
  branch: string;
  retail_price: number;
  wholesale_price: number;
  cost_price: number;
  stock_qty: number;
  min_stock: number;
  note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SparePartLogItem {
  id: number;
  part_id?: number | null;
  part_code?: string | null;
  part_name: string;
  category?: string | null;
  unit?: string | null;
  branch: string;
  to_branch?: string | null;
  type: 'import' | 'sale_retail' | 'sale_wholesale' | 'adjust' | 'transfer';
  quantity: number;
  unit_price: number;
  total_amount: number;
  customer_id?: number | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  note?: string | null;
  created_by?: string | null;
  created_at: string;
}

interface SparePartAnalyticsData {
  totalSoldQty: number;
  totalRevenue: number;
  retailQty: number;
  retailRevenue: number;
  wholesaleQty: number;
  wholesaleRevenue: number;
  totalImportedQty: number;
  totalTransferredQty?: number;
  lowStockCount: number;
  lowStockItems: SparePartItem[];
  branchSummary: {
    branch: string;
    soldQty: number;
    retailRevenue: number;
    wholesaleRevenue: number;
    totalRevenue: number;
    importedQty: number;
  }[];
  partSummary: {
    partName: string;
    partCode: string;
    category: string;
    unit: string;
    branch: string;
    soldQty: number;
    retailQty: number;
    wholesaleQty: number;
    revenue: number;
  }[];
  transactions: SparePartLogItem[];
}

interface SparePartsManagementProps {
  currentUser: SystemAccount;
}

const formatCurrency = (val?: number | null) => `${Number(val || 0).toLocaleString('vi-VN')} đ`;

const QUICK_QTY_OPTIONS = [1, 2, 3, 5, 10, 20];

interface ExcelSparePartPreviewRow {
  key: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  stock_qty: number;
  retail_price: number;
  wholesale_price: number;
  cost_price: number;
  min_stock: number;
  note: string;
  branch?: string;
}

const stripAccentsLower = (val: string) =>
  val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();

const inferSparePartCategory = (name: string): string => {
  const s = stripAccentsLower(name);
  if (s.includes('acquy') || s.includes('ac quy') || s.includes('binh') || s.includes('pin')) {
    return 'Ắc quy / Pin';
  }
  if (s.includes('sac')) {
    return 'Bộ sạc';
  }
  if (s.includes('ruot') || s.includes('vo xe') || s.includes('lop') || s.includes('vanh')) {
    return 'Lốp / Vành';
  }
  if (s.includes('day thang') || s.includes('phanh') || s.includes('bo thang')) {
    return 'Phanh / Dây';
  }
  if (
    s.includes('ao mua') ||
    s.includes('ly giu nhiet') ||
    s.includes('tui xach') ||
    s.includes('tham') ||
    s.includes('qua')
  ) {
    return 'Quà tặng';
  }
  if (s.includes('den') || s.includes('coi') || s.includes('khoa')) {
    return 'Đèn / Còi / Khóa';
  }
  if (s.includes('dong co') || s.includes('ic ') || s.endsWith(' ic') || s.includes('bac dan')) {
    return 'Động cơ / IC';
  }
  if (
    s.includes('kinh') ||
    s.includes('guong') ||
    s.includes('ro') ||
    s.includes('ghe') ||
    s.includes('tua lung') ||
    s.includes('phu tung')
  ) {
    return 'Phụ kiện';
  }
  return 'Khác';
};

const inferSparePartUnit = (name: string): string => {
  const s = stripAccentsLower(name);
  if (s.includes('theo bo')) return 'Bộ';
  if (s.includes('acquy') || s.includes('ac quy')) return 'Bình';
  if (s.includes('kinh') || s.includes('guong')) return 'Cặp';
  if (s.includes('day')) return 'Sợi';
  return 'Cái';
};

const parseFlexNumber = (raw: unknown): number => {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const cleaned = String(raw ?? '').replace(/[^0-9.-]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
};

const pickExcelCol = (row: Record<string, unknown>, aliases: string[]): unknown => {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const exact = entries.find(([k]) => stripAccentsLower(k) === alias);
    if (exact && String(exact[1] ?? '').trim() !== '') return exact[1];
  }
  for (const alias of aliases) {
    const partial = entries.find(([k]) => stripAccentsLower(k).includes(alias));
    if (partial && String(partial[1] ?? '').trim() !== '') return partial[1];
  }
  return undefined;
};

const normalizeBranchName = (raw?: string | null): string => {
  const s = String(raw || '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower.includes('lấp vò 5') || lower.includes('lap vo 5') || lower.includes('cn5') || lower.includes('cn 5')) {
    return 'Lấp Vò 5';
  }
  if (lower.includes('lấp vò') || lower.includes('lap vo') || lower.includes('cn1') || lower.includes('cn 1')) {
    return 'Lấp Vò';
  }
  if (lower.includes('mỹ luông 4') || lower.includes('my luong 4') || lower.includes('cn4') || lower.includes('cn 4')) {
    return 'Mỹ Luông 4';
  }
  if (lower.includes('mỹ luông') || lower.includes('my luong') || lower.includes('cn3') || lower.includes('cn 3')) {
    return 'Mỹ Luông 3';
  }
  if (lower.includes('chợ mới') || lower.includes('cho moi') || lower.includes('cn2') || lower.includes('cn 2')) {
    return 'Chợ Mới';
  }
  return s;
};

export const SparePartsManagement = ({ currentUser }: SparePartsManagementProps) => {
  const isAdmin = currentUser.role === 'admin';
  const userBranch = normalizeBranchName(currentUser.branch);
  const canOperateOnBranch = (branch?: string | null) =>
    isAdmin || (Boolean(userBranch) && normalizeBranchName(branch) === userBranch);

  const [parts, setParts] = useState<SparePartItem[]>([]);
  const [logs, setLogs] = useState<SparePartLogItem[]>([]);
  const [saleLogsAll, setSaleLogsAll] = useState<SparePartLogItem[]>([]);
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<string>('catalog');
  const [logsLoaded, setLogsLoaded] = useState(false);

  // Sales history filters (Ai đã bán món gì, ngày nào)
  const [salesSellerFilter, setSalesSellerFilter] = useState<string>('all');
  const [salesTypeFilter, setSalesTypeFilter] = useState<'all' | 'sale_retail' | 'sale_wholesale'>('all');
  const [salesDateRange, setSalesDateRange] = useState<[Dayjs | null, Dayjs | null]>([null, null]);
  const [salesSearchText, setSalesSearchText] = useState<string>('');
  const [lastSellerName, setLastSellerName] = useState<string>('');

  // Filters (nhân viên mặc định xem đúng kho chi nhánh mình)
  const [filterBranch, setFilterBranch] = useState<string>(() =>
    !isAdmin && userBranch ? userBranch : 'all'
  );
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [onlyLowStock, setOnlyLowStock] = useState<boolean>(false);
  const [searchText, setSearchText] = useState<string>('');

  // Excel batch import modal
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [excelPreviewRows, setExcelPreviewRows] = useState<ExcelSparePartPreviewRow[]>([]);
  const [excelImportBranch, setExcelImportBranch] = useState<string>(() => userBranch || 'Chợ Mới');
  const [excelImportMode, setExcelImportMode] = useState<'upsert_overwrite' | 'upsert_add' | 'create_only'>(
    'upsert_overwrite'
  );
  const [excelFileName, setExcelFileName] = useState<string>('');

  // Create / Edit modal
  const [isPartModalOpen, setIsPartModalOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<SparePartItem | null>(null);
  const [partForm] = Form.useForm();

  // Import modal (Kế toán nhập kho)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [selectedImportPart, setSelectedImportPart] = useState<SparePartItem | null>(null);
  const [importForm] = Form.useForm();

  // Sell modal (NV xuất bán trừ kho)
  const [isSellModalOpen, setIsSellModalOpen] = useState(false);
  const [selectedSellPart, setSelectedSellPart] = useState<SparePartItem | null>(null);
  const [sellForm] = Form.useForm();

  // Transfer modal (Chuyển kho chi nhánh)
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [selectedTransferPart, setSelectedTransferPart] = useState<SparePartItem | null>(null);
  const [transferForm] = Form.useForm();

  // Sync battery orders modal (Đồng bộ đơn Khách mua Acquy từ trang Khách hàng)
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncDate, setSyncDate] = useState<Dayjs | null>(dayjs());
  const [syncingOrders, setSyncingOrders] = useState(false);

  // Separate Spare Parts Revenue Analytics (Admin / Út)
  const [analyticsMode, setAnalyticsMode] = useState<'day' | 'month'>('month');
  const [analyticsDate, setAnalyticsDate] = useState<Dayjs>(dayjs());
  const [analyticsBranch, setAnalyticsBranch] = useState<string>('all');
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<SparePartAnalyticsData | null>(null);

  const fetchParts = async (
    withLogs = activeSubTab === 'logs' || activeSubTab === 'sales' || logsLoaded
  ) => {
    setLoading(true);
    try {
      const res = await sparePartService.getAll(withLogs);
      if (res.data?.success && res.data.data) {
        setParts(res.data.data.items || []);
        if (Array.isArray(res.data.data.staffNames)) {
          setStaffNames(res.data.data.staffNames);
        }
        if (Array.isArray(res.data.data.logs)) {
          setLogs(res.data.data.logs);
          setSaleLogsAll(res.data.data.saleLogs || []);
          setLogsLoaded(true);
        }
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể tải danh sách phụ tùng!');
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = useCallback(async () => {
    if (!isAdmin) return;
    setAnalyticsLoading(true);
    try {
      const dateStr =
        analyticsMode === 'day' ? analyticsDate.format('YYYY-MM-DD') : analyticsDate.format('YYYY-MM');
      const res = await sparePartService.getAnalytics({
        mode: analyticsMode,
        date: dateStr,
        branch: analyticsBranch,
      });
      if (res.data?.success) {
        setAnalyticsData(res.data.data);
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Không thể tải báo cáo doanh thu phụ tùng!');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [isAdmin, analyticsMode, analyticsDate, analyticsBranch]);

  useEffect(() => {
    fetchParts(false);
  }, []);

  useEffect(() => {
    if (isAdmin && activeSubTab === 'revenue') {
      fetchAnalytics();
    }
  }, [isAdmin, activeSubTab, fetchAnalytics]);

  const branchStats = useMemo(() => {
    const statsMap = new Map<
      string,
      { branch: string; itemCount: number; totalQty: number; lowStockCount: number }
    >();
    BRANCH_OPTIONS.forEach((b) => {
      statsMap.set(b.value, { branch: b.value, itemCount: 0, totalQty: 0, lowStockCount: 0 });
    });

    parts.forEach((p) => {
      const b = normalizeBranchName(p.branch) || p.branch;
      const cur = statsMap.get(b) || { branch: b, itemCount: 0, totalQty: 0, lowStockCount: 0 };
      cur.itemCount += 1;
      cur.totalQty += Number(p.stock_qty) || 0;
      if (Number(p.stock_qty) <= Number(p.min_stock)) {
        cur.lowStockCount += 1;
      }
      statsMap.set(b, cur);
    });

    return Array.from(statsMap.values());
  }, [parts]);

  const branchScopedParts = useMemo(() => {
    if (filterBranch === 'all') return parts;
    return parts.filter((item) => normalizeBranchName(item.branch) === filterBranch);
  }, [parts, filterBranch]);

  const lowStockParts = useMemo(
    () => branchScopedParts.filter((p) => Number(p.stock_qty) <= Number(p.min_stock)),
    [branchScopedParts]
  );

  const totalStockQty = useMemo(
    () => branchScopedParts.reduce((sum, p) => sum + (Number(p.stock_qty) || 0), 0),
    [branchScopedParts]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    branchScopedParts.forEach((p) => {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    });
    return counts;
  }, [branchScopedParts]);

  const filteredParts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return branchScopedParts.filter((item) => {
      if (filterCategory !== 'all' && item.category !== filterCategory) return false;
      if (onlyLowStock && Number(item.stock_qty) > Number(item.min_stock)) return false;
      if (!q) return true;
      return (
        (item.code || '').toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.branch.toLowerCase().includes(q) ||
        (item.note || '').toLowerCase().includes(q)
      );
    });
  }, [branchScopedParts, filterCategory, onlyLowStock, searchText]);

  const staffSuggestions = useMemo(() => {
    const set = new Set<string>(staffNames);
    saleLogsAll.forEach((l) => {
      const seller = (l.created_by || '').trim();
      if (seller) set.add(seller);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [staffNames, saleLogsAll]);

  const filteredSalesLogs = useMemo(() => {
    const q = salesSearchText.trim().toLowerCase();
    const [startD, endD] = salesDateRange;
    const startMs = startD ? startD.startOf('day').valueOf() : null;
    const endMs = endD ? endD.endOf('day').valueOf() : null;

    return saleLogsAll.filter((l) => {
      if (filterBranch !== 'all' && normalizeBranchName(l.branch) !== filterBranch) return false;
      if (salesTypeFilter !== 'all' && l.type !== salesTypeFilter) return false;
      if (salesSellerFilter !== 'all' && (l.created_by || '').trim() !== salesSellerFilter) return false;
      if (startMs !== null || endMs !== null) {
        const t = dayjs(l.created_at).valueOf();
        if (startMs !== null && t < startMs) return false;
        if (endMs !== null && t > endMs) return false;
      }
      if (!q) return true;
      return (
        l.part_name.toLowerCase().includes(q) ||
        (l.part_code || '').toLowerCase().includes(q) ||
        (l.created_by || '').toLowerCase().includes(q) ||
        (l.customer_name || '').toLowerCase().includes(q) ||
        (l.customer_phone || '').toLowerCase().includes(q) ||
        (l.note || '').toLowerCase().includes(q)
      );
    });
  }, [saleLogsAll, filterBranch, salesTypeFilter, salesSellerFilter, salesDateRange, salesSearchText]);

  const filteredSalesSummary = useMemo(() => {
    let totalQty = 0;
    let totalAmount = 0;
    filteredSalesLogs.forEach((l) => {
      totalQty += Number(l.quantity) || 0;
      totalAmount += Number(l.total_amount) || 0;
    });
    return { count: filteredSalesLogs.length, totalQty, totalAmount };
  }, [filteredSalesLogs]);

  const handleOpenCreatePart = () => {
    setEditingPart(null);
    partForm.resetFields();
    partForm.setFieldsValue({
      category: 'Ắc quy / Pin',
      unit: 'Cái',
      branch: filterBranch !== 'all' ? filterBranch : currentUser.branch || 'Chợ Mới',
      retail_price: 0,
      wholesale_price: 0,
      cost_price: 0,
      stock_qty: 0,
      min_stock: 5,
    });
    setIsPartModalOpen(true);
  };

  const handleOpenEditPart = (record: SparePartItem) => {
    setEditingPart(record);
    partForm.setFieldsValue({
      code: record.code || '',
      name: record.name,
      category: record.category,
      unit: record.unit,
      branch: record.branch,
      retail_price: Number(record.retail_price) || 0,
      wholesale_price: Number(record.wholesale_price) || 0,
      cost_price: Number(record.cost_price) || 0,
      stock_qty: Number(record.stock_qty) || 0,
      min_stock: Number(record.min_stock) || 5,
      note: record.note || '',
    });
    setIsPartModalOpen(true);
  };

  const handleSubmitPart = async (values: any) => {
    setSubmitting(true);
    try {
      if (editingPart) {
        const res = await sparePartService.update(editingPart.id, values);
        message.success(res.data?.message || 'Cập nhật phụ tùng thành công!');
      } else {
        const res = await sparePartService.create(values);
        message.success(res.data?.message || 'Đã thêm phụ tùng mới!');
      }
      setIsPartModalOpen(false);
      partForm.resetFields();
      await fetchParts(activeSubTab === 'logs');
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Lưu phụ tùng thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePart = async (record: SparePartItem) => {
    try {
      const res = await sparePartService.delete(record.id);
      message.success(res.data?.message || 'Đã xóa phụ tùng!');
      await fetchParts(activeSubTab === 'logs');
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Xóa phụ tùng thất bại!');
    }
  };

  const handleOpenImportModal = (record: SparePartItem) => {
    setSelectedImportPart(record);
    importForm.resetFields();
    importForm.setFieldsValue({
      quantity: 1,
      unit_price: Number(record.cost_price) || 0,
      note: '',
    });
    setIsImportModalOpen(true);
  };

  const handleSubmitImport = async (values: any) => {
    if (!selectedImportPart) return;
    setSubmitting(true);
    try {
      const res = await sparePartService.importStock(selectedImportPart.id, values);
      message.success(res.data?.message || 'Nhập kho thành công!');
      setIsImportModalOpen(false);
      importForm.resetFields();
      await fetchParts(activeSubTab === 'logs');
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Nhập kho thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSellModal = (record: SparePartItem) => {
    setSelectedSellPart(record);
    sellForm.resetFields();
    sellForm.setFieldsValue({
      sale_type: 'sale_retail',
      quantity: 1,
      unit_price: Number(record.retail_price) || 0,
      seller_name: lastSellerName || undefined,
      customer_name: '',
      customer_phone: '',
      note: '',
    });
    setIsSellModalOpen(true);
  };

  const handleSubmitSell = async (values: any) => {
    if (!selectedSellPart) return;
    setSubmitting(true);
    try {
      const cleanSeller = String(values.seller_name || '').trim();
      if (cleanSeller) setLastSellerName(cleanSeller);
      const res = await sparePartService.sellStock(selectedSellPart.id, {
        ...values,
        seller_name: cleanSeller,
      });
      message.success(res.data?.message || 'Đã xuất bán phụ tùng!');
      setIsSellModalOpen(false);
      sellForm.resetFields();
      await fetchParts(true);
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Xuất bán thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportSalesHistoryExcel = async () => {
    if (filteredSalesLogs.length === 0) {
      message.warning('Không có dữ liệu lịch sử bán hàng để xuất!');
      return;
    }
    const XLSX = await import('xlsx');
    const rows = filteredSalesLogs.map((l, idx) => ({
      STT: idx + 1,
      'Ngày Giờ Bán': dayjs(l.created_at).format('DD/MM/YYYY HH:mm'),
      'Người Bán': sanitizeExcelCell(l.created_by || '---'),
      'Chi Nhánh': sanitizeExcelCell(l.branch),
      'Hình Thức': l.type === 'sale_wholesale' ? 'Bán đại lý' : 'Bán lẻ',
      'Món Đã Bán': sanitizeExcelCell(l.part_name),
      'ĐVT': sanitizeExcelCell(l.unit || ''),
      'Số Lượng': Number(l.quantity) || 0,
      'Đơn Giá (VNĐ)': Number(l.unit_price) || 0,
      'Thành Tiền (VNĐ)': Number(l.total_amount) || 0,
      'Khách Hàng': sanitizeExcelCell(l.customer_name || ''),
      'SĐT': sanitizeExcelCell(l.customer_phone || ''),
      'Ghi Chú': sanitizeExcelCell(l.note || ''),
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 22 },
      { wch: 14 },
      { wch: 12 },
      { wch: 28 },
      { wch: 8 },
      { wch: 10 },
      { wch: 15 },
      { wch: 16 },
      { wch: 20 },
      { wch: 14 },
      { wch: 26 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'LichSuBan_PhuTung');
    XLSX.writeFile(wb, `Lich_Su_Ban_Phu_Tung_${dayjs().format('DDMMYYYY_HHmm')}.xlsx`);
    message.success('Đã xuất file Excel Lịch sử bán phụ tùng!');
  };

  const handleOpenTransferModal = (record: SparePartItem) => {
    setSelectedTransferPart(record);
    transferForm.resetFields();
    const firstTarget = BRANCH_OPTIONS.find(
      (b) => normalizeBranchName(b.value) !== normalizeBranchName(record.branch)
    )?.value;
    transferForm.setFieldsValue({
      to_branch: firstTarget,
      quantity: 1,
      note: '',
    });
    setIsTransferModalOpen(true);
  };

  const handleSubmitTransfer = async (values: any) => {
    if (!selectedTransferPart) return;
    setSubmitting(true);
    try {
      const res = await sparePartService.transferStock(selectedTransferPart.id, values);
      message.success(res.data?.message || 'Chuyển kho phụ tùng thành công!');
      setIsTransferModalOpen(false);
      transferForm.resetFields();
      await fetchParts(activeSubTab === 'logs');
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Chuyển kho thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncCustomerOrders = async () => {
    setSyncingOrders(true);
    try {
      const fromDateStr = syncDate ? syncDate.format('YYYY-MM-DD') : undefined;
      const res = await sparePartService.syncCustomerOrders(fromDateStr);
      const data = res.data;
      if (data?.syncedCount > 0) {
        message.success(data.message || `Đã đồng bộ trừ kho ${data.syncedCount} đơn acquy!`);
      } else {
        message.info(data?.message || 'Không có đơn acquy mới nào cần đồng bộ thêm.');
      }
      if (data?.unmatchedCount > 0 || data?.insufficientCount > 0) {
        message.warning(
          `Lưu ý: ${data.unmatchedCount || 0} đơn chưa khớp tên bình, ${data.insufficientCount || 0} đơn không đủ tồn kho.`,
          6
        );
      }
      setIsSyncModalOpen(false);
      await fetchParts(activeSubTab === 'logs');
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Đồng bộ đơn acquy thất bại!');
    } finally {
      setSyncingOrders(false);
    }
  };

  const handleDownloadSampleExcel = async () => {
    const XLSX = await import('xlsx');
    const sampleRows = [
      {
        STT: 1,
        'Tên Phụ Tùng': 'Acquy Yadea',
        'Thông Số': '60V22AH',
        'Màu Sắc': '',
        ĐVT: 'Bình',
        'SL Tồn': 15,
        'Giá Bán Lẻ': 0,
        'Giá Đại Lý': 0,
        'Danh Mục': 'Ắc quy / Pin',
        'Ghi chú': 'Mẫu file giống bảng kiểm kê cửa hàng',
      },
      {
        STT: 2,
        'Tên Phụ Tùng': 'Tựa lưng I8',
        'Thông Số': '',
        'Màu Sắc': 'Nâu',
        ĐVT: 'Cái',
        'SL Tồn': 1,
        'Giá Bán Lẻ': 0,
        'Giá Đại Lý': 0,
        'Danh Mục': 'Phụ kiện',
        'Ghi chú': '',
      },
    ];
    const sheet = XLSX.utils.json_to_sheet(sampleRows);
    sheet['!cols'] = [
      { wch: 6 },
      { wch: 24 },
      { wch: 14 },
      { wch: 12 },
      { wch: 8 },
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
      { wch: 30 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Ton kho');
    XLSX.writeFile(wb, 'Mau_Nhap_Nhanh_Phu_Tung_Qua_Tang.xlsx');
    message.success('Đã tải file mẫu Excel! Bạn cũng có thể upload thẳng file BẢNG TỒN KHO hiện có.');
  };

  const handleExcelFileSelect = async (file: File) => {
    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = wb.SheetNames[0];
      if (!firstSheetName) {
        message.error('File Excel không có sheet dữ liệu!');
        return Upload.LIST_IGNORE;
      }
      const ws = wb.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

      if (rawRows.length === 0) {
        message.warning('File Excel không có dòng dữ liệu nào!');
        return Upload.LIST_IGNORE;
      }

      const detectedBranchFromFile = normalizeBranchName(file.name);
      const isValidBranch = BRANCH_OPTIONS.some((b) => b.value === detectedBranchFromFile);
      const defaultBranch = isValidBranch
        ? detectedBranchFromFile
        : filterBranch !== 'all'
          ? filterBranch
          : userBranch || 'Chợ Mới';

      const parsed: ExcelSparePartPreviewRow[] = [];
      rawRows.forEach((row, idx) => {
        const baseName = String(
          pickExcelCol(row, ['ten phu tung', 'ten hang', 'mat hang', 'ten sp', 'ten']) ?? ''
        ).trim();
        if (!baseName) return;

        const spec = String(pickExcelCol(row, ['thong so', 'quy cach', 'dung luong', 'size']) ?? '').trim();
        const color = String(pickExcelCol(row, ['mau sac', 'mau']) ?? '').trim();

        let fullName = baseName;
        if (spec && !stripAccentsLower(fullName).includes(stripAccentsLower(spec))) {
          fullName = `${fullName} ${spec}`;
        }
        if (color && !stripAccentsLower(fullName).includes(stripAccentsLower(color))) {
          fullName = `${fullName} - ${color}`;
        }
        fullName = fullName.replace(/\s+/g, ' ').trim();

        const rawUnit = String(pickExcelCol(row, ['dvt', 'don vi tinh', 'don vi']) ?? '').trim();
        const rawCategory = String(pickExcelCol(row, ['danh muc', 'nhom hang', 'loai']) ?? '').trim();
        const rawCode = String(pickExcelCol(row, ['ma phu tung', 'ma pt', 'ma hang', 'code']) ?? '').trim();
        const rawNote = String(pickExcelCol(row, ['ghi chu', 'note']) ?? '').trim();
        const rawRowBranch = String(pickExcelCol(row, ['chi nhanh', 'branch']) ?? '').trim();

        const slTonRaw = pickExcelCol(row, ['sl ton', 'ton kho', 'ton cuoi', 'so luong ton']);
        const slKhoRaw = pickExcelCol(row, ['sl kho', 'ton dau']);
        const slNhapRaw = pickExcelCol(row, ['sl nhap', 'nhap']);
        const slXuatRaw = pickExcelCol(row, ['sl xuat', 'xuat']);

        let stockQty = 0;
        if (slTonRaw !== undefined && String(slTonRaw).trim() !== '') {
          stockQty = parseFlexNumber(slTonRaw);
        } else {
          const kho = parseFlexNumber(slKhoRaw);
          const nhap = parseFlexNumber(slNhapRaw);
          const xuat = parseFlexNumber(slXuatRaw);
          stockQty = Math.max(0, kho + nhap - xuat);
        }

        const retailPrice = parseFlexNumber(pickExcelCol(row, ['gia ban le', 'gia le', 'retail']));
        const wholesalePrice = parseFlexNumber(pickExcelCol(row, ['gia dai ly', 'gia si', 'wholesale']));
        const costPrice = parseFlexNumber(pickExcelCol(row, ['gia nhap', 'gia von', 'cost']));
        const minStockRaw = pickExcelCol(row, ['muc bao dong', 'bao dong', 'toi thieu', 'min']);
        const minStock = minStockRaw !== undefined ? parseFlexNumber(minStockRaw) : 5;

        parsed.push({
          key: `${idx}_${fullName}`,
          code: rawCode,
          name: fullName,
          category: rawCategory || inferSparePartCategory(fullName),
          unit: rawUnit || inferSparePartUnit(fullName),
          stock_qty: stockQty,
          retail_price: retailPrice,
          wholesale_price: wholesalePrice,
          cost_price: costPrice,
          min_stock: minStock,
          note: rawNote,
          branch: rawRowBranch ? normalizeBranchName(rawRowBranch) : undefined,
        });
      });

      if (parsed.length === 0) {
        message.warning('Không đọc được dòng phụ tùng hợp lệ nào từ file Excel!');
        return Upload.LIST_IGNORE;
      }

      setExcelFileName(file.name);
      setExcelImportBranch(defaultBranch);
      setExcelPreviewRows(parsed);
      setIsExcelImportOpen(true);
    } catch (err) {
      console.error('Excel read error:', err);
      message.error('Không thể đọc file Excel! Hãy kiểm tra định dạng .xlsx / .xls.');
    }
    return Upload.LIST_IGNORE;
  };

  const handleConfirmExcelImport = async () => {
    if (excelPreviewRows.length === 0) return;
    setSubmitting(true);
    try {
      const payloadItems = excelPreviewRows.map((r) => ({
        code: r.code || null,
        name: r.name,
        category: r.category || 'Khác',
        unit: r.unit || 'Cái',
        branch: r.branch || excelImportBranch,
        retail_price: r.retail_price || 0,
        wholesale_price: r.wholesale_price || 0,
        cost_price: r.cost_price || 0,
        stock_qty: r.stock_qty || 0,
        min_stock: r.min_stock ?? 5,
        note: r.note || null,
      }));

      const res = await sparePartService.batchImport({
        branch: excelImportBranch,
        mode: excelImportMode,
        items: payloadItems,
      });
      message.success(res.data?.message || `Đã nhập ${payloadItems.length} mặt hàng vào kho ${excelImportBranch}!`, 5);
      setIsExcelImportOpen(false);
      setExcelPreviewRows([]);
      setFilterBranch(excelImportBranch);
      await fetchParts(activeSubTab === 'logs');
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Nhập hàng loạt từ Excel thất bại!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportPriceStockExcel = async () => {
    if (filteredParts.length === 0) {
      message.warning('Không có dữ liệu phụ tùng để xuất!');
      return;
    }
    const XLSX = await import('xlsx');
    const rows = filteredParts.map((item, idx) => {
      const qty = Number(item.stock_qty) || 0;
      const min = Number(item.min_stock) || 0;
      const statusText = qty <= 0 ? 'HẾT HÀNG' : qty <= min ? 'CẦN NHẬP HÀNG' : 'Còn hàng';
      return {
        'STT': idx + 1,
        'Mã Phụ Tùng': sanitizeExcelCell(item.code || '---'),
        'Tên Phụ Tùng': sanitizeExcelCell(item.name),
        'Danh Mục': sanitizeExcelCell(item.category),
        'Đơn Vị': sanitizeExcelCell(item.unit),
        'Chi Nhánh': sanitizeExcelCell(item.branch),
        'Giá Bán Lẻ (VNĐ)': Number(item.retail_price) || 0,
        'Giá Đại Lý (VNĐ)': Number(item.wholesale_price) || 0,
        'Tồn Kho': qty,
        'Mức Báo Động': min,
        'Trạng Thái Kho': statusText,
        'Ghi Chú': sanitizeExcelCell(item.note || ''),
      };
    });

    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 28 },
      { wch: 16 },
      { wch: 10 },
      { wch: 16 },
      { wch: 18 },
      { wch: 18 },
      { wch: 12 },
      { wch: 14 },
      { wch: 18 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'BangGia_TonKho_PhuTung');
    XLSX.writeFile(wb, `Bang_Gia_Phu_Tung_${dayjs().format('DDMMYYYY_HHmm')}.xlsx`);
    message.success('Đã xuất bảng giá & tồn kho phụ tùng!');
  };

  const renderStockTag = (record: SparePartItem) => {
    const qty = Number(record.stock_qty) || 0;
    const min = Number(record.min_stock) || 0;
    if (qty <= 0) {
      return (
        <Tag color="red" icon={<WarningOutlined />} style={{ fontWeight: 700 }}>
          Hết hàng (0 {record.unit})
        </Tag>
      );
    }
    if (qty <= min) {
      return (
        <Tag color="orange" icon={<AlertOutlined />} style={{ fontWeight: 700 }}>
          Cần nhập ({qty} {record.unit})
        </Tag>
      );
    }
    return (
      <Tag color="green" style={{ fontWeight: 600 }}>
        Còn {qty} {record.unit}
      </Tag>
    );
  };

  const getLogTypeTag = (type: SparePartLogItem['type']) => {
    switch (type) {
      case 'import':
        return <Tag color="green">📥 Nhập kho</Tag>;
      case 'sale_retail':
        return <Tag color="blue">🛒 Bán lẻ</Tag>;
      case 'sale_wholesale':
        return <Tag color="purple">🏪 Bán đại lý</Tag>;
      case 'adjust':
        return <Tag color="orange">⚙️ Điều chỉnh</Tag>;
      case 'transfer':
        return <Tag color="geekblue">🔄 Chuyển kho</Tag>;
      default:
        return <Tag>{type}</Tag>;
    }
  };

  return (
    <div style={{ paddingTop: 4 }}>
      {/* BỘ CHỌN CHI NHÁNH RÕ RÀNG: CHI NHÁNH NÀO RA CHI NHÁNH NẤY */}
      <Card
        size="small"
        style={{
          marginBottom: 14,
          borderRadius: 10,
          background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%)',
          borderColor: '#bfdbfe',
        }}
        styles={{ body: { padding: '12px 14px' } }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <Space size={8}>
            <ShopOutlined style={{ color: '#1d4ed8', fontSize: 16 }} />
            <Text strong style={{ color: '#1e3a8a', fontSize: 14 }}>
              Chọn Kho Chi Nhánh (Chi nhánh nào ra chi nhánh nấy)
            </Text>
          </Space>
          {!isAdmin && userBranch && (
            <Tag color="blue" style={{ margin: 0 }}>
              Kho bạn phụ trách xuất/chuyển: <strong>{userBranch}</strong> (xem được giá các kho khác)
            </Tag>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button
            type={filterBranch === 'all' ? 'primary' : 'default'}
            onClick={() => {
              setFilterBranch('all');
              setOnlyLowStock(false);
            }}
            style={{
              borderRadius: 8,
              fontWeight: 600,
              height: 'auto',
              padding: '6px 12px',
            }}
          >
            🌐 Tất cả ({parts.length})
          </Button>

          {branchStats.map((st) => {
            const isSelected = filterBranch === st.branch;
            const isOwnBranch = !isAdmin && userBranch === st.branch;
            return (
              <Badge key={st.branch} count={st.lowStockCount > 0 ? st.lowStockCount : 0} size="small" offset={[-4, 2]}>
                <Button
                  type={isSelected ? 'primary' : 'default'}
                  onClick={() => {
                    setFilterBranch(st.branch);
                    setOnlyLowStock(false);
                  }}
                  style={{
                    borderRadius: 8,
                    height: 'auto',
                    padding: '6px 12px',
                    borderColor: isSelected ? '#1677ff' : isOwnBranch ? '#91caff' : undefined,
                    backgroundColor: !isSelected && isOwnBranch ? '#f0f7ff' : undefined,
                  }}
                >
                  <Space size={6}>
                    <span style={{ fontWeight: 600 }}>🏪 {st.branch}</span>
                    <Tag
                      color={isSelected ? 'geekblue' : 'default'}
                      style={{ margin: 0, fontWeight: 600, borderRadius: 10 }}
                    >
                      {st.itemCount} món • {st.totalQty} tồn
                    </Tag>
                    {isOwnBranch && (
                      <Tag color="green" style={{ margin: 0, fontSize: 10 }}>
                        Kho của bạn
                      </Tag>
                    )}
                  </Space>
                </Button>
              </Badge>
            );
          })}
        </div>
      </Card>

      <Row gutter={[14, 14]} style={{ marginBottom: 14 }}>
        <Col xs={24} sm={8}>
          <Card bordered style={{ borderRadius: 10, backgroundColor: '#f0f9ff', borderColor: '#bae6fd' }}>
            <Statistic
              title={
                <span style={{ color: '#0369a1', fontWeight: 600 }}>
                  Mặt Hàng ({filterBranch === 'all' ? 'Toàn hệ thống' : filterBranch})
                </span>
              }
              value={branchScopedParts.length}
              suffix="mặt hàng"
              prefix={<ToolOutlined style={{ color: '#0284c7' }} />}
              valueStyle={{ color: '#0284c7', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered style={{ borderRadius: 10, backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
            <Statistic
              title={
                <span style={{ color: '#15803d', fontWeight: 600 }}>
                  Tổng Tồn Kho ({filterBranch === 'all' ? 'Toàn hệ thống' : filterBranch})
                </span>
              }
              value={totalStockQty}
              suffix="đơn vị"
              prefix={<InboxOutlined style={{ color: '#16a34a' }} />}
              valueStyle={{ color: '#16a34a', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card
            bordered
            style={{
              borderRadius: 10,
              backgroundColor: lowStockParts.length > 0 ? '#fef2f2' : '#fafafa',
              borderColor: lowStockParts.length > 0 ? '#fecaca' : '#e5e7eb',
              cursor: 'pointer',
            }}
            onClick={() => {
              setActiveSubTab('catalog');
              setOnlyLowStock((prev) => !prev);
            }}
          >
            <Statistic
              title={
                <span style={{ color: lowStockParts.length > 0 ? '#b91c1c' : '#595959', fontWeight: 600 }}>
                  Cần Nhập Hàng ({filterBranch === 'all' ? 'Toàn hệ thống' : filterBranch})
                </span>
              }
              value={lowStockParts.length}
              suffix="mặt hàng"
              prefix={<AlertOutlined style={{ color: lowStockParts.length > 0 ? '#dc2626' : '#8c8c8c' }} />}
              valueStyle={{ color: lowStockParts.length > 0 ? '#dc2626' : '#595959', fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      {lowStockParts.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 14, borderRadius: 10 }}
          message={
            <span>
              {filterBranch === 'all' ? 'Toàn hệ thống' : `Chi nhánh ${filterBranch}`} có{' '}
              <strong>{lowStockParts.length}</strong> mặt hàng sắp hết hoặc hết hàng:{' '}
              <Text strong type="danger">
                {lowStockParts
                  .slice(0, 4)
                  .map((p) =>
                    filterBranch === 'all'
                      ? `${p.name} (${p.branch}: ${p.stock_qty})`
                      : `${p.name} (${p.stock_qty})`
                  )
                  .join(', ')}
                {lowStockParts.length > 4 ? ` và ${lowStockParts.length - 4} món khác...` : ''}
              </Text>
            </span>
          }
          action={
            <Button
              size="small"
              danger
              onClick={() => {
                setActiveSubTab('catalog');
                setOnlyLowStock((prev) => !prev);
              }}
            >
              {onlyLowStock ? 'Hiện tất cả' : 'Lọc hàng cần nhập'}
            </Button>
          }
        />
      )}

      <Tabs
        type="card"
        activeKey={activeSubTab}
        onChange={(key) => {
          setActiveSubTab(key);
          if ((key === 'logs' || key === 'sales') && !logsLoaded) {
            fetchParts(true);
          }
        }}
        items={[
          {
            key: 'catalog',
            label: (
              <span>
                <ToolOutlined /> Bảng Giá &amp; Tồn Kho ({filteredParts.length})
              </span>
            ),
            children: (
              <Card size="small" style={{ borderRadius: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <Space wrap>
                    <Input
                      placeholder="Tìm tên phụ tùng, quà tặng, mã, ghi chú..."
                      prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      style={{ width: 260 }}
                      allowClear
                    />

                    <Badge count={lowStockParts.length} size="small" offset={[-4, 4]}>
                      <Button
                        danger={onlyLowStock}
                        type={onlyLowStock ? 'primary' : 'default'}
                        icon={<AlertOutlined />}
                        onClick={() => setOnlyLowStock((prev) => !prev)}
                      >
                        Sắp hết / Hết
                      </Button>
                    </Badge>

                    <Button
                      icon={<ReloadOutlined />}
                      onClick={() => fetchParts(activeSubTab === 'logs')}
                      loading={loading}
                    >
                      Tải lại
                    </Button>
                  </Space>

                  <Space wrap>
                    <Button
                      icon={<SyncOutlined />}
                      style={{ borderColor: '#722ed1', color: '#722ed1' }}
                      onClick={() => setIsSyncModalOpen(true)}
                    >
                      Đồng bộ đơn Acquy
                    </Button>

                    <Button
                      icon={<FileExcelOutlined />}
                      style={{ borderColor: '#217346', color: '#217346' }}
                      onClick={handleExportPriceStockExcel}
                    >
                      Xuất Excel
                    </Button>

                    {isAdmin && (
                      <>
                        <Button icon={<DownloadOutlined />} onClick={handleDownloadSampleExcel}>
                          Mẫu Excel
                        </Button>

                        <Upload beforeUpload={handleExcelFileSelect} showUploadList={false} accept=".xlsx,.xls">
                          <Button
                            type="primary"
                            style={{ backgroundColor: '#08979c', borderColor: '#08979c' }}
                            icon={<UploadOutlined />}
                          >
                            Nhập Nhanh Excel
                          </Button>
                        </Upload>

                        <Button
                          type="primary"
                          icon={<PlusOutlined />}
                          onClick={handleOpenCreatePart}
                        >
                          Thêm Mới
                        </Button>
                      </>
                    )}
                  </Space>
                </div>

                {/* Bộ lọc nhanh theo danh mục (Phụ tùng / Acquy / Sạc / Quà tặng) */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  <Tag.CheckableTag
                    checked={filterCategory === 'all'}
                    onChange={() => setFilterCategory('all')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 16,
                      border: '1px solid #d9d9d9',
                      fontWeight: filterCategory === 'all' ? 600 : 400,
                    }}
                  >
                    Tất cả danh mục ({branchScopedParts.length})
                  </Tag.CheckableTag>
                  {CATEGORY_OPTIONS.map((cat) => {
                    const cnt = categoryCounts.get(cat.value) || 0;
                    if (cnt === 0 && filterCategory !== cat.value) return null;
                    const active = filterCategory === cat.value;
                    return (
                      <Tag.CheckableTag
                        key={cat.value}
                        checked={active}
                        onChange={() => setFilterCategory(active ? 'all' : cat.value)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 16,
                          border: active ? '1px solid #1677ff' : '1px solid #e5e7eb',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        {cat.label} ({cnt})
                      </Tag.CheckableTag>
                    );
                  })}
                </div>

                <Table<SparePartItem>
                  dataSource={filteredParts}
                  rowKey="id"
                  loading={loading}
                  pagination={{ pageSize: 15, showSizeChanger: true, pageSizeOptions: ['15', '30', '50', '100'] }}
                  scroll={{ x: 1120 }}
                  size="small"
                  rowClassName={(record) => {
                    const qty = Number(record.stock_qty) || 0;
                    const min = Number(record.min_stock) || 0;
                    if (qty <= 0) return 'spare-row-out';
                    if (qty <= min) return 'spare-row-low';
                    return '';
                  }}
                  columns={[
                    {
                      title: 'STT',
                      key: 'stt',
                      width: 55,
                      align: 'center',
                      render: (_, __, idx) => <Text type="secondary">{idx + 1}</Text>,
                    },
                    {
                      title: 'TÊN PHỤ TÙNG / QUÀ TẶNG',
                      dataIndex: 'name',
                      key: 'name',
                      width: 270,
                      render: (name, record) => (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14, color: '#111827' }}>{name}</strong>
                            {record.code && (
                              <Text code style={{ fontSize: 11 }}>
                                {record.code}
                              </Text>
                            )}
                          </div>
                          <Space size={4} wrap style={{ marginTop: 3 }}>
                            <Tag
                              color={CATEGORY_COLORS[record.category] || 'default'}
                              style={{ margin: 0, fontSize: 11 }}
                            >
                              {record.category}
                            </Tag>
                            <Tag style={{ margin: 0, fontSize: 11 }}>ĐVT: {record.unit}</Tag>
                          </Space>
                          {record.note && (
                            <div style={{ fontSize: 11, color: '#b45309', marginTop: 3 }}>
                              📝 {record.note}
                            </div>
                          )}
                        </div>
                      ),
                    },
                    ...(filterBranch === 'all'
                      ? [
                          {
                            title: 'CHI NHÁNH',
                            dataIndex: 'branch',
                            key: 'branch',
                            width: 120,
                            render: (b: string) => (
                              <Tag color="blue" style={{ fontWeight: 600 }}>
                                {b}
                              </Tag>
                            ),
                          },
                        ]
                      : []),
                    {
                      title: 'GIÁ BÁN LẺ',
                      dataIndex: 'retail_price',
                      key: 'retail_price',
                      align: 'right',
                      width: 125,
                      render: (v) =>
                        Number(v) > 0 ? (
                          <Text strong style={{ color: '#15803d', fontSize: 13 }}>
                            {formatCurrency(v)}
                          </Text>
                        ) : (
                          <Text type="secondary" italic style={{ fontSize: 12 }}>
                            Chưa đặt giá
                          </Text>
                        ),
                    },
                    {
                      title: 'GIÁ ĐẠI LÝ',
                      dataIndex: 'wholesale_price',
                      key: 'wholesale_price',
                      align: 'right',
                      width: 125,
                      render: (v) =>
                        Number(v) > 0 ? (
                          <Text strong style={{ color: '#7e22ce', fontSize: 13 }}>
                            {formatCurrency(v)}
                          </Text>
                        ) : (
                          <Text type="secondary" italic style={{ fontSize: 12 }}>
                            Chưa đặt giá
                          </Text>
                        ),
                    },
                    {
                      title: 'TỒN KHO',
                      key: 'stock',
                      width: 155,
                      align: 'center',
                      render: (_, record) => (
                        <Space direction="vertical" size={2}>
                          {renderStockTag(record)}
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            Báo động: ≤ {record.min_stock} {record.unit}
                          </Text>
                        </Space>
                      ),
                    },
                    {
                      title: 'THAO TÁC',
                      key: 'actions',
                      width: isAdmin ? 345 : 195,
                      align: 'center',
                      render: (_, record) => {
                        const allowedBranch = canOperateOnBranch(record.branch);
                        const outOfStock = Number(record.stock_qty) <= 0;
                        const disabledReason = !allowedBranch
                          ? `Bạn thuộc chi nhánh ${userBranch || currentUser.branch}, chỉ được xuất/chuyển kho tại chi nhánh của mình`
                          : outOfStock
                            ? 'Đã hết tồn kho'
                            : '';

                        return (
                          <Space size={4} wrap={false}>
                            <Tooltip title={disabledReason || 'Xuất bán trừ kho'}>
                              <Button
                                type="primary"
                                size="small"
                                icon={<ShoppingCartOutlined />}
                                disabled={!allowedBranch || outOfStock}
                                onClick={() => handleOpenSellModal(record)}
                              >
                                Bán
                              </Button>
                            </Tooltip>

                            <Tooltip title={disabledReason || 'Chuyển hàng sang chi nhánh khác'}>
                              <Button
                                size="small"
                                style={
                                  allowedBranch && !outOfStock
                                    ? { borderColor: '#1677ff', color: '#1677ff' }
                                    : undefined
                                }
                                icon={<SwapOutlined />}
                                disabled={!allowedBranch || outOfStock}
                                onClick={() => handleOpenTransferModal(record)}
                              >
                                Chuyển
                              </Button>
                            </Tooltip>

                            {isAdmin && (
                              <>
                                <Tooltip title="Nhập thêm vào kho">
                                  <Button
                                    size="small"
                                    style={{ borderColor: '#52c41a', color: '#389e0d' }}
                                    icon={<InboxOutlined />}
                                    onClick={() => handleOpenImportModal(record)}
                                  >
                                    Nhập
                                  </Button>
                                </Tooltip>
                                <Tooltip title="Sửa tên / giá / tồn">
                                  <Button
                                    type="link"
                                    size="small"
                                    icon={<EditOutlined />}
                                    onClick={() => handleOpenEditPart(record)}
                                  />
                                </Tooltip>
                                <Popconfirm
                                  title="Xóa phụ tùng"
                                  description={`Bạn có chắc chắn muốn xóa [${record.name}]?`}
                                  onConfirm={() => handleDeletePart(record)}
                                  okText="Xóa"
                                  cancelText="Hủy"
                                  okButtonProps={{ danger: true }}
                                >
                                  <Button type="link" size="small" danger icon={<DeleteOutlined />} />
                                </Popconfirm>
                              </>
                            )}
                          </Space>
                        );
                      },
                    },
                  ]}
                />
                <style>{`
                  .spare-row-out td { background-color: #fff1f2 !important; }
                  .spare-row-low td { background-color: #fffbeb !important; }
                `}</style>
              </Card>
            ),
          },
          {
            key: 'sales',
            label: (
              <span>
                <ShoppingCartOutlined /> Lịch Sử Bán (Ai Bán - Ngày Nào)
                {logsLoaded ? ` (${filteredSalesLogs.length})` : ''}
              </span>
            ),
            children: (
              <Card size="small" style={{ borderRadius: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <Space wrap>
                    <Select
                      value={salesSellerFilter}
                      onChange={setSalesSellerFilter}
                      style={{ width: 205 }}
                      showSearch
                      optionFilterProp="label"
                      options={[
                        { label: '👤 Tất cả người bán', value: 'all' },
                        ...staffSuggestions.map((s) => ({ label: `👤 ${s}`, value: s })),
                      ]}
                    />

                    <Select
                      value={salesTypeFilter}
                      onChange={setSalesTypeFilter}
                      style={{ width: 150 }}
                      options={[
                        { label: 'Tất cả hình thức', value: 'all' },
                        { label: '🛒 Bán lẻ', value: 'sale_retail' },
                        { label: '🏪 Bán đại lý', value: 'sale_wholesale' },
                      ]}
                    />

                    <DatePicker.RangePicker
                      value={salesDateRange}
                      onChange={(vals) => setSalesDateRange(vals ? [vals[0], vals[1]] : [null, null])}
                      format="DD/MM/YYYY"
                      placeholder={['Từ ngày', 'Đến ngày']}
                    />

                    <Space size={4}>
                      <Button
                        size="small"
                        onClick={() => setSalesDateRange([dayjs(), dayjs()])}
                      >
                        Hôm nay
                      </Button>
                      <Button
                        size="small"
                        onClick={() => setSalesDateRange([dayjs().startOf('month'), dayjs().endOf('month')])}
                      >
                        Tháng này
                      </Button>
                      {(salesDateRange[0] || salesDateRange[1]) && (
                        <Button size="small" type="link" onClick={() => setSalesDateRange([null, null])}>
                          Tất cả ngày
                        </Button>
                      )}
                    </Space>

                    <Input
                      placeholder="Tìm món đã bán, người bán, khách..."
                      prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                      value={salesSearchText}
                      onChange={(e) => setSalesSearchText(e.target.value)}
                      style={{ width: 230 }}
                      allowClear
                    />
                  </Space>

                  <Space wrap>
                    <Button
                      icon={<FileExcelOutlined />}
                      style={{ borderColor: '#217346', color: '#217346' }}
                      onClick={handleExportSalesHistoryExcel}
                    >
                      Xuất Excel Bán Hàng
                    </Button>
                    <Button icon={<ReloadOutlined />} onClick={() => fetchParts(true)} loading={loading}>
                      Tải lại
                    </Button>
                  </Space>
                </div>

                <Row gutter={[12, 12]} style={{ marginBottom: 14 }}>
                  <Col xs={24} sm={8}>
                    <Card size="small" style={{ backgroundColor: '#f0f9ff', borderColor: '#bae6fd', borderRadius: 8 }}>
                      <Statistic
                        title={<span style={{ fontSize: 12, color: '#0369a1' }}>Số Phiếu Bán (Đang Lọc)</span>}
                        value={filteredSalesSummary.count}
                        suffix="phiếu"
                        valueStyle={{ fontSize: 18, fontWeight: 700, color: '#0284c7' }}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card size="small" style={{ backgroundColor: '#faf5ff', borderColor: '#e9d5ff', borderRadius: 8 }}>
                      <Statistic
                        title={<span style={{ fontSize: 12, color: '#6b21a8' }}>Tổng Số Lượng Đã Bán</span>}
                        value={filteredSalesSummary.totalQty}
                        suffix="món"
                        valueStyle={{ fontSize: 18, fontWeight: 700, color: '#7e22ce' }}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card size="small" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', borderRadius: 8 }}>
                      <Statistic
                        title={<span style={{ fontSize: 12, color: '#15803d' }}>Tổng Tiền Bán Hàng</span>}
                        value={filteredSalesSummary.totalAmount}
                        formatter={(v) => formatCurrency(Number(v))}
                        valueStyle={{ fontSize: 18, fontWeight: 700, color: '#16a34a' }}
                      />
                    </Card>
                  </Col>
                </Row>

                <Table<SparePartLogItem>
                  dataSource={filteredSalesLogs}
                  rowKey="id"
                  loading={loading}
                  pagination={{ pageSize: 15, showSizeChanger: true, pageSizeOptions: ['15', '30', '50'] }}
                  scroll={{ x: 1050 }}
                  size="small"
                  columns={[
                    {
                      title: 'NGÀY BÁN',
                      dataIndex: 'created_at',
                      width: 135,
                      render: (d) => (
                        <div>
                          <strong>{dayjs(d).format('DD/MM/YYYY')}</strong>
                          <div style={{ fontSize: 11, color: '#8c8c8c' }}>{dayjs(d).format('HH:mm')}</div>
                        </div>
                      ),
                    },
                    {
                      title: 'NGƯỜI ĐÃ BÁN',
                      dataIndex: 'created_by',
                      width: 175,
                      render: (seller) => (
                        <Tag icon={<UserOutlined />} color="gold" style={{ fontWeight: 600, fontSize: 12 }}>
                          {seller || 'Chưa rõ'}
                        </Tag>
                      ),
                    },
                    {
                      title: 'MÓN ĐÃ BÁN',
                      key: 'part',
                      width: 240,
                      render: (_, r) => (
                        <div>
                          <strong>{r.part_name}</strong>
                          <div style={{ marginTop: 2 }}>
                            {getLogTypeTag(r.type)}
                            {r.part_code && (
                              <Text code style={{ fontSize: 11 }}>
                                {r.part_code}
                              </Text>
                            )}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: 'CHI NHÁNH',
                      dataIndex: 'branch',
                      width: 115,
                      render: (b) => <Tag color="blue">{b}</Tag>,
                    },
                    {
                      title: 'SL BÁN',
                      dataIndex: 'quantity',
                      align: 'center',
                      width: 90,
                      render: (q, r) => (
                        <Tag color="geekblue" style={{ fontWeight: 700 }}>
                          {q} {r.unit || ''}
                        </Tag>
                      ),
                    },
                    {
                      title: 'THÀNH TIỀN',
                      dataIndex: 'total_amount',
                      align: 'right',
                      width: 140,
                      render: (v, r) => (
                        <div>
                          <Text strong style={{ color: '#15803d' }}>
                            {formatCurrency(v)}
                          </Text>
                          <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                            ĐG: {formatCurrency(r.unit_price)}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: 'KHÁCH HÀNG / GHI CHÚ',
                      key: 'note',
                      render: (_, r) => (
                        <div style={{ fontSize: 12 }}>
                          {r.customer_name && (
                            <div>
                              <strong>{r.customer_name}</strong> {r.customer_phone ? `(${r.customer_phone})` : ''}
                            </div>
                          )}
                          <span style={{ color: '#595959' }}>{r.note || '---'}</span>
                        </div>
                      ),
                    },
                  ]}
                />
              </Card>
            ),
          },
          {
            key: 'logs',
            label: (
              <span>
                <HistoryOutlined /> Tất Cả Lịch Sử Kho ({logs.length})
              </span>
            ),
            children: (
              <Card
                size="small"
                style={{ borderRadius: 8 }}
                extra={
                  <Button icon={<ReloadOutlined />} onClick={() => fetchParts(true)} loading={loading}>
                    Tải lại
                  </Button>
                }
              >
                <Table<SparePartLogItem>
                  dataSource={logs}
                  rowKey="id"
                  loading={loading}
                  pagination={{ pageSize: 12 }}
                  scroll={{ x: 1100 }}
                  size="small"
                  columns={[
                    {
                      title: 'THỜI GIAN',
                      dataIndex: 'created_at',
                      width: 145,
                      render: (d) => dayjs(d).format('DD/MM/YYYY HH:mm'),
                    },
                    {
                      title: 'LOẠI',
                      dataIndex: 'type',
                      width: 125,
                      render: (t) => getLogTypeTag(t),
                    },
                    {
                      title: 'PHỤ TÙNG',
                      key: 'part',
                      width: 210,
                      render: (_, r) => (
                        <div>
                          <strong>{r.part_name}</strong>
                          {r.part_code && <div style={{ fontSize: 11, color: '#888' }}>{r.part_code}</div>}
                        </div>
                      ),
                    },
                    {
                      title: 'CHI NHÁNH',
                      dataIndex: 'branch',
                      width: 175,
                      render: (b, r) =>
                        r.to_branch ? (
                          <Space size={4} wrap>
                            <Tag color="blue">{b}</Tag>
                            <span>→</span>
                            <Tag color="geekblue">{r.to_branch}</Tag>
                          </Space>
                        ) : (
                          <Tag color="blue">{b}</Tag>
                        ),
                    },
                    {
                      title: 'SL',
                      dataIndex: 'quantity',
                      align: 'center',
                      width: 75,
                      render: (q, r) => (
                        <strong>
                          {q} {r.unit || ''}
                        </strong>
                      ),
                    },
                    {
                      title: 'ĐƠN GIÁ',
                      dataIndex: 'unit_price',
                      align: 'right',
                      width: 120,
                      render: (v) => formatCurrency(v),
                    },
                    {
                      title: 'THÀNH TIỀN',
                      dataIndex: 'total_amount',
                      align: 'right',
                      width: 135,
                      render: (v, r) =>
                        r.type === 'transfer' ? (
                          <Text type="secondary">Nội bộ</Text>
                        ) : (
                          <Text strong style={{ color: r.type === 'import' ? '#595959' : '#389e0d' }}>
                            {formatCurrency(v)}
                          </Text>
                        ),
                    },
                    {
                      title: 'KHÁCH / GHI CHÚ',
                      key: 'note',
                      render: (_, r) => (
                        <div style={{ fontSize: 12 }}>
                          {r.customer_name && (
                            <div>
                              <strong>{r.customer_name}</strong> {r.customer_phone ? `(${r.customer_phone})` : ''}
                            </div>
                          )}
                          <span style={{ color: '#595959' }}>{r.note || '---'}</span>
                        </div>
                      ),
                    },
                    {
                      title: 'NGƯỜI THỰC HIỆN',
                      dataIndex: 'created_by',
                      width: 140,
                    },
                  ]}
                />
              </Card>
            ),
          },
          ...(isAdmin
            ? [
                {
                  key: 'revenue',
                  label: (
                    <span>
                      <DollarCircleOutlined /> Doanh Thu &amp; Số Lượng Bán (Riêng Phụ Tùng)
                    </span>
                  ),
                  children: (
                    <div>
                      <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 16, borderRadius: 8 }}
                        message="Bảng doanh thu phụ tùng độc lập hoàn toàn — không cộng gộp vào doanh thu bán xe."
                      />

                      <Card size="small" style={{ marginBottom: 16, borderRadius: 8, backgroundColor: '#fafafa' }}>
                        <Row gutter={[16, 12]} align="middle">
                          <Col xs={24} sm={8} md={6}>
                            <Text strong style={{ display: 'block', marginBottom: 4 }}>
                              Xem theo:
                            </Text>
                            <Radio.Group
                              value={analyticsMode}
                              onChange={(e) => setAnalyticsMode(e.target.value)}
                              buttonStyle="solid"
                            >
                              <Radio.Button value="day">Theo Ngày</Radio.Button>
                              <Radio.Button value="month">Theo Tháng</Radio.Button>
                            </Radio.Group>
                          </Col>
                          <Col xs={24} sm={8} md={6}>
                            <Text strong style={{ display: 'block', marginBottom: 4 }}>
                              Chọn {analyticsMode === 'day' ? 'Ngày' : 'Tháng'}:
                            </Text>
                            {analyticsMode === 'day' ? (
                              <DatePicker
                                value={analyticsDate}
                                onChange={(d) => d && setAnalyticsDate(d)}
                                format="DD/MM/YYYY"
                                allowClear={false}
                                style={{ width: '100%' }}
                              />
                            ) : (
                              <DatePicker
                                value={analyticsDate}
                                onChange={(d) => d && setAnalyticsDate(d)}
                                picker="month"
                                format="MM/YYYY"
                                allowClear={false}
                                style={{ width: '100%' }}
                              />
                            )}
                          </Col>
                          <Col xs={24} sm={8} md={6}>
                            <Text strong style={{ display: 'block', marginBottom: 4 }}>
                              Chi nhánh:
                            </Text>
                            <Select
                              value={analyticsBranch}
                              onChange={setAnalyticsBranch}
                              style={{ width: '100%' }}
                              options={[{ label: 'Tất cả chi nhánh', value: 'all' }, ...BRANCH_OPTIONS]}
                            />
                          </Col>
                          <Col xs={24} md={6} style={{ textAlign: 'right' }}>
                            <Button icon={<ReloadOutlined />} onClick={fetchAnalytics} loading={analyticsLoading}>
                              Cập nhật số liệu
                            </Button>
                          </Col>
                        </Row>
                      </Card>

                      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
                        <Col xs={24} sm={12} md={6}>
                          <Card bordered style={{ borderRadius: 8, backgroundColor: '#f6ffed', borderColor: '#b7eb8f' }}>
                            <Statistic
                              title={<Text strong style={{ color: '#389e0d' }}>Doanh Thu Phụ Tùng</Text>}
                              value={analyticsData?.totalRevenue || 0}
                              formatter={(v) => formatCurrency(Number(v))}
                              valueStyle={{ color: '#52c41a', fontWeight: 700, fontSize: 19 }}
                            />
                          </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                          <Card bordered style={{ borderRadius: 8, backgroundColor: '#e6f7ff', borderColor: '#91caff' }}>
                            <Statistic
                              title={<Text strong style={{ color: '#0958d9' }}>Số Lượng Bán Ra</Text>}
                              value={analyticsData?.totalSoldQty || 0}
                              suffix="món"
                              valueStyle={{ color: '#1677ff', fontWeight: 700 }}
                            />
                          </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                          <Card bordered style={{ borderRadius: 8, backgroundColor: '#f9f0ff', borderColor: '#d3adf7' }}>
                            <Statistic
                              title={<Text strong style={{ color: '#531dab' }}>Bán Lẻ / Đại Lý</Text>}
                              value={`${analyticsData?.retailQty || 0} lẻ | ${analyticsData?.wholesaleQty || 0} ĐL`}
                              valueStyle={{ color: '#722ed1', fontWeight: 700, fontSize: 16 }}
                            />
                            <div style={{ fontSize: 11, color: '#595959', marginTop: 4 }}>
                              Lẻ: {formatCurrency(analyticsData?.retailRevenue)} • ĐL:{' '}
                              {formatCurrency(analyticsData?.wholesaleRevenue)}
                            </div>
                          </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                          <Card bordered style={{ borderRadius: 8, backgroundColor: '#fff7e6', borderColor: '#ffd591' }}>
                            <Statistic
                              title={<Text strong style={{ color: '#d46b08' }}>Đã Nhập Kho Trong Kỳ</Text>}
                              value={analyticsData?.totalImportedQty || 0}
                              suffix="món"
                              valueStyle={{ color: '#fa8c16', fontWeight: 700 }}
                            />
                          </Card>
                        </Col>
                      </Row>

                      <Row gutter={[16, 16]}>
                        <Col xs={24} lg={10}>
                          <Card
                            title="Doanh Thu Phụ Tùng Theo Chi Nhánh"
                            size="small"
                            style={{ borderRadius: 8, marginBottom: 16 }}
                          >
                            <Table
                              dataSource={analyticsData?.branchSummary || []}
                              rowKey="branch"
                              loading={analyticsLoading}
                              pagination={false}
                              size="small"
                              columns={[
                                {
                                  title: 'Chi Nhánh',
                                  dataIndex: 'branch',
                                  render: (b) => <Tag color="blue">{b}</Tag>,
                                },
                                {
                                  title: 'SL Bán',
                                  dataIndex: 'soldQty',
                                  align: 'center',
                                  render: (q) => <strong>{q}</strong>,
                                },
                                {
                                  title: 'Bán Lẻ',
                                  dataIndex: 'retailRevenue',
                                  align: 'right',
                                  render: (v) => formatCurrency(v),
                                },
                                {
                                  title: 'Đại Lý',
                                  dataIndex: 'wholesaleRevenue',
                                  align: 'right',
                                  render: (v) => formatCurrency(v),
                                },
                                {
                                  title: 'Tổng Doanh Thu',
                                  dataIndex: 'totalRevenue',
                                  align: 'right',
                                  render: (v) => (
                                    <Text strong style={{ color: '#389e0d' }}>
                                      {formatCurrency(v)}
                                    </Text>
                                  ),
                                },
                              ]}
                            />
                          </Card>
                        </Col>

                        <Col xs={24} lg={14}>
                          <Card
                            title="Chi Tiết Số Lượng Bán & Doanh Thu Theo Phụ Tùng"
                            size="small"
                            style={{ borderRadius: 8, marginBottom: 16 }}
                          >
                            <Table
                              dataSource={analyticsData?.partSummary || []}
                              rowKey={(r) => `${r.partName}_${r.branch}`}
                              loading={analyticsLoading}
                              pagination={{ pageSize: 8, showSizeChanger: false }}
                              size="small"
                              columns={[
                                { title: 'Phụ Tùng', dataIndex: 'partName', render: (n) => <strong>{n}</strong> },
                                {
                                  title: 'Chi Nhánh',
                                  dataIndex: 'branch',
                                  render: (b) => <Tag color="cyan">{b}</Tag>,
                                },
                                {
                                  title: 'Lẻ / ĐL',
                                  align: 'center',
                                  render: (_, r: any) => `${r.retailQty} / ${r.wholesaleQty}`,
                                },
                                {
                                  title: 'Tổng Bán',
                                  dataIndex: 'soldQty',
                                  align: 'center',
                                  render: (q, r: any) => (
                                    <Tag color="volcano" style={{ fontWeight: 700 }}>
                                      {q} {r.unit}
                                    </Tag>
                                  ),
                                },
                                {
                                  title: 'Doanh Thu',
                                  dataIndex: 'revenue',
                                  align: 'right',
                                  render: (v) => (
                                    <Text strong style={{ color: '#389e0d' }}>
                                      {formatCurrency(v)}
                                    </Text>
                                  ),
                                },
                              ]}
                            />
                          </Card>
                        </Col>
                      </Row>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />

      {/* MODAL THÊM / SỬA PHỤ TÙNG */}
      <Modal
        title={editingPart ? `Sửa Phụ Tùng: ${editingPart.name}` : 'Thêm Phụ Tùng Mới'}
        open={isPartModalOpen}
        onCancel={() => setIsPartModalOpen(false)}
        footer={null}
        destroyOnClose
        width={620}
      >
        <Form form={partForm} layout="vertical" onFinish={handleSubmitPart} style={{ marginTop: 12 }}>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="code" label="Mã phụ tùng">
                <Input placeholder="VD: PT-ACQ4820" />
              </Form.Item>
            </Col>
            <Col span={16}>
              <Form.Item
                name="name"
                label="Tên phụ tùng"
                rules={[{ required: true, message: 'Vui lòng nhập tên phụ tùng!' }]}
              >
                <Input placeholder="VD: Bình Ắc Quy 48V-20Ah, Bộ Sạc Yadea..." />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="category" label="Danh mục" rules={[{ required: true }]}>
                <Select options={CATEGORY_OPTIONS} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="unit" label="Đơn vị tính" rules={[{ required: true }]}>
                <Select options={UNIT_OPTIONS} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="branch" label="Chi nhánh" rules={[{ required: true }]}>
                <Select options={BRANCH_OPTIONS} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={8}>
              <Form.Item
                name="retail_price"
                label="Giá bán lẻ (VNĐ)"
                rules={[{ required: true, message: 'Nhập giá bán lẻ!' }]}
              >
                <InputNumber<number>
                  min={0}
                  style={{ width: '100%' }}
                  formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number(v?.replace(/\./g, '') || 0)}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="wholesale_price"
                label="Giá đại lý (VNĐ)"
                rules={[{ required: true, message: 'Nhập giá đại lý!' }]}
              >
                <InputNumber<number>
                  min={0}
                  style={{ width: '100%' }}
                  formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number(v?.replace(/\./g, '') || 0)}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="cost_price" label="Giá nhập tham khảo">
                <InputNumber<number>
                  min={0}
                  style={{ width: '100%' }}
                  formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number(v?.replace(/\./g, '') || 0)}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="stock_qty" label="Số lượng tồn kho" rules={[{ required: true }]}>
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="min_stock"
                label="Mức báo động cần nhập (≤)"
                rules={[{ required: true }]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} placeholder="Thông số kỹ thuật, vị trí kệ..." />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setIsPartModalOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              {editingPart ? 'Lưu thay đổi' : 'Thêm phụ tùng'}
            </Button>
          </div>
        </Form>
      </Modal>

      {/* MODAL KẾ TOÁN NHẬP KHO PHỤ TÙNG */}
      <Modal
        title={`Nhập Kho Phụ Tùng: ${selectedImportPart?.name || ''}`}
        open={isImportModalOpen}
        onCancel={() => setIsImportModalOpen(false)}
        footer={null}
        destroyOnClose
        width={460}
      >
        <Form form={importForm} layout="vertical" onFinish={handleSubmitImport} style={{ marginTop: 12 }}>
          <Alert
            type="info"
            style={{ marginBottom: 12 }}
            message={`Chi nhánh: ${selectedImportPart?.branch} • Tồn hiện tại: ${selectedImportPart?.stock_qty} ${selectedImportPart?.unit}`}
          />
          <Form.Item
            name="quantity"
            label={`Số lượng nhập (${selectedImportPart?.unit || 'Cái'})`}
            rules={[{ required: true, message: 'Nhập số lượng!' }]}
          >
            <InputNumber<number> min={1} max={100000} style={{ width: '100%' }} />
          </Form.Item>
          <div style={{ marginTop: -12, marginBottom: 14 }}>
            <Space size={6} wrap>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Chọn nhanh:
              </Text>
              {QUICK_QTY_OPTIONS.map((q) => (
                <Button
                  key={q}
                  size="small"
                  onClick={() => importForm.setFieldsValue({ quantity: q })}
                >
                  +{q}
                </Button>
              ))}
            </Space>
          </div>
          <Form.Item name="unit_price" label="Đơn giá nhập (VNĐ)">
            <InputNumber<number>
              min={0}
              style={{ width: '100%' }}
              formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
              parser={(v) => Number(v?.replace(/\./g, '') || 0)}
            />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú phiếu nhập">
            <Input.TextArea rows={2} placeholder="Nhà cung cấp, số hóa đơn..." />
          </Form.Item>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setIsImportModalOpen(false)}>Hủy</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitting}
              style={{ backgroundColor: '#52c41a', borderColor: '#52c41a' }}
            >
              Xác Nhận Nhập Kho
            </Button>
          </div>
        </Form>
      </Modal>

      {/* MODAL NHÂN VIÊN XUẤT BÁN PHỤ TÙNG (TRỪ KHO) */}
      <Modal
        title={`Xuất Bán Phụ Tùng: ${selectedSellPart?.name || ''}`}
        open={isSellModalOpen}
        onCancel={() => setIsSellModalOpen(false)}
        footer={null}
        destroyOnClose
        width={480}
      >
        <Form
          form={sellForm}
          layout="vertical"
          onFinish={handleSubmitSell}
          onValuesChange={(changed) => {
            if (changed.sale_type && selectedSellPart) {
              const nextPrice =
                changed.sale_type === 'sale_wholesale'
                  ? Number(selectedSellPart.wholesale_price) || 0
                  : Number(selectedSellPart.retail_price) || 0;
              sellForm.setFieldsValue({ unit_price: nextPrice });
            }
          }}
          style={{ marginTop: 12 }}
        >
          <Alert
            type="success"
            style={{ marginBottom: 12 }}
            message={`Chi nhánh: ${selectedSellPart?.branch} • Còn trong kho: ${selectedSellPart?.stock_qty} ${selectedSellPart?.unit}`}
          />

          <Form.Item
            name="seller_name"
            label="Nhân viên đã bán"
            rules={[{ required: true, message: 'Vui lòng chọn hoặc nhập tên người bán!' }]}
          >
            <AutoComplete
              options={staffSuggestions.map((name) => ({ label: name, value: name }))}
              filterOption={(inputValue, option) =>
                stripAccentsLower(String(option?.value || '')).includes(stripAccentsLower(inputValue))
              }
              placeholder="Chọn hoặc nhập tên nhân viên bán..."
              allowClear
            />
          </Form.Item>

          {staffSuggestions.length > 0 && (
            <div style={{ marginTop: -12, marginBottom: 14 }}>
              <Space size={4} wrap>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Chọn nhanh NV:
                </Text>
                {staffSuggestions.slice(0, 8).map((name) => (
                  <Button
                    key={name}
                    size="small"
                    icon={<UserOutlined />}
                    onClick={() => sellForm.setFieldsValue({ seller_name: name })}
                  >
                    {name}
                  </Button>
                ))}
              </Space>
            </div>
          )}

          <Form.Item name="sale_type" label="Hình thức bán" rules={[{ required: true }]}>
            <Radio.Group buttonStyle="solid">
              <Radio.Button value="sale_retail">
                Bán Lẻ ({formatCurrency(selectedSellPart?.retail_price)})
              </Radio.Button>
              <Radio.Button value="sale_wholesale">
                Đại Lý ({formatCurrency(selectedSellPart?.wholesale_price)})
              </Radio.Button>
            </Radio.Group>
          </Form.Item>

          <Row gutter={12}>
            <Col span={10}>
              <Form.Item
                name="quantity"
                label={`Số lượng (${selectedSellPart?.unit || 'Cái'})`}
                rules={[{ required: true, message: 'Nhập số lượng!' }]}
              >
                <InputNumber<number>
                  min={1}
                  max={Math.max(1, Number(selectedSellPart?.stock_qty) || 1)}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item name="unit_price" label="Đơn giá thực bán (VNĐ)" rules={[{ required: true }]}>
                <InputNumber<number>
                  min={0}
                  style={{ width: '100%' }}
                  formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
                  parser={(v) => Number(v?.replace(/\./g, '') || 0)}
                />
              </Form.Item>
            </Col>
          </Row>

          <div
            style={{
              marginTop: -10,
              marginBottom: 14,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <Space size={4} wrap>
              <Text type="secondary" style={{ fontSize: 12 }}>
                SL nhanh:
              </Text>
              {QUICK_QTY_OPTIONS.map((q) => (
                <Button
                  key={q}
                  size="small"
                  disabled={q > Number(selectedSellPart?.stock_qty || 0)}
                  onClick={() => sellForm.setFieldsValue({ quantity: q })}
                >
                  {q}
                </Button>
              ))}
            </Space>
            <Form.Item noStyle shouldUpdate>
              {({ getFieldValue }) => {
                const qty = Number(getFieldValue('quantity')) || 0;
                const unitPrice = Number(getFieldValue('unit_price')) || 0;
                return (
                  <Text strong style={{ color: '#389e0d' }}>
                    Thành tiền: {formatCurrency(qty * unitPrice)}
                  </Text>
                );
              }}
            </Form.Item>
          </div>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="customer_name" label="Tên khách / Đại lý">
                <Input placeholder="Khách lẻ / Tên đại lý..." />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="customer_phone" label="Số điện thoại">
                <Input placeholder="09..." />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="note" label="Ghi chú xuất bán">
            <Input.TextArea rows={2} placeholder="Thay cho xe nào, ghi chú bảo hành..." />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setIsSellModalOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              Xác Nhận Xuất Bán (Trừ Kho)
            </Button>
          </div>
        </Form>
      </Modal>

      {/* MODAL CHUYỂN KHO PHỤ TÙNG / BÌNH SANG CHI NHÁNH KHÁC */}
      <Modal
        title={`Chuyển Kho Sang Chi Nhánh: ${selectedTransferPart?.name || ''}`}
        open={isTransferModalOpen}
        onCancel={() => setIsTransferModalOpen(false)}
        footer={null}
        destroyOnClose
        width={480}
      >
        <Form
          form={transferForm}
          layout="vertical"
          onFinish={handleSubmitTransfer}
          style={{ marginTop: 12 }}
        >
          <Alert
            type="info"
            style={{ marginBottom: 12 }}
            message={`Kho xuất: ${selectedTransferPart?.branch} • Còn trong kho: ${selectedTransferPart?.stock_qty} ${selectedTransferPart?.unit}`}
          />

          <Form.Item
            name="to_branch"
            label="Chi nhánh nhận hàng"
            rules={[{ required: true, message: 'Vui lòng chọn chi nhánh nhận!' }]}
          >
            <Select
              options={BRANCH_OPTIONS.filter(
                (b) => normalizeBranchName(b.value) !== normalizeBranchName(selectedTransferPart?.branch)
              )}
              placeholder="Chọn chi nhánh nhận..."
            />
          </Form.Item>

          <Form.Item
            name="quantity"
            label={`Số lượng chuyển (${selectedTransferPart?.unit || 'Cái'})`}
            rules={[{ required: true, message: 'Nhập số lượng!' }]}
          >
            <InputNumber<number>
              min={1}
              max={Math.max(1, Number(selectedTransferPart?.stock_qty) || 1)}
              style={{ width: '100%' }}
            />
          </Form.Item>

          <div style={{ marginTop: -10, marginBottom: 14 }}>
            <Space size={6} wrap>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Chọn nhanh:
              </Text>
              {QUICK_QTY_OPTIONS.map((q) => (
                <Button
                  key={q}
                  size="small"
                  disabled={q > Number(selectedTransferPart?.stock_qty || 0)}
                  onClick={() => transferForm.setFieldsValue({ quantity: q })}
                >
                  {q}
                </Button>
              ))}
            </Space>
          </div>

          <Form.Item name="note" label="Ghi chú chuyển kho">
            <Input.TextArea rows={2} placeholder="Giao chi nhánh, người nhận, lý do điều chuyển..." />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setIsTransferModalOpen(false)}>Hủy</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitting}
              icon={<SwapOutlined />}
            >
              Xác Nhận Chuyển Kho
            </Button>
          </div>
        </Form>
      </Modal>

      {/* MODAL ĐỒNG BỘ ĐƠN KHÁCH MUA ACQUY TỪ TRANG KHÁCH HÀNG */}
      <Modal
        title="Đồng Bộ Đơn Khách Mua Acquy Từ Trang Khách Hàng"
        open={isSyncModalOpen}
        onCancel={() => setIsSyncModalOpen(false)}
        footer={null}
        destroyOnClose
        width={460}
      >
        <Space direction="vertical" size={12} style={{ width: '100%', marginTop: 8 }}>
          <Alert
            type="info"
            showIcon
            message="Hệ thống sẽ rà soát các đơn [Khách mua Acquy] bên Quản lý khách hàng chưa trừ kho phụ tùng để tự động trừ tồn kho đúng chi nhánh (chống trừ trùng lặp)."
          />
          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>
              Đồng bộ các đơn từ ngày:
            </Text>
            <DatePicker
              value={syncDate}
              onChange={(d) => setSyncDate(d)}
              format="DD/MM/YYYY"
              style={{ width: '100%' }}
              placeholder="Chọn ngày bắt đầu (hoặc xóa trống để quét 500 đơn gần nhất)"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <Button onClick={() => setIsSyncModalOpen(false)}>Hủy</Button>
            <Button
              type="primary"
              icon={<SyncOutlined />}
              loading={syncingOrders}
              style={{ backgroundColor: '#722ed1', borderColor: '#722ed1' }}
              onClick={handleSyncCustomerOrders}
            >
              Bắt Đầu Đồng Bộ &amp; Trừ Kho
            </Button>
          </div>
        </Space>
      </Modal>

      {/* MODAL NHẬP NHANH HÀNG LOẠT TỪ FILE EXCEL (THEO ĐÚNG MẪU CỦA CỬA HÀNG) */}
      <Modal
        title={
          <Space>
            <FileExcelOutlined style={{ color: '#08979c' }} />
            <span>Nhập Nhanh Từ Excel ({excelPreviewRows.length} mặt hàng)</span>
          </Space>
        }
        open={isExcelImportOpen}
        onCancel={() => setIsExcelImportOpen(false)}
        footer={null}
        destroyOnClose
        width={920}
      >
        <Space direction="vertical" size={12} style={{ width: '100%', marginTop: 8 }}>
          <Alert
            type="info"
            showIcon
            message={
              <span>
                Đang đọc file: <strong>{excelFileName}</strong> — Hệ thống tự ghép{' '}
                <em>Tên Phụ Tùng + Thông Số + Màu Sắc</em>, nhận diện <em>SL Tồn</em> và phân loại danh mục tự động.
              </span>
            }
          />

          <Row gutter={12}>
            <Col xs={24} sm={10}>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>
                Nhập vào kho chi nhánh:
              </Text>
              <Select
                value={excelImportBranch}
                onChange={setExcelImportBranch}
                options={BRANCH_OPTIONS}
                style={{ width: '100%' }}
              />
            </Col>
            <Col xs={24} sm={14}>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>
                Cách xử lý nếu mặt hàng đã có sẵn trong kho:
              </Text>
              <Radio.Group
                value={excelImportMode}
                onChange={(e) => setExcelImportMode(e.target.value)}
                style={{ width: '100%' }}
              >
                <Space direction="vertical" size={2}>
                  <Radio value="upsert_overwrite">
                    <strong>Cập nhật tồn kho mới theo file</strong> (giữ nguyên giá đã đặt nếu file chưa có giá)
                  </Radio>
                  <Radio value="upsert_add">Cộng dồn thêm số lượng vào tồn hiện tại</Radio>
                  <Radio value="create_only">Chỉ thêm món mới (bỏ qua món đã có)</Radio>
                </Space>
              </Radio.Group>
            </Col>
          </Row>

          <Table<ExcelSparePartPreviewRow>
            dataSource={excelPreviewRows}
            rowKey="key"
            size="small"
            pagination={{ pageSize: 8, showSizeChanger: false }}
            scroll={{ y: 310, x: 760 }}
            columns={[
              {
                title: 'STT',
                width: 50,
                align: 'center',
                render: (_, __, idx) => idx + 1,
              },
              {
                title: 'TÊN PHỤ TÙNG / QUÀ TẶNG',
                dataIndex: 'name',
                width: 240,
                render: (n, r) => (
                  <div>
                    <strong>{n}</strong>
                    {r.note && <div style={{ fontSize: 11, color: '#b45309' }}>📝 {r.note}</div>}
                  </div>
                ),
              },
              {
                title: 'DANH MỤC',
                dataIndex: 'category',
                width: 125,
                render: (c) => <Tag color={CATEGORY_COLORS[c] || 'default'}>{c}</Tag>,
              },
              {
                title: 'ĐVT',
                dataIndex: 'unit',
                width: 70,
                align: 'center',
              },
              {
                title: 'SL TỒN',
                dataIndex: 'stock_qty',
                width: 85,
                align: 'center',
                render: (q) => (
                  <Tag color={q <= 0 ? 'red' : 'green'} style={{ fontWeight: 700 }}>
                    {q}
                  </Tag>
                ),
              },
              {
                title: 'GIÁ LẺ / ĐL',
                width: 135,
                align: 'right',
                render: (_, r) =>
                  r.retail_price > 0 || r.wholesale_price > 0 ? (
                    <div style={{ fontSize: 11 }}>
                      <div>Lẻ: {formatCurrency(r.retail_price)}</div>
                      <div>ĐL: {formatCurrency(r.wholesale_price)}</div>
                    </div>
                  ) : (
                    <Text type="secondary" italic style={{ fontSize: 11 }}>
                      Đặt giá sau
                    </Text>
                  ),
              },
              {
                title: '',
                width: 55,
                align: 'center',
                render: (_, r) => (
                  <Button
                    type="text"
                    danger
                    size="small"
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      setExcelPreviewRows((prev) => prev.filter((item) => item.key !== r.key))
                    }
                  />
                ),
              },
            ]}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Text type="secondary">
              Tổng cộng <strong>{excelPreviewRows.length}</strong> mặt hàng • Tổng SL tồn:{' '}
              <strong>{excelPreviewRows.reduce((s, r) => s + r.stock_qty, 0)}</strong>
            </Text>
            <Space>
              <Button onClick={() => setIsExcelImportOpen(false)}>Hủy</Button>
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                loading={submitting}
                disabled={excelPreviewRows.length === 0}
                style={{ backgroundColor: '#08979c', borderColor: '#08979c' }}
                onClick={handleConfirmExcelImport}
              >
                Xác Nhận Nhập {excelPreviewRows.length} Món Vào {excelImportBranch}
              </Button>
            </Space>
          </div>
        </Space>
      </Modal>
    </div>
  );
};
