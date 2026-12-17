import VerificationService from "@main/automod/VerificationService";
import { setEnvData } from "@main/env/env";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@main/utils/axios", () => ({
    getAxiosClient: () => ({ get })
}));

describe("VerificationService.isProxy with IP2Location.io", () => {
    const service = Object.assign(Object.create(VerificationService.prototype), {
        logger: { debug: vi.fn() }
    }) as VerificationService;
    const config = { vpn_proxy_check_enabled: true, vpn_proxy_check_provider: "ip2locationio" as const };

    beforeEach(() => {
        get.mockReset();
        setEnvData({ ...process.env, IP2LOCATIONIO_API_KEY: undefined });
    });

    it("flags an address that is_proxy marks, such as a Tor exit", async () => {
        get.mockResolvedValue({ status: 200, data: { ip: "185.220.101.1", country_code: "DE", is_proxy: true } });
        expect(await service.isProxy("185.220.101.1", config)).toBe(true);
        expect(get.mock.calls[0]?.[0]).toBe("https://api.ip2location.io/?ip=185.220.101.1");
        expect(get.mock.calls[0]?.[1]?.headers).toEqual({});
    });

    it("lets a clean address through", async () => {
        get.mockResolvedValue({ status: 200, data: { ip: "8.8.8.8", country_code: "US", is_proxy: false } });
        expect(await service.isProxy("8.8.8.8", config)).toBe(false);
    });

    it("flags a VPN when the response has the proxy object", async () => {
        get.mockResolvedValue({ status: 200, data: { ip: "203.0.113.5", is_proxy: false, proxy: { is_vpn: true } } });
        expect(await service.isProxy("203.0.113.5", config)).toBe(true);
    });

    it("sends IP2LOCATIONIO_API_KEY as a Bearer header", async () => {
        setEnvData({ ...process.env, IP2LOCATIONIO_API_KEY: "test-key" });
        get.mockResolvedValue({ status: 200, data: { ip: "8.8.8.8", is_proxy: false } });
        await service.isProxy("8.8.8.8", config);
        expect(get.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: "Bearer test-key" });
    });

    it("treats an error answer as a proxy, as the proxycheck path does", async () => {
        get.mockResolvedValue({
            status: 401,
            data: { error: { error_code: 10000, error_message: "Invalid API key." } }
        });
        expect(await service.isProxy("8.8.8.8", config)).toBe(true);
    });

    it("does nothing when the check is off", async () => {
        expect(await service.isProxy("185.220.101.1", { ...config, vpn_proxy_check_enabled: false })).toBe(false);
        expect(get).not.toHaveBeenCalled();
    });
});
