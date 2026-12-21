import { catalog } from './catalog.mjs';
import snapshot from './public-liveries-snapshot.mjs';

const endpoint = 'https://splitsheet-server.onrender.com/legacyflight/public/liveries';
const refreshInterval = 5 * 60 * 1000;
const normalize = value => String(value ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const registration = /^(?:N\d{1,5}[A-Z]{0,2}|[A-Z0-9]{1,3}-[A-Z0-9]{2,6})$/i;
const operatorNames = {
    'AIRFRANS': 'Air France',
    'DCELL': 'Travelair Fluggesellschaft mbH',
    'DRAKEN': 'FR Aviation Limited',
    'EMPRESS': 'Canadian Pacific Airlines',
    'EURALAIR': 'Euralair',
    'UNITED': 'United Airlines'
};

function publicOperator(name, callsign) {
    if (Object.hasOwn(operatorNames, callsign)) return operatorNames[callsign];
    if (registration.test(name)) return '';
    const operator = name.replace(/(?:\s*\([^()]*\))+$/, '').replace(/\s+v\d+$/i, '').trim();
    if (/^japan air lines$/i.test(operator)) return 'Japan Airlines';
    return operator;
}

export function mergePublicLiveries(rows) {
    const models = new Map(catalog.map(model => [model.key, {
        ...model, liveries: model.liveries.map(livery => ({ ...livery }))
    }]));
    for (const row of rows) {
        if (typeof row?.aircraftKey !== 'string' || typeof row?.aircraftName !== 'string' ||
            typeof row?.liveryName !== 'string' || !row.liveryName.trim() || !row.aircraftKey.trim()) continue;
        const { aircraftKey, aircraftName, liveryName } = row;
        const callsign = typeof row.callsign === 'string' ? row.callsign : '';
        const operator = publicOperator(liveryName, callsign.trim().toUpperCase());
        if (!models.has(aircraftKey)) {
            models.set(aircraftKey, { key: aircraftKey, name: aircraftName, options: {}, selectableAddons: [], liveries: [] });
        }
        const model = models.get(aircraftKey);
        const databaseAlias = aircraftKey === '747-300' && operator === 'South African Airways' ? 'SSA' : liveryName;
        let livery = model.liveries.find(item => normalize(item.name) === normalize(databaseAlias) &&
            (!item.displayName || normalize(item.displayName) === normalize(liveryName)));
        if (!livery) {
            livery = { name: liveryName };
            model.liveries.push(livery);
        }
        livery.displayName = liveryName;
        if (operator) livery.operator = operator;
        if (callsign) livery.callsign = callsign;
        if (typeof row.id === 'string') {
            livery.aliases = [...new Set([...(livery.aliases || []), row.id])];
        }
    }

    const operators = new Map();
    for (const { liveries } of models.values()) {
        for (const { callsign, operator } of liveries) {
            const key = normalize(callsign);
            if (!key || !operator) continue;
            if (!operators.has(key)) operators.set(key, new Set());
            operators.get(key).add(operator);
        }
    }
    for (const { liveries } of models.values()) {
        for (const livery of liveries) {
            const matches = operators.get(normalize(livery.callsign));
            if (!livery.operator && matches?.size === 1) livery.operator = matches.values().next().value;
        }
    }
    return [...models.values()];
}

let current = mergePublicLiveries(snapshot);
let refreshAfter = 0;
let pending;

export function getLiveryCatalog() {
    if (Date.now() < refreshAfter) return Promise.resolve(current);
    pending ??= (async () => {
        try {
            const response = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
            if (!response.ok) throw new Error('Public livery feed unavailable');
            const data = await response.json();
            if (data.ok !== true || !Array.isArray(data.liveries) || !data.liveries.length) {
                throw new Error('Invalid public livery listing');
            }
            current = mergePublicLiveries(data.liveries);
            refreshAfter = Date.now() + refreshInterval;
        } catch {
            refreshAfter = Date.now() + 30_000;
        } finally {
            pending = undefined;
        }
        return current;
    })();
    return pending;
}
