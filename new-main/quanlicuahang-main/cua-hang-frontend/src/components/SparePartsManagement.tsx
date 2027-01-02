import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
  message,
} from 'antd';
import {
  AlertOutlined,
  DeleteOutlined,
  DollarCircleOutlined,
  EditOutlined,
  FileExcelOutlined,
  HistoryOutlined,
  InboxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShoppingCartOutlined,
  SwapOutlined,
  SyncOutlined,
  ToolOutlined,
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
  { label: 'Động cơ / IC', value: 'Động cơ / IC' },
  { label: 'Lốp / Vành', value: 'Lốp / Vành' },
  { label: 'Phanh / Dây', value: 'Phanh / Dây' },
  { label: 'Đèn / Còi / Khóa', value: 'Đèn / Còi / Khóa' },
  { label: 'Phụ kiện', value: 'Phụ kiện' },
  { label: 'Khác', value: 'Khác' },
];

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
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<string>('catalog');
  const [logsLoaded, setLogsLoaded] = useState(false);

  // Filters
  const [filterBranch, setFilterBranch] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [onlyLowStock, setOnlyLowStock] = useState<boolean>(false);
  const [searchText, setSearchText] = useState<string>('');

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

  const fetchParts = async (withLogs = activeSubTab === 'logs') => {
    setLoading(true);
    try {
      const res = await sparePartService.getAll(withLogs);
      if (res.data?.success && res.data.data) {
        setParts(res.data.data.items || []);
        if (Array.isArray(res.data.data.logs)) {
          setLogs(res.data.data.logs);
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

  const lowStockParts = useMemo(
    () => parts.filter((p) => Number(p.stock_qty) <= Number(p.min_stock)),
    [parts]
  );

  const totalStockQty = useMemo(
    () => parts.reduce((sum, p) => sum + (Number(p.stock_qty) || 0), 0),
    [parts]
  );

  const filteredParts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return parts.filter((item) => {
      if (filterBranch !== 'all' && item.branch !== filterBranch) return false;
      if (filterCategory !== 'all' && item.category !== filterCategory) return false;
      if (onlyLowStock && Number(item.stock_qty) > Number(item.min_stock)) return false;
      if (!q) return true;
      return (
        (item.code || '').toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.branch.toLowerCase().includes(q)
      );
    });
  }, [parts, filterBranch, filterCategory, onlyLowStock, searchText]);

  const handleOpenCreatePart = () => {
    setEditingPart(null);
    partForm.resetFields();
    partForm.setFieldsValue({
      category: 'Ắc quy / Pin',
      unit: 'Cái',
      branch: currentUser.branch || 'Chợ Mới',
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
      const res = await sparePartService.sellStock(selectedSellPart.id, values);
      message.success(res.data?.message || 'Đã xuất bán phụ tùng!');
      setIsSellModalOpen(false);
      sellForm.resetFields();
      await fetchParts(activeSubTab === 'logs');
      if (isAdmin && activeSubTab === 'revenue') {
        fetchAnalytics();
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Xuất bán thất bại!');
    } finally {
      setSubmitting(false);
    }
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
    <div style={{ paddingTop: 8 }}>
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={8}>
          <Card bordered style={{ borderRadius: 8, backgroundColor: '#e6f7ff', borderColor: '#91caff' }}>
            <Statistic
              title={<span style={{ color: '#0958d9', fontWeight: 600 }}>Tổng Mặt Hàng Phụ Tùng</span>}
              value={parts.length}
              suffix="mặt hàng"
              prefix={<ToolOutlined style={{ color: '#1677ff' }} />}
              valueStyle={{ color: '#1677ff', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered style={{ borderRadius: 8, backgroundColor: '#f6ffed', borderColor: '#b7eb8f' }}>
            <Statistic
              title={<span style={{ color: '#389e0d', fontWeight: 600 }}>Tổng Số Lượng Tồn Kho</span>}
              value={totalStockQty}
              suffix="đơn vị"
              prefix={<InboxOutlined style={{ color: '#52c41a' }} />}
              valueStyle={{ color: '#52c41a', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card
            bordered
            style={{
              borderRadius: 8,
              backgroundColor: lowStockParts.length > 0 ? '#fff2f0' : '#fafafa',
              borderColor: lowStockParts.length > 0 ? '#ffccc7' : '#d9d9d9',
              cursor: 'pointer',
            }}
            onClick={() => {
              setActiveSubTab('catalog');
              setOnlyLowStock((prev) => !prev);
            }}
          >
            <Statistic
              title={
                <span style={{ color: lowStockParts.length > 0 ? '#cf1322' : '#595959', fontWeight: 600 }}>
                  Hàng Báo Động Cần Nhập
                </span>
              }
              value={lowStockParts.length}
              suffix="mặt hàng"
              prefix={<AlertOutlined style={{ color: lowStockParts.length > 0 ? '#ff4d4f' : '#8c8c8c' }} />}
              valueStyle={{ color: lowStockParts.length > 0 ? '#cf1322' : '#595959', fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      {lowStockParts.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16, borderRadius: 8 }}
          message={
            <span>
              Có <strong>{lowStockParts.length}</strong> phụ tùng đang ở mức tồn kho thấp hoặc hết hàng cần nhập bổ sung:{' '}
              <Text strong type="danger">
                {lowStockParts
                  .slice(0, 5)
                  .map((p) => `${p.name} (${p.branch}: còn ${p.stock_qty})`)
                  .join(', ')}
                {lowStockParts.length > 5 ? ` và ${lowStockParts.length - 5} mặt hàng khác...` : ''}
              </Text>
            </span>
          }
          action={
            <Button
              size="small"
              danger
              onClick={() => {
                setActiveSubTab('catalog');
                setOnlyLowStock(true);
              }}
            >
              Xem hàng cần nhập
            </Button>
          }
        />
      )}

      <Tabs
        type="card"
        activeKey={activeSubTab}
        onChange={(key) => {
          setActiveSubTab(key);
          if (key === 'logs' && !logsLoaded) {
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
              <Card size="small" style={{ borderRadius: 8 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  <Space wrap>
                    <Select
                      value={filterBranch}
                      onChange={setFilterBranch}
                      style={{ width: 175 }}
                      options={[{ label: '🏪 Tất cả chi nhánh', value: 'all' }, ...BRANCH_OPTIONS]}
                    />

                    <Select
                      value={filterCategory}
                      onChange={setFilterCategory}
                      style={{ width: 160 }}
                      options={[{ label: '📦 Tất cả danh mục', value: 'all' }, ...CATEGORY_OPTIONS]}
                    />

                    <Input
                      placeholder="Tìm tên phụ tùng, mã, chi nhánh..."
                      prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      style={{ width: 240 }}
                      allowClear
                    />

                    <Badge count={lowStockParts.length} size="small" offset={[-4, 4]}>
                      <Button
                        danger={onlyLowStock}
                        type={onlyLowStock ? 'primary' : 'default'}
                        icon={<AlertOutlined />}
                        onClick={() => setOnlyLowStock((prev) => !prev)}
                      >
                        Cần nhập hàng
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
                      type="primary"
                      icon={<FileExcelOutlined />}
                      style={{ backgroundColor: '#217346', borderColor: '#217346' }}
                      onClick={handleExportPriceStockExcel}
                    >
                      Xuất Bảng Giá Excel
                    </Button>

                    {isAdmin && (
                      <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={handleOpenCreatePart}
                      >
                        Thêm Phụ Tùng
                      </Button>
                    )}
                  </Space>
                </div>

                <Table<SparePartItem>
                  dataSource={filteredParts}
                  rowKey="id"
                  loading={loading}
                  pagination={{ pageSize: 12, showSizeChanger: false }}
                  scroll={{ x: 1250 }}
                  size="middle"
                  columns={[
                    {
                      title: 'MÃ PT',
                      dataIndex: 'code',
                      key: 'code',
                      width: 110,
                      render: (code) => (code ? <Text code>{code}</Text> : <Text type="secondary">---</Text>),
                    },
                    {
                      title: 'TÊN PHỤ TÙNG',
                      dataIndex: 'name',
                      key: 'name',
                      width: 220,
                      render: (name, record) => (
                        <div>
                          <strong>{name}</strong>
                          <div style={{ fontSize: 12, color: '#8c8c8c' }}>
                            {record.category} • ĐVT: {record.unit}
                          </div>
                        </div>
                      ),
                    },
                    {
                      title: 'CHI NHÁNH',
                      dataIndex: 'branch',
                      key: 'branch',
                      width: 125,
                      render: (b) => <Tag color="blue">{b}</Tag>,
                    },
                    {
                      title: 'GIÁ BÁN LẺ',
                      dataIndex: 'retail_price',
                      key: 'retail_price',
                      align: 'right',
                      width: 135,
                      render: (v) => (
                        <Text strong style={{ color: '#389e0d' }}>
                          {formatCurrency(v)}
                        </Text>
                      ),
                    },
                    {
                      title: 'GIÁ ĐẠI LÝ',
                      dataIndex: 'wholesale_price',
                      key: 'wholesale_price',
                      align: 'right',
                      width: 135,
                      render: (v) => (
                        <Text strong style={{ color: '#722ed1' }}>
                          {formatCurrency(v)}
                        </Text>
                      ),
                    },
                    {
                      title: 'TỒN KHO / BÁO ĐỘNG',
                      key: 'stock',
                      width: 175,
                      align: 'center',
                      render: (_, record) => (
                        <Space direction="vertical" size={2}>
                          {renderStockTag(record)}
                          <Text type="secondary" style={{ fontSize: 11 }}>
                            Mức báo động: ≤ {record.min_stock} {record.unit}
                          </Text>
                        </Space>
                      ),
                    },
                    {
                      title: 'THAO TÁC',
                      key: 'actions',
                      width: isAdmin ? 380 : 215,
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
                          <Space size="small" wrap>
                            <Tooltip title={disabledReason}>
                              <Button
                                type="primary"
                                size="small"
                                icon={<ShoppingCartOutlined />}
                                disabled={!allowedBranch || outOfStock}
                                onClick={() => handleOpenSellModal(record)}
                              >
                                Xuất bán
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
                                Chuyển kho
                              </Button>
                            </Tooltip>

                            {isAdmin && (
                              <>
                                <Button
                                  size="small"
                                  style={{ borderColor: '#52c41a', color: '#389e0d' }}
                                  icon={<InboxOutlined />}
                                  onClick={() => handleOpenImportModal(record)}
                                >
                                  Nhập kho
                                </Button>
                                <Button
                                  type="link"
                                  size="small"
                                  icon={<EditOutlined />}
                                  onClick={() => handleOpenEditPart(record)}
                                >
                                  Sửa
                                </Button>
                                <Popconfirm
                                  title="Xóa phụ tùng"
                                  description={`Bạn có chắc chắn muốn xóa [${record.name}]?`}
                                  onConfirm={() => handleDeletePart(record)}
                                  okText="Xóa"
                                  cancelText="Hủy"
                                  okButtonProps={{ danger: true }}
                                >
                                  <Button type="link" size="small" danger icon={<DeleteOutlined />}>
                                    Xóa
                                  </Button>
                                </Popconfirm>
                              </>
                            )}
                          </Space>
                        );
                      },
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
                <HistoryOutlined /> Lịch Sử Nhập / Xuất Bán ({logs.length})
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
    </div>
  );
};
