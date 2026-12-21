const liveryLabels = {
    AirFlorida: 'Air Florida', 'AOSTA (personal livery)': 'Aosta', PHILIPPINES: 'Philippine Airlines',
    LOT: 'LOT Polish Airlines', 'LOT Polish AIrlines': 'LOT Polish Airlines', 'LOT GOLD': 'LOT Polish Airlines · Gold',
    MALEV: 'Malév', '1MALÉV': 'Malév', MALAYSIAN: 'Malaysia Airlines', Malaysian: 'Malaysia Airlines',
    'America Trans Air RB (new)': 'American Trans Air', ATA: 'American Trans Air',
    'CANADA 3000': 'Canada 3000', Breeze: 'Breeze Airways', spirit: 'Spirit Airlines',
    UAE: 'United Arab Emirates Air Force', AlgerianAirForce: 'Algerian Air Force',
    'Soviet Air': 'Soviet Air Force', 'Soviet Air 2': 'Soviet Air Force',
    StargazerNG: 'N140SC', StargazerOrbital: 'N140SC', N119MAlt: 'N119M',
    Generic: 'Unmarked', FACTORY: 'Unmarked', BoeingPrototype: 'Boeing',
    Linjeflyg: 'Linjeflyg', Aviogenex: 'Aviogenex', TAROM: 'TAROM', NASA: 'NASA',
    'Air Aruba': 'Air Aruba', 'Feather Air': 'Feather Air',
    'Hungarian Air Force': 'Hungarian Air Force', 'Polish Air Force': 'Polish Air Force'
};

export function liveryLabel(livery) {
    if (livery?.displayName) return livery.displayName;
    const name = livery?.name || '';
    const color = name.match(/dark\s*blue|dark\s*green|dark\s*orange|light\s*blue|light\s*green|light\s*yellow|pale\s*orange|yellow\s*green(?:ish)?|emerald|gold|gr[ae]y|green|orange|blue|red|yellow|white|black/i)?.[0];
    const shade = color && color.replace(/(dark|light|pale|yellow)\s*(?=blue|green|orange|yellow)/i, '$1 ').toLowerCase();
    const colorName = shade && shade[0].toUpperCase() + shade.slice(1);
    if (livery?.operator) return colorName && !livery.operator.toLowerCase().includes(shade)
        ? livery.operator + ' · ' + colorName : livery.operator;
    if (Object.hasOwn(liveryLabels, name)) return liveryLabels[name];
    const registration = /^(?:N\d{1,5}[A-Z]{0,2}|[A-Z0-9]{1,3}-[A-Z0-9]{2,6})$/;
    if (registration.test(livery?.callsign || '')) return livery.callsign;
    if (registration.test(name)) return name;
    return colorName || 'Unidentified operator';
}

export function liveryFilterLabels(livery) {
    const operator = livery.operator || liveryLabel(livery).split(' · ')[0];
    return operator.split(/\s+[x×]\s+/i).map(name => name.trim()).filter(Boolean);
}

const uploadOperatorPrefixes = {
    'America West Airlines': 'America West',
    'Braniff International': 'ZBraniff',
    'British Airways': 'British',
    'Piedmont Airlines': 'Piedmont',
    'Southwest Airlines': 'Southwest',
    'Trans World Airlines': 'TWA',
    'UPS Airlines': 'UPS'
};

export function uploadLiveryLabel(livery) {
    if (livery.displayName) return livery.displayName;
    const label = liveryLabel(livery);
    const operator = livery.operator;
    if (!operator) return label;

    const name = livery.name.trim();
    const compactOperator = operator.replace(/\s/g, '').toLowerCase();
    if (name.replace(/\s/g, '').toLowerCase() === compactOperator) return operator;

    const variantInParentheses = name.match(/\(([^()]+)\)$/)?.[1];
    const prefixes = [operator, uploadOperatorPrefixes[operator]].filter(Boolean);
    const prefixPattern = prefixes.map(prefix =>
        prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
    ).join('|');
    const matchedPrefix = name.match(new RegExp('^(?:' + prefixPattern + ')[\\s_-]*', 'i'))?.[0];
    const suffix = matchedPrefix && name.slice(matchedPrefix.length).trim();
    const variant = variantInParentheses || (label.startsWith(operator + ' · ') ? label.slice(operator.length + 3) : suffix);
    if (!variant) return label;

    const readable = variant.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^(?:v(?:ariation)?\s*)?(\d+)$/i, 'Variant $1');
    return operator + ' (' + readable[0].toUpperCase() + readable.slice(1) + ')';
}
