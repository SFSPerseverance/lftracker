// Display catalog and airport labels from LegacyFlight Beta I in Roblox Studio.
const gameAircraft = [
  {
    "key": "1-11",
    "icao": "BA11",
    "name": "BAC 1-11",
    "liveries": [
      "AerLingus",
      "AerLingus2",
      "Aeroasia",
      "Aloha",
      "BEA",
      "BahamasAir",
      "Braniff",
      "BritishAirways",
      "BritishAirways2",
      "BritishAirways3",
      "BritishAirways4",
      "Cyprus",
      "Dubai",
      "FloridaExpress",
      "Halloween",
      "HomeLivery",
      "Legacy",
      "Philipine Airlines 4K",
      "Poko",
      "QuebecAir",
      "QuebecAir2",
      "QuebecAir3",
      "Ryanair",
      "Ryanair2",
      "SAS",
      "Subsnail",
      "Swissair",
      "UAE",
      "UsAir",
      "UsAir 4K",
      "ZBraniffBlue",
      "ZBraniffDarkGreen",
      "ZBraniffDarkblue",
      "ZBraniffEmerald",
      "ZBraniffLightBlue",
      "ZBraniffLightgreen",
      "ZBraniffLightyellow",
      "ZBraniffOrange",
      "ZBraniffPale",
      "ZBraniffPaleOrange",
      "ZBraniffRed",
      "ZBraniffYellowGreenish",
      "ZBraniffdarkorange"
    ]
  },
  {
    "key": "737",
    "icao": "B73",
    "name": "Boeing 737"
  },
  {
    "key": "737-100",
    "icao": "B731",
    "name": "Boeing 737-100",
    "liveries": [
      "AirCalifornia",
      "AmericaWest",
      "Ansett",
      "Avianca",
      "Boeing",
      "Condor",
      "Continental",
      "Lufthansa",
      "Nasa",
      "PeoplesExpress",
      "SingaporeAirlines",
      "SunInternational"
    ]
  },
  {
    "key": "737-200",
    "icao": "B732",
    "name": "Boeing 737-200",
    "liveries": [
      "ALOHA",
      "ANA",
      "AOSTA (personal livery)",
      "Aer Lingus",
      "Aerolineas Argentinas",
      "Air Berlin",
      "Air France",
      "Air Nauru",
      "AirFlorida",
      "AirFlorida X Singapore",
      "American",
      "Aviogenex",
      "BRAATHENS S.A.F.E",
      "CAAC",
      "CP",
      "Continental",
      "El Al",
      "Indian",
      "KLM",
      "Lan Chile (diff livery)",
      "Lan Chile (first livery)",
      "Lufthansa Classic",
      "Lufthansa Old",
      "Lufthansa Yellow",
      "MALÉV",
      "Olympic",
      "PHILIPPINES",
      "PIEDMONT",
      "PSA",
      "Pan Am",
      "Ryanair (2)",
      "Ryanair Christmas",
      "Southwest",
      "Southwest (w/Dallas Lovefield Heart)",
      "Thai",
      "Thai Air",
      "Thai Airways Company",
      "Thanksgiving",
      "Trans Aero",
      "USAir",
      "United"
    ]
  },
  {
    "key": "737-300",
    "icao": "B733",
    "name": "Boeing 737-300",
    "liveries": [
      "Air Berlin",
      "America West",
      "CAAC",
      "Condor",
      "Condor (1989)",
      "Emirates",
      "Emirates (duplicated)",
      "ICEAIR",
      "Iberia",
      "LAUDA AIR",
      "LONE STAR",
      "LOT",
      "Linjeflyg",
      "Lufthansa",
      "Lufthansa (1980)",
      "MALEV",
      "MONARCH",
      "Maersk",
      "Olympic",
      "Philipines",
      "SUNEXPRESS",
      "TAROM",
      "Transavia",
      "USAIR",
      "Ukraine International",
      "Yugoslav AIrlines"
    ]
  },
  {
    "key": "737-400",
    "icao": "B734",
    "name": "Boeing 737-400",
    "liveries": [
      "1 Gold",
      "1TISZA",
      "AIR BERLIN",
      "ALASKA",
      "BRITISH",
      "BRITISH (2)",
      "CSA Czech Republic",
      "Hapag-LLoyd",
      "KLM",
      "LOT",
      "LOT GOLD",
      "LUFTHANSA",
      "MAERSKAIR",
      "MALAYSIAN",
      "PIEDMONT1",
      "PIEDMONT2",
      "QANTAS",
      "Sunexpress",
      "Thai Int",
      "Turkish",
      "USair",
      "VASP"
    ]
  },
  {
    "key": "737-500",
    "icao": "B735",
    "name": "Boeing 737-500",
    "liveries": [
      "ANA",
      "CHINA SOUTHERN",
      "CSA Czech Republic",
      "Continental",
      "Indonesia",
      "LOT Polish AIrlines",
      "LUXAIR",
      "Linjeflyg",
      "Lufthansa",
      "Malaysian",
      "SAS",
      "SWA",
      "UNITED",
      "aer lingus"
    ]
  },
  {
    "key": "737-DEV",
    "icao": "B73D",
    "name": "Boeing 737-DEV",
    "liveries": [
      "ALASKA",
      "BRITISH",
      "FAC",
      "Hapag-LLoyd",
      "KLM",
      "LUFTHANSA",
      "LUFTHANSAMODERN",
      "MAERSKAIR",
      "MALAYSIAN",
      "Oceanic",
      "PIEDMONT1",
      "PIEDMONT2",
      "QANTAS",
      "Qatar",
      "RYANAIR",
      "Southwest",
      "USair",
      "VASP"
    ]
  },
  {
    "key": "747",
    "icao": "B74",
    "name": "Boeing 747"
  },
  {
    "key": "747-100",
    "icao": "B741",
    "name": "Boeing 747-100",
    "liveries": [
      "Aer Lingus",
      "Aer Lingus V1",
      "Aer Lingus V2",
      "Aer Lingus V3",
      "Air Canada",
      "Air Canada (Dual Stripe)",
      "Air Canada (Farewell)",
      "Air Canada (Global International Hybrid)",
      "Air France",
      "Air Jamaica",
      "Alitalia",
      "BOAC",
      "BoeingPrototype",
      "Braniff",
      "Flying Shark",
      "Iberia",
      "Japan Airlines",
      "Japan Airlines2",
      "Japan Asia Airways",
      "Japan Asia Airways v2",
      "United",
      "United Airline's \"Friendship\"",
      "Wardair Canada"
    ]
  },
  {
    "key": "747-200",
    "icao": "B742",
    "name": "Boeing 747-200",
    "liveries": [
      "ALITALIA",
      "ANA",
      "Aerolineas Argentinias",
      "Air Canada",
      "Air Canada (1990s)",
      "Air Canada (Air National Hybrid)",
      "Air Canada (Mumbai Singapore)",
      "Air France",
      "Air India",
      "Avianca",
      "BOAC",
      "British Airways",
      "CONDOR",
      "Canadian Pacific Airlines (Former Expo 86) (METALLIC!!!)",
      "Canadian Pacific Airlines (METALLIC!!!)",
      "Candain Pacific Airlines (Expo 86 Livery) (METALLIC!!!)",
      "Cathay Pacific",
      "Cathay Pacific (Spirit of HK)",
      "ELAL",
      "IBERIA",
      "Japan Airlines",
      "Koninklijke Luchtvaart Maatschappij",
      "Lan Chile",
      "Lufthansa",
      "Nippon",
      "Northwest Airlines",
      "Olympic",
      "PAN AM",
      "Philippine Airlines",
      "Phuket Air",
      "Scandinavian",
      "Singapore",
      "Swissair",
      "TWA (globe)",
      "TWA (v1)",
      "TWA (v2)",
      "Thai",
      "United (saul bass colors)",
      "United Airline's \"Friendship\"",
      "United V3",
      "Wardair Canada"
    ]
  },
  {
    "key": "747-200F",
    "icao": "B742",
    "name": "Boeing 747-200F",
    "liveries": [
      "Alitalia Cargo",
      "British Cargo",
      "Cargolux",
      "Federal Express (variation 1)",
      "Federal Express (variation 2)",
      "Federal Express (variation 3)",
      "Flying Tiger Line",
      "KLM cargo",
      "Korean Air Cargo",
      "Lufthansa Cargo",
      "Nippon Cargo",
      "Northwest Orient Cargo",
      "Thai",
      "UPS",
      "UPS (olympics)"
    ]
  },
  {
    "key": "747-300",
    "icao": "B743",
    "name": "Boeing 747-300",
    "liveries": [
      "Air France",
      "Air India",
      "AnsettAustralia",
      "Cathay Pacific",
      "Corsair",
      "Japan Air Lines",
      "KLM",
      "Korean Air",
      "LegacyFlight",
      "Qantas",
      "SSA",
      "Sabena",
      "South African Airways",
      "Swissair",
      "Thai Airways International"
    ]
  },
  {
    "key": "747-400",
    "icao": "B744",
    "name": "Boeing 747-400"
  },
  {
    "key": "747SP",
    "icao": "B74S",
    "name": "Boeing 747SP"
  },
  {
    "key": "757",
    "icao": "B75",
    "name": "Boeing 757"
  },
  {
    "key": "757-200",
    "icao": "B752",
    "name": "Boeing 757-200",
    "liveries": [
      "1",
      "1LegacyFlight",
      "Air Aruba",
      "America Trans Air PW (old)",
      "America Trans Air RB (new)",
      "America West (nevada)",
      "America West (new)",
      "America West (old)",
      "America West (phoenix suns)",
      "America West (teamwork)",
      "American Airlines",
      "BRITISH",
      "BRITISH (prolly better)",
      "CAAC",
      "CANADA 3000",
      "CONDOR",
      "DELTA",
      "EASTERN",
      "El Al",
      "Finnair",
      "ICEAIR",
      "LAPA",
      "LTU",
      "Monarch",
      "NASA",
      "NORTHWEST"
    ]
  },
  {
    "key": "A-10",
    "icao": "A10",
    "name": "A-10 Thunderbolt II",
    "liveries": [
      "GrayShark",
      "Green",
      "GreenShark",
      "Peanut"
    ]
  },
  {
    "key": "CL600",
    "icao": "CL600",
    "name": "Challenger 600",
    "liveries": [
      "CANADAIR",
      "RCAF",
      "TAG",
      "Thai"
    ]
  },
  {
    "key": "Falcon-20",
    "icao": "FA20",
    "name": "Falcon 20",
    "liveries": [
      "ALI Capitol",
      "Air France",
      "Audeli Air",
      "Bangko Sentral ng Pilipinas",
      "D-CITY",
      "EP-SEA",
      "F-GBTM",
      "F-GDLU",
      "F-GGBL",
      "F-WLKB",
      "Flightways",
      "G-BGOP",
      "HB-VJV",
      "I-CNEF",
      "ITC Aeroleasing",
      "Iraqi Airways",
      "Japan Airlines",
      "Lauda Air",
      "N200J",
      "OO-DOK",
      "PH-LPS",
      "Pan American World Airways",
      "Purolator Courier",
      "Republique de Djibouti",
      "Royal Australian Air Force",
      "Royal Australian Air Force (RAAF)",
      "Travelair (Travelair Fluggesellschaft mbH)",
      "Travelair Fluggesellschaft mbH",
      "Uni-Air International"
    ]
  },
  {
    "key": "Falcon-20F",
    "icao": "FA2F",
    "name": "Falcon 20F",
    "liveries": [
      "FR Aviation Limited",
      "Federal Express",
      "Reliant Airlines"
    ]
  },
  {
    "key": "Falcon-50",
    "icao": "FA50",
    "name": "Falcon 50",
    "liveries": [
      "BIRDMAN",
      "F-GTJF",
      "Feather Air",
      "N118FJ",
      "N17XX",
      "N50HN",
      "N67PW",
      "N852PA",
      "Porter",
      "VR-BMF",
      "YU-BNA",
      "Z-LINE"
    ]
  },
  {
    "key": "L1011",
    "icao": "L101",
    "name": "L-1011 TriStar",
    "liveries": [
      "1 Wes",
      "1LegacyFlight",
      "1MALÉV",
      "2Poko",
      "ATA",
      "AerLingus",
      "Aeroperú",
      "AirCanada",
      "AirFrance",
      "AirTransat",
      "AirTransatTheOtherOne",
      "AlgerianAirForce",
      "AngolaAirlines",
      "BWIA",
      "BritishAirtours",
      "BritishAirways",
      "BritishRAF",
      "CathayPacific",
      "Delta",
      "DragonAir",
      "DragonAirTheOtherOne",
      "Eastern",
      "Hawaiian",
      "LAM",
      "LTU",
      "PSA",
      "PanAm",
      "RoyalCanada",
      "RoyalJordanian",
      "Saudia",
      "StargazerNG",
      "StargazerOrbital",
      "TAP",
      "TWA",
      "TWA (globe)",
      "United",
      "Worldways"
    ]
  },
  {
    "key": "MD220",
    "icao": "MD19",
    "name": "McDonnell 119/220",
    "liveries": [
      "N119M",
      "N119MAlt",
      "N220N",
      "N4AZ",
      "PANAM"
    ]
  },
  {
    "key": "MiG-21",
    "icao": "MG21",
    "name": "MiG-21 Fishbed",
    "liveries": [
      "22+02 luftwaffe",
      "Egyptian Air Force",
      "Finnish Air Force",
      "Hungarian Air Force",
      "Polish Air Force",
      "Romanian Air Force",
      "Romanian Air Force 2",
      "Soviet Air",
      "Soviet Air 2"
    ]
  },
  {
    "key": "SantaSleigh",
    "icao": "SNTA",
    "name": "Santa's Sleigh"
  },
  {
    "key": "TBM700",
    "icao": "TBM7",
    "name": "TBM 700",
    "liveries": [
      "2-PLAY",
      "D-FAYX",
      "FACTORY",
      "N275LH",
      "N700CS",
      "N781TM",
      "N997JM"
    ]
  }
];
const gameAirports = [
  {
    "id": "TorontoIsland",
    "spawnPositions": 14,
    "x": 27054,
    "name": "Toronto Island (CYTC)",
    "z": 19271,
    "code": "CYTC"
  },
  {
    "id": "Courchevel",
    "spawnPositions": 4,
    "x": 11569.7109375,
    "name": "Courchevel (EFCV)",
    "z": 4065.8974609375,
    "code": "EFCV"
  },
  {
    "id": "PittMeadows",
    "spawnPositions": 15,
    "x": 552.3179931640625,
    "name": "Pitt Meadows (EYPK)",
    "z": -5566.4599609375,
    "code": "EYPK"
  },
  {
    "id": "Columbus",
    "spawnPositions": 39,
    "x": 20904.677734375,
    "name": "Rickenbacker ANGB  (KALB)",
    "z": -19581.15625,
    "code": "KALB"
  },
  {
    "id": "Budapest",
    "spawnPositions": 55,
    "x": -8049.82666015625,
    "name": "Budapest Ferihegy (LHBU)",
    "z": 6746.4658203125,
    "code": "LHBU"
  },
  {
    "id": "Wellington",
    "spawnPositions": 24,
    "x": -3546.2880859375,
    "name": "Wellington (NZWN)",
    "z": -21978.103515625,
    "code": "NZWN"
  },
  {
    "id": "AntonioNarino",
    "spawnPositions": 7,
    "x": 4013.7109375,
    "name": "Antonio Nariño (ZCAN)",
    "z": 8801.8974609375,
    "code": "ZCAN"
  },
  {
    "id": "KaiTak",
    "spawnPositions": 62,
    "x": 3924.7119140625,
    "name": "Kai Tak (ZVKT)",
    "z": 443.8970031738281,
    "code": "ZVKT"
  }
];

function getGameAircraft(aircraft) {
    const model = String(aircraft.airframe || '');
    const variant = String(aircraft.subtype || '');
    const icao = String(aircraft.icao || '').toUpperCase();
    const normalize = value => String(value).toLowerCase().replace(/[^a-z0-9]/g, '');
    const candidates = [model + variant, aircraft.aircraft_type].filter(Boolean).map(normalize);
    return gameAircraft.find(item => (candidates.includes(normalize(item.key)) || candidates.includes(normalize(item.name))) &&
        (variant || !icao || item.icao === icao)) ||
        gameAircraft.find(item => item.icao === icao && item.key !== '747-200F');
}

function getGameLivery(aircraft, model) {
    const reported = String(aircraft.livery || aircraft.airline || '').trim();
    if (!reported) return '';
    const normalize = value => value.toLowerCase().replace(/[\s_-]/g, '');
    return model?.liveries?.find(name => normalize(name) === normalize(reported)) || reported;
}
