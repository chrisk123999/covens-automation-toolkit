import {Logging} from '../lib/_module.mjs';
import {actorUtils, regionUtils, tokenUtils} from '../utilities/_module.mjs';
/**
 * Whether moving this token drags a grappled creature at extra cost.
 * `flags.cat.grappleDrag.freeSizeOffset` waives it for creatures up to that many sizes larger than the mover.
 * @param {foundry.documents.TokenDocument} token Token moving.
 * @returns {boolean}
 */
function draggingCost(token) {
    const actor = token.actor;
    if (!actor?.effects.some(effect => effect.flags.cat?.identifier === 'grappleSource')) return false;
    if (game.settings.get('dnd5e', 'movementAutomation') === 'none') return false;
    const size = actorUtils.getSize(actor);
    const modern = game.settings.get('dnd5e', 'rulesVersion') === 'modern';
    const freeSizeOffset = actor.flags.cat?.grappleDrag?.freeSizeOffset;
    return tokenUtils.getGrappled(token).some(other => {
        if (!other.actor) return false;
        const otherSize = actorUtils.getSize(other.actor);
        if (size - otherSize >= 2 || (modern && otherSize === 0)) return false;
        return freeSizeOffset === undefined || otherSize > size + Number(freeSizeOffset);
    });
}
function getMovementCostFunction(wrapped, options) {
    const costFunction = wrapped(options);
    if (!draggingCost(this.document)) return costFunction;
    return (from, to, distance, segment) => {
        const cost = costFunction(from, to, distance, segment);
        if (segment.actionConfig?.teleport || !Number.isFinite(cost)) return cost;
        return cost + distance;
    };
}
/**
 * Whether this token's whole space is inside an area of antimagic that moves along with it.
 * @param {foundry.documents.TokenDocument} token Token moving.
 * @returns {boolean}
 */
function carriesAntimagic(token) {
    const {x, y, width, height} = token.object.bounds;
    const corners = [{x: x + 1, y: y + 1}, {x: x + width - 1, y: y + 1}, {x: x + 1, y: y + height - 1}, {x: x + width - 1, y: y + height - 1}];
    return Array.from(token.attachments.regions).some(region => regionUtils.isAntimagic(region) && corners.every(point => region.polygonTree.testPoint(point)));
}
function constrainMovementPath(wrapped, ...args) {
    if (!carriesAntimagic(this.document)) return wrapped(...args);
    const edges = this.document.parent.walls.filter(wall => wall.edge && regionUtils.isMagical(fromUuidSync(wall.flags.cat?.pathRegion ?? '', {strict: false}))).map(wall => wall.edge);
    const moves = edges.map(edge => edge.move);
    edges.forEach(edge => edge.move = CONST.WALL_MOVEMENT_TYPES.NONE);
    try {
        return wrapped(...args);
    } finally {
        edges.forEach((edge, i) => edge.move = moves[i]);
    }
}
const patches = [
    {path: 'foundry.canvas.placeables.Token.prototype._getMovementCostFunction', fn: getMovementCostFunction},
    {path: 'foundry.canvas.placeables.Token.prototype.constrainMovementPath', fn: constrainMovementPath}
];
function patch(enabled) {
    for (const {path, fn} of patches) {
        Logging.addEntry(Logging.DEBUG, (enabled ? 'Patching: ' : 'Unpatching: ') + path, {force: enabled});
        if (enabled) libWrapper.register('cat', path, fn, 'WRAPPER');
        else libWrapper.unregister('cat', path);
    }
}
export default {
    patch
};
