import {actorUtils, documentUtils} from '../utilities/_module.mjs';
function register() {
    CONFIG.Token.movement.actions.catForce = {
        label: 'CAT.Movement.Forced',
        icon: 'fa-solid fa-explosion',
        measure: false,
        canSelect: false,
        terrainAction: null,
        costMultiplier: 0
    };
    wrapCostFunctions();
}
function getDragged(effect, token) {
    const info = effect.flags.cat?.grapple;
    if (!info || info.drag === false || documentUtils.getIdentifier(effect) !== 'grappleSource') return;
    if (!game.settings.get('cat', 'grappleDrag')) return;
    return token.parent?.tokens.get(info.tokenId);
}
function isDragging(token) {
    if (!token.actor) return false;
    const size = actorUtils.getSize(token.actor);
    return actorUtils.getEffects(token.actor).some(effect => {
        const target = getDragged(effect, token)?.actor;
        if (!target) return false;
        const targetSize = actorUtils.getSize(target);
        if (size - targetSize >= 2) return false;
        return !(effect.flags.cat?.automation?.rules === '2024' && targetSize === 0);
    });
}
function wrapCostFunctions() {
    for (const [key, config] of Object.entries(CONFIG.Token.movement.actions)) {
        if (config.teleport || ['catForce', 'displace'].includes(key)) continue;
        const {costMultiplier = 1} = config;
        const original = config.getCostFunction ?? (() => cost => cost * costMultiplier);
        config.getCostFunction = (token, options) => {
            const cost = original(token, options);
            if (!isDragging(token)) return cost;
            return (terrainCost, from, to, distance, segment) => cost(terrainCost, from, to, distance, segment) + distance;
        };
    }
}
export default {
    register,
    getDragged
};
