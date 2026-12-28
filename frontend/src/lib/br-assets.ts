import apiClient from './api';
import { BrAsset, BrAssetData } from '@/types/br-asset';

const PATH = '/br-investments/assets';

/** Not cached: the register is read by one screen and changes only there. */
export const brAssetsApi = {
  getAll: async (): Promise<BrAsset[]> => (await apiClient.get<BrAsset[]>(PATH)).data,
  create: async (data: BrAssetData): Promise<BrAsset> =>
    (await apiClient.post<BrAsset>(PATH, data)).data,
  update: async (id: string, data: BrAssetData): Promise<BrAsset> =>
    (await apiClient.put<BrAsset>(`${PATH}/${id}`, data)).data,
  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`${PATH}/${id}`);
  },
};
