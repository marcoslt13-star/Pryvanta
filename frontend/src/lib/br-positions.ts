import apiClient from './api';
import { dedupe, invalidateBalanceCaches } from './apiCache';
import {
  BrBalancesData,
  BrFundBalance,
  BrIndexRates,
  BrMarketRates,
  BrMonthlyIncome,
  BrMovement,
  BrMovementData,
  BrMovementPreview,
  BrOpeningLoadData,
  BrOpeningPreview,
  BrPortfolioTitle,
  BrPosition,
  BrTreasuryPlan,
} from '@/types/br-position';

const PATH = '/br-investments';
/** Above the server's wait for the price file. */
const TREASURY_TIMEOUT_MS = 30_000;

interface BrPortfolioData {
  titles: BrPortfolioTitle[];
  events: BrMovement[];
  balances: BrFundBalance[];
}

/** Not cached: one screen reads it, and only that screen changes it. */
export const brPositionsApi = {
  getAll: async (): Promise<BrPosition[]> =>
    (await apiClient.get<BrPosition[]>(`${PATH}/positions`)).data,
  getMonthlyIncome: async (month: string, rates: BrIndexRates): Promise<BrMonthlyIncome[]> =>
    (await apiClient.get<BrMonthlyIncome[]>(`${PATH}/monthly-income`, { params: { month, ...rates } }))
      .data,
  // Published at most daily; one request an hour serves every reader.
  getMarketRates: async (): Promise<BrMarketRates> =>
    dedupe(
      'br-market-rates',
      async () => (await apiClient.get<BrMarketRates>(`${PATH}/market-rates`)).data,
      3_600_000,
    ),
  getPortfolio: async (): Promise<BrPortfolioData> =>
    (await apiClient.get<BrPortfolioData>(`${PATH}/portfolio`)).data,
  previewTreasury: async (): Promise<BrTreasuryPlan> =>
    (await apiClient.get<BrTreasuryPlan>(`${PATH}/treasury/preview`, { timeout: TREASURY_TIMEOUT_MS }))
      .data,
  applyTreasury: async (priceDate: string): Promise<void> => {
    await apiClient.post(`${PATH}/treasury/apply`, { priceDate }, { timeout: TREASURY_TIMEOUT_MS });
    invalidateBalanceCaches();
  },
  removeBalance: async (
    key: Pick<BrFundBalance, 'assetId' | 'accountId' | 'valuationDate'>,
  ): Promise<void> => {
    const { assetId, accountId, valuationDate } = key;
    await apiClient.delete(`${PATH}/balances`, { params: { assetId, accountId, valuationDate } });
    invalidateBalanceCaches();
  },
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
