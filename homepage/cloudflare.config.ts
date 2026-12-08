export default {
    worker: {
        name: "legacyflight-homepage",
        compatibilityDate: "2026-12-08",
        triggers: [{ type: "fetch", pattern: "legacyflight.net/*", zone: "legacyflight.net" }],
    },
};
