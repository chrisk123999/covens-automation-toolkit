import {documentUtils, effectUtils, itemUtils, tokenUtils, workflowUtils} from '../utilities/_module.mjs';
import DialogApp, {dialogQueue} from '../applications/dialog.mjs';
import Auras from './auras.mjs';
import Logging from './logging.mjs';
import constants from './constants.mjs';
async function dialog({title, content, inputs, buttons, config}) {
    return await DialogApp.dialog(title, content, inputs, buttons, config);
}
async function queuedDialog({title, content, inputs, buttons, config}) {
    return await dialogQueue.showDialog(async (...args) => await DialogApp.dialog(...args), title, content, inputs, buttons, config);
}
function macroWarning({source, identifier, message, user}) {
    Logging.addMacroWarning(source, identifier, message, {user});
}
async function createEffects({uuid, effectDatas, effectOptions}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    const effects = await effectUtils.createEffects(document, effectDatas, {effectOptions});
    return effects.map(effect => effect.uuid);
}
async function deleteEmbeddedDocuments({uuid, type, ids, options}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    const documents = await documentUtils.deleteEmbeddedDocuments(document, type, ids, {options});
    return documents.map(document => document.uuid);
}
async function deleteDocument({uuid, options}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    await document.delete(options);
    return uuid;
}
async function deleteItemsByFlag({scope, key, value}) {
    return itemUtils.deleteWorldItemsByFlag(scope, key, value);
}
async function createEmbeddedDocuments({uuid, type, updates, options}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    const documents = await documentUtils.createEmbeddedDocuments(document, type, updates, options);
    return documents.map(document => document.uuid);
}
async function updateEmbeddedDocuments({uuid, type, updates, options}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    const documents = await documentUtils.updateEmbeddedDocuments(document, type, updates, options);
    return documents.map(document => document.uuid);
}
async function update({uuid, updates, options}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    await document.update(updates, options);
    return document.uuid;
}
async function setFlag({uuid, scope, key, value}) {
    const document = await fromUuid(uuid);
    if (!document) return;
    await document.setFlag(scope, key, value);
    return document.uuid;
}
async function createActor({actorData}) {
    const actor = await Actor.implementation.create(actorData);
    return actor.uuid;
}
async function getTokenImages({uuid}) {
    const actor = await fromUuid(uuid);
    return await actor?.getTokenImages();
}
async function createFolder({folderData}) {
    const folder = await Folder.create(folderData);
    return folder.id;
}
async function manualRoll({roll: rollData, label, info = [], damage = false, id, user, userId, mode}) {
    const ResolverClass = CONFIG.Dice.fulfillment.methods.cat?.resolver;
    if (!ResolverClass) return [];
    const roll = Roll.fromData(rollData);
    if (roll instanceof CONFIG.Dice.D20Roll) roll.d20;
    const resolver = new ResolverClass(roll);
    resolver._forcePrompt = true;
    const sender = game.users.get(userId);
    const clean = html => html ? foundry.utils.cleanHTML(String(html), {user: sender}) : html;
    if (label) resolver._remoteLabel = {label: clean(label.label), icon: clean(label.icon), sub: clean(label.sub)};
    resolver._batchDamage = damage;
    resolver._fulfillFor = user;
    resolver._fulfillMode = mode;
    resolver._peer = {user: game.users.get(userId), id};
    if (id) ResolverClass.active.set(id, resolver);
    if (info.some(Boolean)) {
        const terms = Roll.defaultImplementation.identifyFulfillableTerms(roll.terms);
        resolver._termInfo = new Map(terms.map((term, i) => [term, info[i]]).filter(([, entry]) => entry));
    }
    await resolver.awaitFulfillment();
    if (id) ResolverClass.active.delete(id);
    const results = resolver._submitted ? Roll.defaultImplementation.identifyFulfillableTerms(roll.terms).map(term => term.results.map(result => result.result)) : [];
    await resolver.close();
    return results;
}
async function closeDialog({id}) {
    await foundry.applications.instances.get(id)?.close();
}
async function manualRollCancel({id}) {
    await CONFIG.Dice.fulfillment.methods.cat?.resolver.active.get(id)?.close();
}
function manualRollPause({id, paused, left}) {
    CONFIG.Dice.fulfillment.methods.cat?.resolver.active.get(id)?.setTimerPaused(paused, left);
}
async function modifyBatch({operations}) {
    if (!operations || !operations.length) return [];
    const reconstructedOperations = await Promise.all(operations.map(async op => {
        if (op.parent) op.parent = await fromUuid(op.parent);
        return op;
    }));
    const results = await foundry.documents.modifyBatch(reconstructedOperations);
    return results.map(batch => batch.map(doc => doc.uuid));
}
async function moveToken({uuid, waypoints, options}) {
    const token = await fromUuid(uuid);
    if (!token) return;
    return await token.move(waypoints, options);
}
async function auraTurnEvent({tokenUuid, event, combatId, round, combatantId}) {
    await Auras.turnEvent(await fromUuid(tokenUuid), event, {combat: game.combats.get(combatId), round, combatantId});
}
async function updateTargets({ids}) {
    canvas.tokens?.setTargets(ids);
}
async function addFavorites({actorUuid, entityUuids}) {
    const actor = await fromUuid(actorUuid);
    if (!actor?.system.addFavorite) return;
    const entities = (await Promise.all(entityUuids.map(i => fromUuid(i)))).filter(Boolean);
    for (const entity of entities) {
        const type = entity.documentName;
        if (type === 'Item') {
            await actor.system.addFavorite({
                id: foundry.utils.buildRelativeUuid(entity, entity.actor),
                type: 'item'
            });
        } else if (type === 'Activity') {
            await actor.system.addFavorite({
                id: entity.relativeUUID,
                type: 'activity'
            });
        }
    }
}
async function removeFavorites({actorUuid, entityUuids}) {
    const actor = await fromUuid(actorUuid);
    if (!actor?.system.removeFavorite) return;
    const entities = (await Promise.all(entityUuids.map(i => fromUuid(i)))).filter(Boolean);
    for (const i of entities) {
        const type = i.documentName;
        if (type === 'Item') {
            await actor.system.removeFavorite(foundry.utils.buildRelativeUuid(i, i.actor));
        } else if (type === 'Activity') {
            await actor.system.removeFavorite(i.relativeUUID);
        }
    }
}
async function syntheticItemDataRoll({itemData, actorUuid, targetUuids, config, options, dialog, message, atLevel, consumeResources, spellSlot, fast}) {
    const actor = await fromUuid(actorUuid);
    const targets = targetUuids.map(t => fromUuidSync(t));
    const workflow = await workflowUtils.syntheticItemDataRoll(itemData, actor, targets, {config, options, dialog, message, atLevel, consumeResources, spellSlot, fast});
    return workflow?.getSafeMacroData();
}
async function syntheticActivityDataRoll({activityData, itemUuid, targetUuids, config, options, dialog, message, atLevel, consumeResources, spellSlot, fast}) {
    const item = await fromUuid(itemUuid);
    const targets = targetUuids.map(t => fromUuidSync(t));
    const workflow = await workflowUtils.syntheticActivityDataRoll(activityData, item, targets, {config, options, dialog, message, atLevel, consumeResources, spellSlot, fast});
    return workflow?.getSafeMacroData();
}
async function aimDestination({uuid, range, centerpoint, crosshairsConfig, requireSight, ignoreWalls, allowedPoints, sightTokenUuid, rangeTokenUuid}) {
    const token = await fromUuid(uuid);
    if (!token) return;
    const sightToken = sightTokenUuid ? await fromUuid(sightTokenUuid) : undefined;
    const rangeToken = rangeTokenUuid ? await fromUuid(rangeTokenUuid) : undefined;
    const destination = await tokenUtils.aimDestination(token, {range, centerpoint, rangeToken, crosshairsConfig, requireSight, ignoreWalls, allowedPoints, sightToken});
    if (!destination) return;
    return {x: destination.x, y: destination.y, elevation: destination.elevation, level: destination.level, cancelled: destination.cancelled};
}
async function remoteMacro({identifier, rules, source, macroData}, {timeout, user}) {
    let signal;
    if (timeout) {
        signal = AbortSignal.timeout(Math.max(timeout - 1000, 0));
        signal.deadline = Date.now() + timeout - 1000;
    }
    const key = `${source}|${identifier}|${rules}`;
    Logging.addEntry(Logging.DEBUG, `User ${user.name} (${user.id}) called a remote macro on ${game.user.name}'s (${game.user.id}) client. (${key})`);
    const entry = constants.macros.getFnMacros(source, rules, identifier, 'remote');
    if (!entry) return Logging.addMacroWarning(source, identifier, `Remote macro not found. (key) ${key}`);
    const errorData = {macroClass: {source, identifier, rules}, sender: user.id, receiver: game.user.id, scope: macroData};
    if (entry.macros.length === 1) {
        let result;
        const macro = entry.macros[0].macro;
        Logging.addEntry(Logging.DEBUG, `Executing Remote Macro: ${macro.name} from ${key}`);
        try { result = await macro({...macroData, signal}); }
        catch (e) { Logging.logMacroException(errorData, e); }
        return result;
    } else {
        const results = [];
        entry.macros = entry.macros.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        for (let i = 0; i < entry.macros.length; i++) {
            let result;
            const macro = entry.macros[i].macro;
            Logging.addEntry(Logging.DEBUG, `Executing Remote Macro ${i + 1} of ${entry.macros.length}: ${macro.name} from ${key}`);
            try { result = await macro({...macroData, signal}); }
            catch (e) { Logging.logMacroException(errorData, e); }
            results.push(result);
        }
        return results;
    }
}
async function rollHitDie({actorUuid, denomination, heal, spend, rollMode, message}) {
    const actor = await fromUuid(actorUuid);
    if (actor) return await actor.rollHitDie({denomination, modifyHitPoints: heal, modifyHitDice: spend}, {}, {create: message, rollMode});
}
function registerQueries() {
    const handlers = {
        aimDestination,
        createEffects,
        deleteEmbeddedDocuments,
        deleteDocument,
        deleteItemsByFlag,
        createEmbeddedDocuments,
        dialog,
        queuedDialog,
        updateEmbeddedDocuments,
        update,
        setFlag,
        createActor,
        getTokenImages,
        createFolder,
        manualRoll,
        closeDialog,
        manualRollCancel,
        manualRollPause,
        modifyBatch,
        moveToken,
        auraTurnEvent,
        updateTargets,
        addFavorites,
        removeFavorites,
        syntheticItemDataRoll,
        syntheticActivityDataRoll,
        macroWarning,
        remoteMacro,
        rollHitDie
    };
    for (const [name, fn] of Object.entries(handlers)) {
        globalThis.CONFIG.queries['cat.' + name] = fn;
    }
}
export default {
    createEffects,
    deleteEmbeddedDocuments,
    deleteDocument,
    deleteItemsByFlag,
    registerQueries,
    createEmbeddedDocuments,
    dialog,
    queuedDialog,
    updateEmbeddedDocuments,
    update,
    setFlag,
    createActor,
    getTokenImages,
    createFolder,
    manualRoll,
    modifyBatch,
    moveToken,
    updateTargets,
    addFavorites,
    removeFavorites,
    syntheticItemDataRoll,
    syntheticActivityDataRoll
};