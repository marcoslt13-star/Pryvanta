import apiClient from './api';
import {
  BrBalancesData,
  BrOpeningLoadData,
  BrOpeningPreview,
  BrPosition,
} from '@/types/br-position';

const PATH = '/br-investments';

/** Not cached: one screen reads it, and only that screen changes it. */
export const brPositionsApi = {
  getAll: async (): Promise<BrPosition[]> =>
    (await apiClient.get<BrPosition[]>(`${PATH}/positions`)).data,
  preview: async (data: BrOpeningLoadData): Promise<BrOpeningPreview> =>
    (await apiClient.post<BrOpeningPreview>(`${PATH}/opening-loads/preview`, data)).data,
  confirm: async (data: BrOpeningLoadData, idempotencyKey: string): Promise<BrPosition[]> =>
    (await apiClient.post<BrPosition[]>(`${PATH}/opening-loads`, { ...data, idempotencyKey })).data,
  removeLoad: async (loadId: string): Promise<void> => {
    await apiClient.delete(`${PATH}/opening-loads/${loadId}`);
  },
  updateBalances: async (data: BrBalancesData): Promise<BrPosition[]> =>
    (await apiClient.put<BrPosition[]>(`${PATH}/balances`, data)).data,
};
