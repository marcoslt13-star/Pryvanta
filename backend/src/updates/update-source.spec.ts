import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { UPDATE_SOURCE_URL } from "./update-source";
import { UpdatesService } from "./updates.service";

describe("update source", () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  let dataSource: { transaction: jest.Mock; query: jest.Mock };
  let service: UpdatesService;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;
    dataSource = { transaction: jest.fn(), query: jest.fn() };
    service = new UpdatesService(
      dataSource as unknown as DataSource,
      { get: () => "true" } as unknown as ConfigService,
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("ships with no release source", () => {
    expect(UPDATE_SOURCE_URL).toBeNull();
  });

  it("makes no request on any path, even with UPDATE_CHECK_ENABLED=true", async () => {
    service.onModuleInit();
    await service.scheduledRefresh();
    await service.refreshLatestRelease();

    await expect(service.getStatus("user-1")).resolves.toMatchObject({
      disabled: true,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
    });
    await expect(service.dismiss("user-1")).resolves.toEqual({
      dismissed: false,
      version: null,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});
