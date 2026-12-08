export default {
    worker: {
        name: "lftracker-telemetry",
        compatibilityDate: "2026-12-08",
        entrypoint: "./worker.mjs",
        workersDev: true,
        exports: { AircraftFeed: { type: "durable-object", storage: "sqlite" } },
        env: {
            INGEST_TOKEN_SHA256: { type: "secret" },
            FLIGHT_HISTORY: { type: "d1", id: "aaf479f5-480e-4f7f-afe1-813e67d545e9" },
        },
    },
};
