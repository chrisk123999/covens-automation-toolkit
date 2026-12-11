import {regionEvents} from '../events/_module.mjs';
import {effects, movement as movementHandler, regions} from '../handlers/_module.mjs';
import {constants, Events} from '../lib/_module.mjs';
import {actorUtils, genericUtils, queryUtils, regionUtils} from '../utilities/_module.mjs';
function trailWaypoints(token, follower, movement) {
    const grid = token.parent.grid.size;
    const toCenter = (point, doc) => ({x: point.x + doc.width * grid / 2, y: point.y + doc.height * grid / 2, elevation: point.elevation});
    const toCorner = point => ({x: point.x - follower.width * grid / 2, y: point.y - follower.height * grid / 2, elevation: point.elevation});
    const trail = [movement.origin, ...movement.passed.waypoints].map(point => toCenter(point, token));
    const end = trail.at(-1);
    const spacing = (Math.max(token.width, token.height) + Math.max(follower.width, follower.height)) / 2 * grid - 1;
    const samples = [];
    for (let i = 1; i < trail.length; i++) {
        const [from, to] = [trail[i - 1], trail[i]];
        const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (grid / 10)));
        for (let j = 0; j < steps; j++) samples.push({x: from.x + (to.x - from.x) * j / steps, y: from.y + (to.y - from.y) * j / steps, elevation: from.elevation, vertex: j === 0});
    }
    let index = 0;
    let target = follower.getSnappedPosition(toCorner(samples[0] ?? trail[0]));
    for (let i = samples.length - 1; i >= 0; i--) {
        const snapped = {...follower.getSnappedPosition(toCorner(samples[i])), elevation: samples[i].elevation};
        const center = toCenter(snapped, follower);
        if (Math.max(Math.abs(center.x - end.x), Math.abs(center.y - end.y)) < spacing) continue;
        [index, target] = [i, snapped];
        break;
    }
    const path = samples.slice(0, index).filter(sample => sample.vertex).map(sample => follower.getSnappedPosition(toCorner(sample)));
    return [...path, target].map(point => ({x: point.x, y: point.y, elevation: point.elevation ?? target.elevation ?? follower.elevation, action: 'catForce'}));
}
function rideWaypoints(follower, origin, waypoints, action) {
    const offset = {x: follower.x - origin.x, y: follower.y - origin.y, elevation: follower.elevation - origin.elevation};
    return waypoints.filter(point => !point.intermediate).map(point => ({x: point.x + offset.x, y: point.y + offset.y, elevation: point.elevation + offset.elevation, action, explicit: point.explicit, checkpoint: point.checkpoint}));
}
function getRiders(token) {
    return token.parent.tokens.filter(other => other !== token && other.actor && actorUtils.getEffects(other.actor).some(effect => effect.flags.cat?.follow?.mode === 'ride' && effect.flags.cat.follow.leader === token.uuid));
}
function rideTogether(token, movement, riders, action, teleport) {
    const path = [...movement.passed.waypoints, ...movement.pending.waypoints];
    const pick = ({x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint}) => ({x, y, elevation, width, height, depth, shape, level, action, snapped, explicit, checkpoint});
    const {method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions} = movement;
    const instructions = {[token.id]: {waypoints: path.filter(point => !point.intermediate).map(pick), method, autoRotate, showRuler, constrainOptions, terrainOptions, measureOptions}};
    for (const rider of riders) instructions[rider.id] = {waypoints: rideWaypoints(rider, movement.origin, path, teleport ? action : 'catForce'), autoRotate, showRuler: false, constrainOptions: {ignoreTokens: true, ignoreWalls: true, ignoreCost: true}};
    token.parent.moveTokens(instructions, {cat: {movement: {riders: riders.map(rider => rider.id)}}});
}
async function moveFollowers(token, movement, action, {teleport} = {}) {
    const dx = movement.destination.x - movement.origin.x;
    const dy = movement.destination.y - movement.origin.y;
    const dz = movement.destination.elevation - movement.origin.elevation;
    if (!dx && !dy && !dz) return;
    const forced = action === 'catForce';
    const dragged = new Set((token.actor ? actorUtils.getEffects(token.actor) : []).map(effect => movementHandler.getDragged(effect, token)).filter(Boolean));
    const follows = (effect, other) => effect.flags.cat?.follow?.leader === token.uuid && (effect.flags.cat.follow.mode === 'ride' || (!teleport && (!effect.flags.cat.grapple || (!forced && dragged.has(other)))));
    const rides = other => actorUtils.getEffects(other.actor).some(effect => effect.flags.cat?.follow?.leader === token.uuid && effect.flags.cat.follow.mode === 'ride');
    const followers = token.parent.tokens.filter(other => other !== token && other.actor && actorUtils.getEffects(other.actor).some(effect => follows(effect, other)));
    await Promise.all(followers.map(follower => {
        const riding = rides(follower);
        const options = {constrainOptions: {ignoreTokens: true, ignoreWalls: riding}, cat: {movement: {follow: true}}};
        const waypoints = riding ? rideWaypoints(follower, movement.origin, movement.passed.waypoints, teleport ? action : 'catForce') : trailWaypoints(token, follower, movement);
        if (queryUtils.hasPermission(follower, game.user.id)) return follower.move(waypoints, options);
        return queryUtils.query('moveToken', queryUtils.gmUser(), {uuid: follower.uuid, waypoints, options});
    }));
}
async function moveToken(token, movement, options, user) {
    if (user.id != game.user.id) return;
    const movementPromise = movement.animation.ended;
    const attachedRegions = token.attachments.regions;
    if (attachedRegions.size) {
        const dx = movement.destination.x - movement.origin.x;
        const dy = movement.destination.y - movement.origin.y;
        const tokenOldZ = movement.origin.elevation;
        const tokenNewZ = movement.destination.elevation;
        const dz = tokenNewZ - tokenOldZ;
        attachedRegions.forEach(region => {
            const currentAnchor = regionUtils.getShapeAnchor(region.shapes[0]);
            const currentBottom = region.elevation.bottom;
            const currentTop = region.elevation.top;
            const locationData = {
                oldX: currentAnchor.x - dx,
                oldY: currentAnchor.y - dy,
                oldBottom: isFinite(currentBottom) ? currentBottom - dz : currentBottom,
                oldTop: isFinite(currentTop) ? currentTop - dz : currentTop
            };
            regionEvents.doRegionMove(region, locationData, {movementPromise});
        });
    }
    if (!token.actor) return;
    const validTypes = ['npc', 'character', 'vehicle'];
    if (!validTypes.includes(token.actor.type)) return;
    const isFinalMovement = !movement.pending.waypoints.length;
    if (!movement.origin) return;
    const ignore = genericUtils.getProperty(options, 'cat.movement.ignore');
    const followed = genericUtils.getProperty(options, 'cat.movement.follow') || !!options.cat?.movement?.riders?.includes(token.id);
    const eventOptions = followed ? genericUtils.mergeObject(options, {cat: {movement: {follow: true}}}, {inplace: false}) : options;
    let skipMove = false;
    let previousRegions = token.parent.regions.filter(region => token.testInsideRegion(region, movement.origin));
    const action = movement.passed.waypoints.at(-1).action;
    const teleport = CONFIG.Token.movement.actions[action]?.teleport;
    const waypoints = [movement.origin, ...movement.passed.waypoints];
    await movementPromise;
    if (!ignore) {
        if (!skipMove) {
            await new Events.MovementEvent(token, constants.movementPasses.moved, {action, options: eventOptions, origin: movement.origin, teleport, waypoints}).run();
        }
        const currentRegions = Array.from(token.regions);
        const leavingRegions = previousRegions.filter(i => !currentRegions.includes(i));
        const enteringRegions = currentRegions.filter(i => !previousRegions.includes(i));
        const stayingRegions = previousRegions.filter(i => currentRegions.includes(i));
        const enteredAndLeftRegions = teleport ? [] : token.parent.regions.filter(region => !previousRegions.includes(region) && !currentRegions.includes(region) && token.segmentizeRegionMovementPath(region, waypoints).some(segment => segment.type === CONST.REGION_MOVEMENT_SEGMENTS.ENTER));
        await regions.updateRegionEffects(token, currentRegions);
        if (leavingRegions.length) {
            await regions.processRegionActivities(token, leavingRegions, constants.regionPasses.left);
            await new Events.RegionEvent(leavingRegions, constants.regionPasses.left, {tokens: [token]}).run();
        }
        if (enteringRegions.length) {
            await regions.processRegionActivities(token, enteringRegions, constants.regionPasses.enter);
            await new Events.RegionEvent(enteringRegions, constants.regionPasses.enter, {tokens: [token]}).run();
        }
        if (stayingRegions.length) {
            await regions.processRegionActivities(token, stayingRegions, constants.regionPasses.stay);
            await new Events.RegionEvent(stayingRegions, constants.regionPasses.stay, {tokens: [token]}).run();
        }
        if (enteredAndLeftRegions.length) {
            await regions.processRegionActivities(token, enteredAndLeftRegions, constants.regionPasses.passedThrough);
            await new Events.RegionEvent(enteredAndLeftRegions, constants.regionPasses.passedThrough, {tokens: [token]}).run();
        }
        const movedRegions = teleport ? [] : Array.from(new Set([...previousRegions, ...currentRegions, ...enteredAndLeftRegions]));
        if (movedRegions.length) await regions.processRegionActivities(token, movedRegions, constants.movementPasses.moved, {waypoints});
    }
    if (!followed && movement.passed.waypoints.at(-1)?.action !== 'fall') await effects.specialDurationMove(token.actor);
}
function preMoveToken(token, movement, options) {
    const cat = options.cat?.movement;
    if (cat?.follow || cat?.ignore || cat?.riders || !token.actor) return;
    const action = movement.passed.waypoints.at(-1)?.action;
    const teleport = CONFIG.Token.movement.actions[action]?.teleport;
    const ride = action !== 'catForce' && !teleport && actorUtils.getEffects(token.actor).find(effect => effect.flags.cat?.follow?.mode === 'ride');
    const mount = ride && fromUuidSync(ride.flags.cat.follow.leader, {strict: false});
    if (!mount || mount.parent !== token.parent) {
        const riders = getRiders(token);
        if (riders.length && riders.every(rider => rider.canUserModify(game.user, 'update'))) {
            rideTogether(token, movement, riders, action, teleport);
            return false;
        }
        moveFollowers(token, movement, action, {teleport});
        return;
    }
    if (!mount.object?.controlled) {
        const offset = {x: mount.x - movement.origin.x, y: mount.y - movement.origin.y, elevation: mount.elevation - movement.origin.elevation};
        const waypoints = [...movement.passed.waypoints, ...movement.pending.waypoints].filter(point => !point.intermediate).map(point => ({...mount.getSnappedPosition({x: point.x + offset.x, y: point.y + offset.y}), elevation: point.elevation + offset.elevation, action: point.action}));
        const moveOptions = {method: movement.method, autoRotate: movement.autoRotate, showRuler: movement.showRuler};
        if (queryUtils.hasPermission(mount, game.user.id)) mount.move(waypoints, moveOptions);
        else queryUtils.query('moveToken', queryUtils.gmUser(), {uuid: mount.uuid, waypoints, options: moveOptions});
    }
    return false;
}
export default {
    moveToken,
    preMoveToken
};
