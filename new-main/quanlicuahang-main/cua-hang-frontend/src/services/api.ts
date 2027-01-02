import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://xedienthanhtuoi.vercel.app/api';
const AUTH_TOKEN_KEY = 'authToken';

export const getAuthToken = (): string | null => {
  return sessionStorage.getItem(AUTH_TOKEN_KEY);
};

export const setAuthToken = (token: string) => {
  sessionStorage.setItem(AUTH_TOKEN_KEY, token);
};

export const clearAuthToken = () => {
  sessionStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem('currentUser');
};

let onUnauthorizedHandler: (() => void) | null = null;
export const setOnUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorizedHandler = handler;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error?.config?.url || '');
    if (error?.response?.status === 401 && !requestUrl.includes('/auth/login')) {
      clearAuthToken();
      if (onUnauthorizedHandler) {
        onUnauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

export const authService = {
  login: (username: string, password: string) => api.post('/auth/login', { username, password }),
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
  listAccounts: () => api.get('/auth/accounts'),
  changePassword: (username: string, newPassword: string) =>
    api.put(`/auth/accounts/${encodeURIComponent(username)}/password`, { newPassword }),
};

export const customerService = {
  getAll: (limit = 10000) => api.get('/customers', { params: { limit } }),
  create: (data: any) => api.post('/customers', data),
  update: (id: number | string, data: any) => api.put(`/customers/${id}`, data),
  delete: (id: number | string) => api.delete(`/customers/${id}`),
};

export const inventoryService = {
  getAll: (includeLogs = true) => api.get('/inventory', { params: { includeLogs: includeLogs ? '1' : '0' } }),
  create: (data: any) => api.post('/inventory', data),
  batchImport: (items: any[]) => api.post('/inventory/batch-import', { items }),
  syncSold: () => api.post('/inventory/sync-sold'),
  toggleStatus: (id: number) => api.patch(`/inventory/${id}/status`),
  transfer: (data: { frame_number: string; toBranch: string; note?: string }) =>
    api.post('/inventory/transfer', data),
  batchTransfer: (data: { ids: number[]; toBranch: string; note?: string }) =>
    api.post('/inventory/batch-transfer', data),
  delete: (id: number) => api.delete(`/inventory/${id}`),
  batchDelete: (ids: number[]) => api.post('/inventory/batch-delete', { ids }),
};

export const analyticsService = {
  getTargets: (month: string) => api.get('/analytics/targets', { params: { month } }),
  saveTargets: (month_year: string, targets: { branch: string; target_vehicles: number }[]) =>
    api.put('/analytics/targets', { month_year, targets }),
  getActivityLogs: () => api.get('/analytics/activity-logs'),
};

export const sparePartService = {
  getAll: (includeLogs = true) =>
    api.get('/spare-parts', { params: { includeLogs: includeLogs ? '1' : '0' } }),
  create: (data: any) => api.post('/spare-parts', data),
  update: (id: number, data: any) => api.put(`/spare-parts/${id}`, data),
  delete: (id: number) => api.delete(`/spare-parts/${id}`),
  batchImport: (data: {
    branch: string;
    mode: 'upsert_overwrite' | 'upsert_add' | 'create_only';
    items: any[];
  }) => api.post('/spare-parts/batch-import', data),
  importStock: (id: number, data: { quantity: number; unit_price?: number; note?: string }) =>
    api.post(`/spare-parts/${id}/import`, data),
  sellStock: (
    id: number,
    data: {
      sale_type: 'sale_retail' | 'sale_wholesale';
      quantity: number;
      unit_price?: number;
      seller_name?: string;
      customer_name?: string;
      customer_phone?: string;
      note?: string;
    }
  ) => api.post(`/spare-parts/${id}/sell`, data),
  transferStock: (
    id: number,
    data: { to_branch: string; quantity: number; note?: string }
  ) => api.post(`/spare-parts/${id}/transfer`, data),
  syncCustomerOrders: (fromDate?: string) =>
    api.post('/spare-parts/sync-customer-orders', fromDate ? { fromDate } : {}),
  getAnalytics: (params: { mode: 'day' | 'month'; date: string; branch: string }) =>
    api.get('/spare-parts/analytics', { params }),
};

export const branchService = {
  getAll: () => api.get('/branches'),
  create: (data: any) => api.post('/branches', data),
};

export default api;
