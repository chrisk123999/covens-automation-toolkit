import {actorUtils, dataUtils, distanceUtils, documentUtils, effectUtils, genericUtils, itemUtils, queryUtils, regionUtils, rollUtils, tokenUtils, workflowUtils} from '../utilities/_module.mjs';
import {constants, Events, Logging} from './_module.mjs';
const state = {
    ready: false,
    scenes: new Map(),
    canvasScene: null,
    dirty: new Map(),
    reconcile: false,
    diffs: new Map(),
    stamps: new Map(),
    writes: Promise.resolve(),
    queue: Promise.resolve(),
    loggedErrors: new Set()
};
const scheduleFlush = foundry.utils.debounce(() => enqueueWrite(flush), 50);
function logOnce(key, message) {
    if (state.loggedErrors.has(key)) return;
    state.loggedErrors.add(key);
    Logging.addEntry(Logging.ERROR, message, {force: true});
}
function isAuraEffect(effect) {
    return !!effect.flags.cat?.aura;
}
function getDescriptorMacros(document) {
    return (document.flags?.cat?.macros?.aura ?? []).map(entry => constants.macros.getFnMacros(entry.source, entry.rules, entry.identifier, 'aura', 'descriptor')).filter(Boolean);
}
function getDescriptors(document) {
    return getDescriptorMacros(document).flatMap(fnMacro => fnMacro.macros.flatMap(({macro}) => {
        try {
            return macro({document}) ?? [];
        } catch (error) {
            logOnce(document.uuid + '.' + fnMacro.identifier + '.descriptor', 'Aura descriptor ' + fnMacro.identifier + ' on ' + document.uuid + ' threw: ' + error.message);
            return [];
        }
    })).filter(descriptor => descriptor?.id);
}
function getActorDescriptors(actor) {
    const hosts = [];
    actor.items.forEach(item => {
        hosts.push(item);
        item.system.activities?.contents?.forEach(activity => hosts.push(activity));
    });
    for (const effect of actor.allApplicableEffects()) {
        if (isAuraEffect(effect) || !effect.active) continue;
        hosts.push(effect);
    }
    return hosts.flatMap(document => getDescriptors(document).map(descriptor => ({document, descriptor})));
}
function isHost(document) {
    return !!getDescriptorMacros(document).length;
}
function hasAuras(document) {
    if (isHost(document)) return true;
    if (document.documentName !== 'Item') return false;
    if (document.system.activities?.some(isHost)) return true;
    return document.effects.some(isHost);
}
function getHostItem(document) {
    if (document.documentName === 'Item') return document;
    if (document.documentName === 'Activity') return document.item;
    if (document.parent?.documentName === 'Item') return document.parent;
    const origin = effectUtils.getOriginSync(document);
    if (origin?.documentName === 'Item') return origin;
    if (origin?.item) return origin.item;
}
function getTemplate(document, descriptor) {
    if (!descriptor.effect) return;
    const sourceEffect = getHostItem(document)?.effects?.get(descriptor.effect);
    if (!sourceEffect) return;
    const effectData = sourceEffect.toObject();
    delete effectData._id;
    delete effectData._stats;
    delete effectData.duration;
    delete effectData.start;
    delete effectData.flags.cat?.macros?.aura;
    delete effectData.flags.cat?.specialDuration;
    delete effectData.flags.dae?.specialDuration;
    dataUtils.setOrigin(effectData, document);
    effectData.transfer = false;
    effectData.disabled = false;
    return effectData;
}
function createEntry(token, document, descriptor) {
    const hostItem = getHostItem(document);
    const key = token.id + '.' + document.uuid + '.' + descriptor.id;
    try {
        const radius = distanceUtils.toRangeUnits(token.parent, rollUtils.rollDiceSync(String(descriptor.radius ?? 0), {document, options: {maximize: true}}).total);
        const value = descriptor.value?.formula ? rollUtils.rollDiceSync(String(descriptor.value.formula), {document, options: {maximize: true}}).total : undefined;
        const template = getTemplate(document, descriptor);
        return {
            key,
            auraId: descriptor.id,
            token,
            document,
            descriptor,
            radius,
            value,
            template,
            magical: itemUtils.isMagical(hostItem) || !!template?.system?.magical,
            dispositions: descriptor.dispositions?.length ? descriptor.dispositions : ['all'],
            sourceDisable: descriptor.sourceDisable ?? [],
            targetDisable: descriptor.targetDisable ?? [],
            quietCreate: descriptor.enterOnCreate === false,
            spell: hostItem?.type === 'spell' ? hostItem : undefined,
            castLevel: documentUtils.getSavedCastData(document)?.castLevel
        };
    } catch (error) {
        logOnce(document.uuid + '.' + descriptor.id + '.descriptor', 'Invalid aura descriptor ' + descriptor.id + ' on ' + document.uuid + ': ' + error.message);
    }
}
function unindexToken(index, token) {
    const previousKeys = (index.sources.get(token.id) ?? []).map(entry => entry.key);
    previousKeys.forEach(key => index.entries.delete(key));
    index.sources.delete(token.id);
    return previousKeys;
}
function indexToken(index, token) {
    const previousKeys = unindexToken(index, token);
    if (!token.actor) return previousKeys;
    const entries = getActorDescriptors(token.actor).map(({document, descriptor}) => createEntry(token, document, descriptor)).filter(Boolean);
    if (!entries.length) return previousKeys;
    entries.forEach(entry => index.entries.set(entry.key, entry));
    index.sources.set(token.id, entries);
    return previousKeys;
}
const cellPointCache = new WeakMap();
function getCellPoints(token, position) {
    if (position) return computeCellPoints(token, {...token._source, ...position});
    const grid = token.parent.grid;
    const {x: tokenX, y: tokenY, elevation, width, height} = token._source;
    const cacheKey = tokenX + '|' + tokenY + '|' + elevation + '|' + width + '|' + height + '|' + grid.type + '|' + grid.size;
    const cached = cellPointCache.get(token);
    if (cached?.key === cacheKey) return cached.points;
    const points = computeCellPoints(token, token._source);
    cellPointCache.set(token, {key: cacheKey, points});
    return points;
}
function computeCellPoints(token, {x: tokenX, y: tokenY, elevation, width, height}) {
    const grid = token.parent.grid;
    const points = [];
    const startX = width >= 1 ? 0.5 : width / 2;
    const startY = height >= 1 ? 0.5 : height / 2;
    for (let x = startX; x < width; x++) {
        for (let y = startY; y < height; y++) {
            const point = grid.getCenterPoint({x: Math.round(tokenX + grid.size * x), y: Math.round(tokenY + grid.size * y)});
            points.push({x: point.x, y: point.y, elevation});
        }
    }
    return points;
}
function measure(token, target, {tokenPosition, targetPosition} = {}) {
    if (token === target) return 0;
    const grid = token.parent.grid;
    const targetPoints = getCellPoints(target, targetPosition);
    let distance = Infinity;
    for (const origin of getCellPoints(token, tokenPosition)) {
        for (const destination of targetPoints) {
            distance = Math.min(distance, grid.measurePath([origin, destination]).distance);
        }
    }
    return distance;
}
function isWallBlocked(token, target) {
    if (token === target || !canvas.ready || token.parent !== canvas.scene || !token.object) return false;
    const origin = token.getMovementOrigin(token._source);
    const destination = target.getMovementOrigin(target._source);
    if (token.object.checkCollision(destination, {origin, type: 'move', mode: 'any'})) return true;
    return !!token.parent.testSurfaceCollision(origin, destination, {level: token._source.level});
}
function runFilter(filter, document, scope, cache, label) {
    try {
        if (typeof filter === 'string') {
            const embedded = (document.flags.cat?.embeddedMacros ?? []).find(macro => macro.name === filter && macro.event === 'aura' && macro.pass === 'filter');
            const script = embedded?.macros?.[0]?.macro;
            if (!script) return false;
            if (cache.script !== script) {
                const {fn, argValues} = Events.CalledEvent.prototype.buildSyncScriptFunction(script, scope);
                Object.assign(cache, {script, fn, defaults: argValues.slice(0, argValues.length - Object.keys(scope).length)});
            }
            return !!cache.fn(...cache.defaults, ...Object.values(scope));
        }
        const rules = filter.rules ?? documentUtils.getRules(document) ?? 'all';
        const macro = constants.macros.getFnMacros(filter.source, rules, filter.identifier, 'aura', 'filter')?.macros?.[0]?.macro;
        if (!macro) return false;
        return !!macro(scope);
    } catch (error) {
        logOnce(document.uuid + '.' + label + '.filter', label + ' filter on ' + document.uuid + ' threw: ' + error.message);
        return false;
    }
}
function passesFilter(entry, target, distance) {
    const filter = entry.descriptor.filter;
    if (!filter) return true;
    entry.filterCache ??= {};
    return runFilter(filter, entry.document, {source: entry.token.actor, target: target.actor, sourceToken: entry.token, targetToken: target, descriptor: entry.descriptor, distance}, entry.filterCache, 'Aura ' + entry.auraId);
}
function testPair(entry, target, positions) {
    if (!target.actor) return;
    if (entry.token === target && !entry.descriptor.includeSelf) return;
    if (!entry.dispositions.includes('all')) {
        const isEnemy = tokenUtils.isEnemy(entry.token, target);
        if (!(entry.dispositions.includes('enemy') && isEnemy) && !(entry.dispositions.includes('ally') && !isEnemy)) return;
    }
    const distance = measure(entry.token, target, positions);
    if (distance > entry.radius) return;
    const {creatureTypes, invertCreatureTypes, sourceStatuses} = entry.descriptor;
    if (creatureTypes?.length && entry.token !== target && creatureTypes.includes(actorUtils.typeOrRace(target.actor)) === !!invertCreatureTypes) return;
    if (sourceStatuses?.length) {
        const active = sourceStatuses.filter(status => target.actor.statuses.has(status));
        if (!active.length || !actorUtils.hasStatusFromActor(target.actor, active, entry.token.actor)) return;
    }
    if (entry.descriptor.walls && isWallBlocked(entry.token, target)) return;
    if (entry.spell && entry.token !== target && regionUtils.isSpellWarded(target, entry.spell, entry.castLevel, entry.token)) return;
    if (!passesFilter(entry, target, distance)) return;
    return distance;
}
function addDirty(actor) {
    if (!actor || actor.inCompendium) return;
    state.dirty.set(actor.uuid, actor);
    scheduleFlush();
}
function markDirty(token, beforeKeys, members, {silent = false, force = false, enter = true} = {}) {
    const changed = beforeKeys.size !== members.size || [...members.keys()].some(key => !beforeKeys.has(key));
    if (!changed && !force) return;
    addDirty(token.actor);
    if (silent) return;
    const diff = state.diffs.get(token.uuid) ?? {token, entered: new Set(), exited: new Set()};
    members.forEach((distance, key) => {
        if (beforeKeys.has(key)) return;
        if (diff.exited.has(key)) diff.exited.delete(key);
        else if (enter) diff.entered.add(key);
    });
    beforeKeys.forEach(key => {
        if (members.has(key)) return;
        if (diff.entered.has(key)) diff.entered.delete(key);
        else diff.exited.add(key);
    });
    state.diffs.set(token.uuid, diff);
}
function computeTarget(index, token, {silent = false, enter = true} = {}) {
    const before = index.membership.get(token.id) ?? new Map();
    const members = new Map();
    index.sources.forEach(entries => entries.forEach(entry => {
        const distance = testPair(entry, token);
        if (distance !== undefined) members.set(entry.key, distance);
    }));
    if (members.size) index.membership.set(token.id, members);
    else index.membership.delete(token.id);
    markDirty(token, new Set(before.keys()), members, {silent, force: true, enter});
}
function computeSource(index, token, previousKeys = [], {reindex = false} = {}) {
    const entries = index.sources.get(token.id) ?? [];
    const keys = new Set([...previousKeys, ...entries.map(entry => entry.key)]);
    if (!keys.size) return;
    const quietKeys = reindex ? new Set(entries.filter(entry => entry.quietCreate && !previousKeys.includes(entry.key)).map(entry => entry.key)) : new Set();
    index.scene.tokens.forEach(target => {
        const members = index.membership.get(target.id) ?? new Map();
        const before = new Set(members.keys());
        let touched = false;
        keys.forEach(key => {
            if (members.delete(key)) touched = true;
        });
        entries.forEach(entry => {
            const distance = testPair(entry, target);
            if (distance === undefined) return;
            members.set(entry.key, distance);
            touched = true;
        });
        if (!touched) return;
        if (members.size) index.membership.set(target.id, members);
        else index.membership.delete(target.id);
        const quiet = quietKeys.size ? [...members.keys()].filter(key => quietKeys.has(key) && !before.has(key)) : [];
        markDirty(target, quiet.length ? new Set([...before, ...quiet]) : before, members, {force: previousKeys.length > 0 || quiet.length > 0});
    });
}
function buildIndex(scene) {
    const index = {scene, entries: new Map(), sources: new Map(), membership: new Map()};
    state.scenes.set(scene.id, index);
    scene.tokens.forEach(token => indexToken(index, token));
    scene.tokens.forEach(token => computeTarget(index, token, {silent: true}));
    return index;
}
function isWorldScene(scene) {
    return !!scene && !scene.inCompendium && game.scenes.get(scene.id) === scene;
}
function getCombatScenes(combat) {
    if (combat.scene) return [combat.scene];
    return Array.from(new Set(combat.combatants.map(combatant => combatant.token?.parent).filter(Boolean)));
}
function isCountedScene(scene) {
    if (!scene || scene.flags.cat?.disableAuras) return false;
    const inCombat = game.combats.some(combat => combat.started && getCombatScenes(combat).includes(scene));
    if (game.settings.get('cat', 'auraCombatOnly')) return inCombat;
    return scene.active || scene === state.canvasScene || inCombat;
}
function ensureIndex(scene) {
    if (!isWorldScene(scene)) return;
    return state.scenes.get(scene.id) ?? buildIndex(scene);
}
function isPlaced(token) {
    return token.parent?.tokens.get(token.id) === token;
}
function getTokens(actor, {linked = false} = {}) {
    if (actor.inCompendium) return [];
    return actor.getDependentTokens({linked}).filter(token => isPlaced(token) && isWorldScene(token.parent));
}
function isSourceActor(tokens) {
    return tokens.some(token => state.scenes.get(token.parent.id)?.sources.has(token.id));
}
function refreshTokens(tokens, {reindex = false, enter = true} = {}) {
    tokens.forEach(token => {
        const index = ensureIndex(token.parent);
        if (!index) return;
        if (reindex) computeSource(index, token, indexToken(index, token), {reindex: true});
        else if (index.sources.has(token.id)) computeSource(index, token);
        computeTarget(index, token, {enter});
    });
}
function isEnabled(entry, actor) {
    if (!entry.token.actor) return false;
    if (entry.sourceDisable.some(status => entry.token.actor.statuses.has(status))) return false;
    if (entry.magical && (entry.token.actor.statuses.has('antimagic') || actor.statuses.has('antimagic'))) return false;
    return !entry.targetDisable.some(status => actor.statuses.has(status));
}
function isCurrent(entry, current) {
    return !!current && current.source === entry.token.uuid && current.host === entry.document.uuid;
}
function isBetter(candidate, best, currents) {
    if (candidate.entry.descriptor.value?.stacking === 'highest' && candidate.entry.value !== best.entry.value) return candidate.entry.value > best.entry.value;
    const current = currents?.get(candidate.entry.auraId);
    if (isCurrent(candidate.entry, current)) return true;
    if (isCurrent(best.entry, current)) return false;
    if (candidate.distance !== best.distance) return candidate.distance < best.distance;
    return candidate.entry.key < best.entry.key;
}
function pickWinners(candidates, currents) {
    const groups = new Map();
    candidates.forEach(candidate => {
        const best = groups.get(candidate.entry.auraId);
        if (best && !isBetter(candidate, best, currents)) return;
        groups.set(candidate.entry.auraId, candidate);
    });
    return groups;
}
function getWinners(actor) {
    const currents = new Map(actor.effects.filter(isAuraEffect).map(effect => [effect.flags.cat.aura.key, effect.flags.cat.aura]));
    const candidates = [];
    getTokens(actor, {linked: true}).filter(token => isCountedScene(token.parent)).forEach(token => {
        const index = state.scenes.get(token.parent.id);
        index?.membership.get(token.id)?.forEach((distance, key) => {
            const entry = index.entries.get(key);
            if (entry?.template && isEnabled(entry, actor)) candidates.push({entry, distance});
        });
    });
    return pickWinners(candidates, currents);
}
function buildEffectData(entry) {
    const effectData = genericUtils.deepClone(entry.template);
    if (entry.value !== undefined) {
        effectData.system?.changes?.forEach(change => {
            if (typeof change.value === 'string') change.value = change.value.replaceAll('@auraValue', String(entry.value));
        });
    }
    genericUtils.setProperty(effectData, 'flags.cat.aura', {key: entry.auraId, source: entry.token.uuid, host: entry.document.uuid, value: entry.value ?? null});
    return effectData;
}
function isSameEffect(effect, effectData) {
    return foundry.utils.isEmpty(foundry.utils.diffObject(effect.toObject(), effectData));
}
function isWritable(actor) {
    if (actor.inCompendium) return false;
    if (actor.isToken) return !!actor.token && isPlaced(actor.token) && isWorldScene(actor.token.parent);
    return game.actors.get(actor.id) === actor;
}
function getSyncOperations(actor, {legacy = false} = {}) {
    if (!isWritable(actor)) return [];
    const desired = new Map(Array.from(getWinners(actor).entries()).map(([auraId, {entry}]) => [auraId, buildEffectData(entry)]));
    const kept = new Set();
    const deletes = [];
    const updates = [];
    actor.effects.forEach(effect => {
        if (legacy && effect.flags.cat?.auraEffect) {
            deletes.push(effect.id);
            return;
        }
        const aura = effect.flags.cat?.aura;
        if (!aura) return;
        const effectData = desired.get(aura.key);
        if (!effectData || kept.has(aura.key)) {
            deletes.push(effect.id);
            return;
        }
        kept.add(aura.key);
        if (!isSameEffect(effect, effectData)) updates.push({...effectData, _id: effect.id});
    });
    const creates = Array.from(desired.entries()).filter(([auraId]) => !kept.has(auraId)).map(([, effectData]) => effectData);
    const operations = [];
    if (deletes.length) operations.push({action: 'delete', documentName: 'ActiveEffect', ids: deletes, parent: actor});
    if (updates.length) operations.push({action: 'update', documentName: 'ActiveEffect', updates, parent: actor});
    if (creates.length) operations.push({action: 'create', documentName: 'ActiveEffect', data: creates, parent: actor});
    return operations;
}
function getReconcileActors() {
    const hasOutput = effects => effects?.some(effect => isAuraEffect(effect) || effect.flags.cat?.auraEffect);
    const actors = game.actors.filter(actor => hasOutput(actor.effects));
    game.scenes.forEach(scene => scene.tokens.forEach(token => {
        if (!token.actorLink && token.actor && hasOutput(token.delta?.effects)) actors.push(token.actor);
    }));
    return actors;
}
function emitDiffs() {
    if (!state.diffs.size) return;
    const diffs = Array.from(state.diffs.values()).filter(diff => isCountedScene(diff.token.parent) && (diff.entered.size || diff.exited.size)).map(diff => {
        const entries = state.scenes.get(diff.token.parent?.id)?.entries;
        return {
            token: diff.token,
            entered: Array.from(diff.entered).map(key => entries?.get(key)).filter(Boolean),
            exited: Array.from(diff.exited).map(key => entries?.get(key)).filter(Boolean)
        };
    });
    state.diffs.clear();
    if (!diffs.length) return;
    membershipTriggers(diffs);
}
async function flush() {
    emitDiffs();
    const legacy = state.reconcile;
    state.reconcile = false;
    if (legacy) getReconcileActors().forEach(actor => addDirty(actor));
    const dirty = Array.from(state.dirty.values());
    state.dirty.clear();
    const operations = dirty.flatMap(actor => getSyncOperations(actor, {legacy}));
    if (!operations.length) return;
    const failure = await writeBatch(operations);
    if (!failure) return;
    Logging.addEntry(Logging.WARNING, 'Batched aura effect sync failed, retrying per actor: ' + failure);
    await Promise.all(dirty.map(async actor => {
        const actorOperations = getSyncOperations(actor, {legacy});
        if (!actorOperations.length) return;
        const actorFailure = await writeBatch(actorOperations);
        if (actorFailure) Logging.addEntry(Logging.ERROR, 'Aura effect sync failed for ' + actor.name + ': ' + actorFailure, {force: true});
    }));
}
async function writeBatch(operations) {
    try {
        const results = await foundry.documents.modifyBatch(operations);
        if (results.length !== operations.length) return 'batch cancelled';
    } catch (error) {
        return error.message;
    }
}
function enqueueWrite(callback) {
    state.writes = state.writes.then(callback).catch(error => Logging.addEntry(Logging.ERROR, 'Aura effect sync failed: ' + error.message, {force: true}));
    return state.writes;
}
function reconcile() {
    if (!queryUtils.isTheGM() || !state.ready) return;
    game.scenes.forEach(scene => ensureIndex(scene));
    state.reconcile = true;
    return enqueueWrite(flush);
}
function rebuild() {
    if (!queryUtils.isTheGM()) return;
    state.ready = true;
    state.canvasScene = canvas.ready ? canvas.scene : null;
    game.scenes.forEach(scene => buildIndex(scene));
    return reconcile();
}
function release() {
    if (!state.ready) return;
    state.ready = false;
    state.scenes.clear();
    state.dirty.clear();
    state.diffs.clear();
}
function viewScene(scene) {
    const scenes = new Set([state.canvasScene, scene].filter(isWorldScene));
    state.canvasScene = scene;
    scenes.forEach(scene => buildIndex(scene));
    resyncScenes(scenes);
    return reconcile();
}
function resyncScenes(scenes) {
    if (!queryUtils.isTheGM() || !state.ready) return;
    scenes.forEach(scene => {
        if (isWorldScene(scene)) scene.tokens.forEach(token => addDirty(token.actor));
    });
}
function indexScene(scene) {
    if (isWorldScene(scene)) buildIndex(scene);
}
function forgetScene(scene) {
    if (scene.inCompendium) return;
    const index = state.scenes.get(scene.id);
    if (!index || index.scene !== scene) return;
    state.scenes.delete(scene.id);
    index.membership.forEach((members, tokenId) => {
        const token = scene.tokens.get(tokenId);
        if (token?.actorLink) addDirty(token.actor);
    });
}
function removeToken(token) {
    if (!isWorldScene(token.parent)) return;
    const index = state.scenes.get(token.parent.id);
    if (!index) return;
    computeSource(index, token, unindexToken(index, token));
    const before = index.membership.get(token.id);
    index.membership.delete(token.id);
    if (before) markDirty(token, new Set(before.keys()), new Map());
}
function refreshItemActor(item, {touched = true} = {}) {
    const isHost = touched && hasAuras(item);
    const actor = item.actor;
    if (!actor) return;
    const tokens = getTokens(actor);
    if (!tokens.length) return;
    if (!isHost && !isSourceActor(tokens)) return;
    refreshTokens(tokens, {reindex: true});
}
function refreshEffect(effect) {
    const isOutput = isAuraEffect(effect);
    const actor = effectUtils.getActor(effect);
    if (!actor) return;
    const tokens = getTokens(actor);
    if (isOutput && !effect.statuses.size) {
        addDirty(actor);
        return refreshTokens(tokens);
    }
    if (!tokens.length) return;
    const causesSuppression = effect.statuses.has('antimagic');
    const isHost = !isOutput && (hasAuras(effect) || (effect.parent?.documentName === 'Item' && hasAuras(effect.parent)));
    refreshTokens(tokens, {reindex: isHost || causesSuppression || isSourceActor(tokens), enter: false});
    refreshFiltered(tokens);
}
function refreshFiltered(tokens) {
    new Set(tokens.map(token => token.parent)).forEach(scene => {
        const index = state.scenes.get(scene.id);
        if (!index || ![...index.entries.values()].some(entry => entry.descriptor.filter)) return;
        scene.tokens.forEach(token => {
            if (!tokens.includes(token)) computeTarget(index, token, {enter: false});
        });
    });
}
function refreshActor(actor) {
    const tokens = getTokens(actor);
    if (!tokens.length) return;
    refreshTokens(tokens, {reindex: isSourceActor(tokens)});
}
function removeActor(actor) {
    if (actor.inCompendium) return;
    state.scenes.forEach(index => index.scene.tokens.forEach(token => {
        if (token.actorId === actor.id) removeToken(token);
    }));
}
function getTriggerActivity(entry, reference) {
    const document = entry.document;
    if (!reference) return document.documentName === 'Activity' ? document : undefined;
    const item = getHostItem(document);
    if (!item?.system.activities) return;
    return item.system.activities.get(reference) ?? itemUtils.getActivityByIdentifier(item, reference);
}
function getTokenCombat(token) {
    return game.combats.find(combat => combat.started && combat.combatants.some(combatant => combatant.sceneId === token.parent?.id && (combatant.tokenId === token.id || (token.actorLink && combatant.actorId === token.actorId))));
}
function getTurnKey(combat, round = combat?.round, combatantId = combat?.combatant?.id) {
    if (!combat?.started) return;
    return combat.id + '.' + round + '.' + combatantId;
}
function linkedPeerMemberships(token) {
    if (!token.actorLink) return [];
    const membership = state.scenes.get(token.parent?.id)?.membership;
    return token.parent.tokens.filter(other => other.id !== token.id && other.actorLink && other.actorId === token.actorId).map(other => membership?.get(other.id)).filter(Boolean);
}
function pickTriggered(target, candidates, event) {
    if (!target.actor) return [];
    const eligible = candidates.filter(({entry}) => entry.descriptor.triggers?.some(trigger => trigger.event === event) && isEnabled(entry, target.actor));
    const stacks = ({entry}) => entry.descriptor.triggers.some(trigger => trigger.event === event && trigger.stack);
    return [...eligible.filter(stacks), ...pickWinners(eligible.filter(candidate => !stacks(candidate))).values()].map(candidate => candidate.entry);
}
async function runTriggers(target, entries, event, turnKey) {
    for (const entry of entries) {
        for (const trigger of entry.descriptor.triggers.filter(trigger => trigger.event === event)) {
            if (!target.actor || !isPlaced(target)) return;
            if (!entry.token.actor || !isPlaced(entry.token)) continue;
            const activity = getTriggerActivity(entry, trigger.activity);
            if (!activity) {
                logOnce(entry.document.uuid + '.' + entry.auraId + '.trigger.' + trigger.activity, 'Aura trigger activity ' + trigger.activity + ' not found for ' + entry.auraId + ' on ' + entry.document.uuid);
                continue;
            }
            if (!activity.item?.actor?.items.has(activity.item.id)) continue;
            if (trigger.oncePerCombat && !turnKey) continue;
            const limitKey = trigger.oncePerCombat ? turnKey.split('.')[0] : trigger.oncePerTurn ? turnKey : undefined;
            if (limitKey) {
                const stampKey = entry.key + '.' + (target.actorLink ? target.actorId : target.id) + '.' + activity.id;
                if (state.stamps.get(stampKey) === limitKey) continue;
                state.stamps.set(stampKey, limitKey);
            }
            await workflowUtils.syntheticActivityRoll(activity, [target]);
        }
    }
}
function enqueue(callback) {
    state.queue = state.queue.then(callback).catch(error => Logging.addEntry(Logging.ERROR, 'Aura trigger failed: ' + error.message, {force: true}));
    return state.queue;
}
function membershipTriggers(diffs) {
    if (!queryUtils.isTheGM()) return;
    diffs.forEach(({token, entered, exited}) => {
        const turnKey = getTurnKey(getTokenCombat(token));
        const members = state.scenes.get(token.parent?.id)?.membership.get(token.id);
        const peers = linkedPeerMemberships(token);
        const peerInside = entry => peers.some(peer => peer.has(entry.key));
        const enterEntries = pickTriggered(token, entered.filter(entry => !peerInside(entry)).map(entry => ({entry, distance: members?.get(entry.key) ?? Infinity})), constants.auraTriggers.enter);
        const exitEntries = pickTriggered(token, exited.filter(entry => !peerInside(entry)).map(entry => ({entry, distance: Infinity})), constants.auraTriggers.exit);
        if (enterEntries.length) enqueue(() => runTriggers(token, enterEntries, constants.auraTriggers.enter, turnKey));
        if (exitEntries.length) enqueue(() => runTriggers(token, exitEntries, constants.auraTriggers.exit, turnKey));
    });
}
async function turnEvent(token, event, {combat, round, combatantId} = {}) {
    if (!token?.parent) return;
    if (!queryUtils.isTheGM()) return await queryUtils.query('auraTurnEvent', queryUtils.gmUser(), {tokenUuid: token.uuid, event, combatId: combat?.id, round, combatantId}, 300000);
    if (!state.ready) return;
    const index = ensureIndex(token.parent);
    const members = index?.membership.get(token.id);
    if (!members) return;
    const candidates = Array.from(members.entries()).map(([key, distance]) => ({entry: index.entries.get(key), distance})).filter(candidate => candidate.entry);
    const entries = pickTriggered(token, candidates, event);
    if (!entries.length) return;
    const turnKey = getTurnKey(combat, round, combatantId);
    await enqueue(() => runTriggers(token, entries, event, turnKey));
}
function samplePath(origin, waypoints, step) {
    const points = [];
    let previous = origin;
    for (const waypoint of waypoints) {
        const length = Math.hypot(waypoint.x - previous.x, waypoint.y - previous.y);
        const count = Math.max(1, Math.ceil(length / step));
        for (let i = 1; i <= count; i++) {
            const t = i / count;
            points.push({x: previous.x + (waypoint.x - previous.x) * t, y: previous.y + (waypoint.y - previous.y) * t, elevation: (previous.elevation ?? 0) + ((waypoint.elevation ?? previous.elevation ?? 0) - (previous.elevation ?? 0)) * t});
        }
        previous = waypoint;
    }
    points.pop();
    return points;
}
function passedEntries(pairs, path, origin, side) {
    return pairs.filter(({entry, target}) => {
        if (testPair(entry, target) !== undefined) return false;
        const at = position => side === 'target' ? {targetPosition: position} : {tokenPosition: position};
        if (testPair(entry, target, at(origin)) !== undefined) return false;
        return path.some(position => testPair(entry, target, at(position)) !== undefined);
    });
}
function passThrough(token, movement) {
    if (!queryUtils.isTheGM() || !state.ready || !isCountedScene(token.parent) || !movement?.origin || !movement.passed?.waypoints?.length) return;
    const index = state.scenes.get(token.parent.id);
    if (!index) return;
    const enterEntries = [...index.entries.values()].filter(entry => entry.descriptor.triggers?.some(trigger => trigger.event === constants.auraTriggers.enter));
    if (!enterEntries.length) return;
    const origin = {x: movement.origin.x, y: movement.origin.y, elevation: movement.origin.elevation};
    const path = samplePath(origin, movement.passed.waypoints, token.parent.grid.size / 2);
    if (!path.length) return;
    const turnKey = getTurnKey(getTokenCombat(token));
    const asTarget = passedEntries(enterEntries.filter(entry => entry.token !== token).map(entry => ({entry, target: token})), path, origin, 'target');
    const triggered = new Map(asTarget.length ? [[token, asTarget.map(({entry}) => entry)]] : []);
    const ownEntries = enterEntries.filter(entry => entry.token === token);
    if (ownEntries.length) {
        const grid = token.parent.grid;
        const reach = Math.max(...ownEntries.map(entry => entry.radius)) * token.parent.dimensions.distancePixels + grid.size * Math.max(token._source.width, token._source.height);
        const xs = [origin.x, ...path.map(point => point.x)];
        const ys = [origin.y, ...path.map(point => point.y)];
        const box = {left: Math.min(...xs) - reach, right: Math.max(...xs) + reach, top: Math.min(...ys) - reach, bottom: Math.max(...ys) + reach};
        const nearby = token.parent.tokens.filter(target => target !== token && target.actor && target._source.x + grid.size * target._source.width >= box.left && target._source.x <= box.right && target._source.y + grid.size * target._source.height >= box.top && target._source.y <= box.bottom);
        const pairs = nearby.flatMap(target => ownEntries.map(entry => ({entry, target})));
        passedEntries(pairs, path, origin, 'source').forEach(({entry, target}) => triggered.set(target, [...(triggered.get(target) ?? []), entry]));
    }
    triggered.forEach((entries, target) => {
        const picked = pickTriggered(target, entries.map(entry => ({entry, distance: 0})), constants.auraTriggers.enter);
        if (picked.length) enqueue(() => runTriggers(target, picked, constants.auraTriggers.enter, turnKey));
    });
}
function isReady() {
    return state.ready;
}
export default {
    getCombatScenes,
    runFilter,
    rebuild,
    release,
    reconcile,
    isReady,
    isWorldScene,
    viewScene,
    resyncScenes,
    indexScene,
    forgetScene,
    refreshTokens,
    removeToken,
    refreshItemActor,
    refreshEffect,
    refreshActor,
    removeActor,
    turnEvent,
    passThrough
};
