import { OAuthMetadataController } from "./oauth-metadata.controller";
import { OAuthProviderService } from "./oauth-provider.service";

describe("OAuthMetadataController", () => {
  let controller: OAuthMetadataController;
  let providerService: jest.Mocked<OAuthProviderService>;

  beforeEach(() => {
    providerService = {
      getMcpResourceUrl: jest
        .fn()
        .mockReturnValue("https://app.pryvanta.test/api/v1/mcp"),
      getIssuerUrl: jest.fn().mockReturnValue("https://app.pryvanta.test"),
    } as unknown as jest.Mocked<OAuthProviderService>;

    controller = new OAuthMetadataController(providerService);
  });

  it("publishes the MCP resource and the authorization server URL", () => {
    const meta = controller.protectedResource();

    expect(meta.resource).toBe("https://app.pryvanta.test/api/v1/mcp");
    expect(meta.authorization_servers).toEqual(["https://app.pryvanta.test"]);
    expect(meta.bearer_methods_supported).toEqual(["header"]);
    expect(meta.scopes_supported).toEqual(
      expect.arrayContaining(["pryvanta:read", "pryvanta:write"]),
    );
  });
});
