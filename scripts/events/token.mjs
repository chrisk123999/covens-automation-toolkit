import {tokens} from '../handlers/_module.mjs';
import {constants, Events} from '../lib/_module.mjs';
function preDeleteToken(token, options, userId) {
    return tokens.preDeleteToken(token, options);
}
function preCreateToken(token, updates, options, userId) {
    return tokens.preCreateToken(token, options);
}
async function createToken(token, options, userId) {
    if (userId !== game.user.id || !token.actor) return;
    await new Events.MovementEvent(token, constants.movementPasses.tokenCreated, {options}).run();
}
async function deleteToken(token, options, userId) {
    if (userId !== game.user.id || !token.actor) return;
    await new Events.MovementEvent(token, constants.movementPasses.tokenDeleted, {options}).run();
}
export default {
    preDeleteToken,
    preCreateToken,
    createToken,
    deleteToken
};
