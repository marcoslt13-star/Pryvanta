import apiClient from './api';
import {
  BrBalancesData,
  BrEventData,
  BrEventPreview,
  BrPortfolio,
  BrOpeningLoadData,
  BrOpeningPreview,
  BrPosition,
} from '@/types/br-position';

const PATH = '/br-investments';

/** Not cached: one screen reads it, and only that screen changes it. */
export const brPositionsApi = {
  getAll: async (): Promise<BrPosition[]> =>
    (await apiClient.get<BrPosition[]>(`${PATH}/positions`)).data,
  getPortfolio: async (): Promise<BrPortfolio> =>
    (await apiClient.get<BrPortfolio>(`${PATH}/portfolio`)).data,
  previewEvent: async (data: BrEventData): Promise<BrEventPreview> =>
    (await apiClient.post<BrEventPreview>(`${PATH}/events/preview`, data)).data,
  confirmEvent: async (data: BrEventData, idempotencyKey: string): Promise<BrPortfolio> =>
    (await apiClient.post<BrPortfolio>(`${PATH}/events`, { ...data, idempotencyKey })).data,
  reverseEvent: async (id: string, reason: string, idempotencyKey: string): Promise<BrPortfolio> =>
    (await apiClient.post<BrPortfolio>(`${PATH}/events/${id}/reversal`, { reason, idempotencyKey }))
      .data,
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
