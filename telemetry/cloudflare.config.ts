export default {
    worker: {
        name: "lftracker-telemetry",
        compatibilityDate: "2026-12-08",
        entrypoint: "./worker.mjs",
        workersDev: true,
        exports: { AircraftFeed: { type: "durable-object", storage: "sqlite" } },
        env: { INGEST_TOKEN_SHA256: { type: "secret" } },
    },
};
