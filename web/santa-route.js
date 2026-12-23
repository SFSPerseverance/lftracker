// Horizontal positions exported from Workspace.SantaSystem.Waypoints.
// Gaps in waypoint numbering are intentional. Both Waypoint_24 parts are included.
const santaWaypoints = [
    [24630.06640625, 9665.1015625], // Waypoint_1
    [19433.5234375, 17451.2578125], // Waypoint_2
    [11647.359375, 32608.8046875], // Waypoint_3
    [2462.95751953125, 24480.6953125], // Waypoint_4
    [-6721.44384765625, 12113.8046875], // Waypoint_5
    [-14507.60546875, 17451.2578125], // Waypoint_6
    [-14680.150390625, 9665.1015625], // Waypoint_7
    [-16743.04296875, 480.69580078125], // Waypoint_8
    [-16005.150390625, -8703.703125], // Waypoint_9
    [-14507.60546875, -16489.875], // Waypoint_10
    [2462.95751953125, -23519.3125], // Waypoint_12
    [11647.359375, -21692.40625], // Waypoint_13
    [11322.98828125, -15799.728515625], // Waypoint_14
    [24636.06640625, -8703.703125], // Waypoint_15
    [14471.95703125, 480.69580078125], // Waypoint_16
    [20420.95703125, 13563.6953125], // Waypoint_17
    [21406.9296875, 7155.5009765625], // Waypoint_18
    [9526.3056640625, 14544.9541015625], // Waypoint_19
    [3992.5048828125, 15337.5732421875], // Waypoint_20
    [5023.732421875, 12237.68359375], // Waypoint_21
    [4251.0166015625, 14829.97265625], // Waypoint_22
    [4581.24609375, 9457.43359375], // Waypoint_23
    [-7612.16015625, 6290.79052734375], // Waypoint_24
    [-5266.6171875, 7250.59326171875], // Waypoint_24
    [-11347.2607421875, 7240.71728515625], // Waypoint_25
    [1448.5516357421875, -9358.6943359375], // Waypoint_27
    [12197.0654296875, -17693.57421875], // Waypoint_28
    [22120.00390625, -18134.78515625], // Waypoint_29
    [11509.7978515625, 4000.10693359375], // Waypoint_32
];
const santaFlightId = 'website-santa';
const santaSpeedKnots = 350;
const santaRouteSpeed = santaSpeedKnots * (1852 / 3600) / 1.6; // Studs per second.
const santaRoutePoints = santaWaypoints.flatMap(([x, z], index) => {
    const [prevX, prevZ] = santaWaypoints[(index + santaWaypoints.length - 1) % santaWaypoints.length];
    const [nextX, nextZ] = santaWaypoints[(index + 1) % santaWaypoints.length];
    const incoming = Math.hypot(prevX - x, prevZ - z);
    const outgoing = Math.hypot(nextX - x, nextZ - z);
    const inset = Math.min(1200, incoming / 4, outgoing / 4);
    if (!inset) return [[x, z]];

    const startX = (prevX - x) * inset / incoming;
    const startZ = (prevZ - z) * inset / incoming;
    const endX = (nextX - x) * inset / outgoing;
    const endZ = (nextZ - z) * inset / outgoing;
    // Sample a quadratic bend, then measure its segments for constant-speed movement.
    return Array.from({ length: 17 }, (_, step) => {
        const t = step / 16;
        const a = (1 - t) ** 2;
        const b = t ** 2;
        return [x + startX * a + endX * b, z + startZ * a + endZ * b];
    });
});
let santaRouteLength = 0;
const santaLegs = santaRoutePoints.map(([x, z], index) => {
    const [nextX, nextZ] = santaRoutePoints[(index + 1) % santaRoutePoints.length];
    const dx = nextX - x;
    const dz = nextZ - z;
    const start = santaRouteLength;
    santaRouteLength += Math.hypot(dx, dz);
    return { x, z, dx, dz, start, end: santaRouteLength };
});

function santaPositionAt(time) {
    const distance = (time / 1000 * santaRouteSpeed) % santaRouteLength;
    const leg = santaLegs.find(candidate => distance < candidate.end);
    const progress = (distance - leg.start) / (leg.end - leg.start);
    return { worldX: leg.x + leg.dx * progress, worldZ: leg.z + leg.dz * progress };
}

function santaMotionAt(time) {
    const position = santaPositionAt(time);
    const before = santaPositionAt(time - 500);
    const after = santaPositionAt(time + 500);
    const heading = Math.atan2(after.worldX - before.worldX, after.worldZ - before.worldZ) * 180 / Math.PI;
    return { ...position, heading: (heading + 360) % 360 };
}
