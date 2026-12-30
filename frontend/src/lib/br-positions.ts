import apiClient from './api';
import { invalidateBalanceCaches } from './apiCache';
import {
  BrBalancesData,
  BrMovement,
  BrMovementData,
  BrMovementPreview,
  BrOpeningLoadData,
  BrOpeningPreview,
  BrPortfolioTitle,
  BrPosition,
} from '@/types/br-position';

const PATH = '/br-investments';

/** Not cached: one screen reads it, and only that screen changes it. */
export const brPositionsApi = {
  getAll: async (): Promise<BrPosition[]> =>
    (await apiClient.get<BrPosition[]>(`${PATH}/positions`)).data,
  getPortfolio: async (): Promise<{ titles: BrPortfolioTitle[]; events: BrMovement[] }> =>
    (
      await apiClient.get<{ titles: BrPortfolioTitle[]; events: BrMovement[] }>(`${PATH}/portfolio`)
    ).data,
  preview: async (data: BrOpeningLoadData): Promise<BrOpeningPreview> =>
    (await apiClient.post<BrOpeningPreview>(`${PATH}/opening-loads/preview`, data)).data,
  confirm: async (data: BrOpeningLoadData, idempotencyKey: string): Promise<BrPosition[]> => {
    const body = { ...data, idempotencyKey };
    const response = await apiClient.post<BrPosition[]>(`${PATH}/opening-loads`, body);
    // A title's value is part of the accounts, investments and net worth reads.
    invalidateBalanceCaches();
    return response.data;
  },
  updateLoad: async (loadId: string, data: BrOpeningLoadData): Promise<BrPosition[]> => {
    const response = await apiClient.put<BrPosition[]>(`${PATH}/opening-loads/${loadId}`, data);
    invalidateBalanceCaches();
    return response.data;
  },
  removeLoad: async (loadId: string): Promise<void> => {
    await apiClient.delete(`${PATH}/opening-loads/${loadId}`);
    invalidateBalanceCaches();
  },
  previewMovement: async (data: BrMovementData): Promise<BrMovementPreview> =>
    (await apiClient.post<BrMovementPreview>(`${PATH}/events/preview`, data)).data,
  confirmMovement: async (data: BrMovementData, idempotencyKey: string): Promise<void> => {
    await apiClient.post(`${PATH}/events`, { ...data, idempotencyKey });
    invalidateBalanceCaches();
  },
  reverseMovement: async (id: string, reason: string, idempotencyKey: string): Promise<void> => {
    await apiClient.post(`${PATH}/events/${id}/reversal`, { reason, idempotencyKey });
    invalidateBalanceCaches();
  },
  updateBalances: async (data: BrBalancesData): Promise<BrPosition[]> => {
    const response = await apiClient.put<BrPosition[]>(`${PATH}/balances`, data);
    invalidateBalanceCaches();
    return response.data;
  },
};
