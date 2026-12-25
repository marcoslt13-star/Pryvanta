import { autoUpdater } from "electron-updater";

import { createUpdater, UpdaterOptions } from "./updater";

jest.mock("electron", () => ({
  app: {
    isPackaged: true,
    getVersion: () => "1.0.0",
    getAppPath: () => "/app",
  },
  BrowserWindow: {},
  Notification: {},
}));
jest.mock("electron-updater", () => ({
  autoUpdater: {
    checkForUpdates: jest.fn(),
    downloadUpdate: jest.fn(),
    quitAndInstall: jest.fn(),
    on: jest.fn(),
  },
}));
jest.mock("./dialogs", () => ({}));

describe("createUpdater with no release feed", () => {
  it("stays off in an installed build and never reads a feed", async () => {
    const policy = createUpdater({
      logger: { info: jest.fn(), warn: jest.fn(), log: jest.fn() },
    } as unknown as UpdaterOptions);

    policy.stackReady();
    policy.menuAction();
    await policy.check(true);

    expect(policy.state).toEqual({ kind: "disabled" });
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(autoUpdater.downloadUpdate).not.toHaveBeenCalled();
    expect(autoUpdater.on).not.toHaveBeenCalled();
  });
});
