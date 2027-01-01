import {summonEvents} from '../events/_module.mjs';
import summonBag from '../handlers/summonBag.mjs';
import {actorUtils, animationUtils, automationUtils, dialogUtils, distanceUtils, documentUtils, folderUtils, genericUtils, itemUtils, queryUtils, tokenUtils} from '../utilities/_module.mjs';
import {constants} from './_module.mjs';
export class SummonsManager {
    #summons = new Map();
    #deletingFolders = new Map();
    #deletingActors = new Set();
    #creatingRootFolder = null;
    #creatingOwnerFolders = new Map();
    static #manager;
    static create() {
        if (this.#manager) return this.#manager;
        const newManager = new SummonsManager();
        newManager.#init().catch(err => console.error(err));
        this.#manager = newManager;
        return this.#manager;
    }
    get summons() {
        return [...this.#summons.values()].filter(summon => game.actors.has(summon.actor?.id));
    }
    async #init() {
        const existingSummons = game.actors.filter(actor => actor.flags.cat?.summon);
        const resolvedSummons = (await Promise.all(existingSummons.map(actor => this.#resolve(actor)))).filter(Boolean);
        resolvedSummons.forEach(summon => this.#summons.set(summon.actor.id, summon));
        if (game.settings.get('cat', 'groupSummonsWithOwner')) ui.combat.render();
    }
    async register(actor) {
        if (!actor.flags.cat?.summon || this.#summons.has(actor.id)) return;
        const summon = await this.#resolve(actor);
        if (summon && !this.#summons.has(actor.id)) this.#summons.set(actor.id, summon);
    }
    unregister(actor) {
        this.#summons.delete(actor.id);
    }
    async #resolve(actor) {
        const summonData = actor.flags.cat.summon;
        const owner = await fromUuid(summonData.owner);
        const sourceActor = await fromUuid(summonData.sourceActor);
        const created = summonData.created;
        const duration = summonData.duration;
        const animation = summonData.animation;
        const sourceDocument = summonData.sourceDocument ? await fromUuid(summonData.sourceDocument) : undefined;
        const parent = summonData.parent ? await fromUuid(summonData.parent) : undefined;
        const sounds = summonData.sounds;
        const initiative = summonData.initiative;
        const dismissAtZero = summonData.dismissAtZero;
        const identifier = summonData.identifier;
        const placeAlpha = summonData.placeAlpha;
        if (!owner || !sourceActor || created === undefined) return;
        return new Summon(owner, sourceActor, created, {actor, duration, animation, parent, sourceDocument, sounds, initiative, dismissAtZero, identifier, placeAlpha});
    }
    async #getRootFolder() {
        let folder = game.folders.find(f => f.flags.cat?.summonFolder && f.type === 'Actor');
        if (folder) return folder;
        if (this.#creatingRootFolder) return this.#creatingRootFolder;
        const createPromise = folderUtils.createFolder({
            name: _loc('CAT.Summons.SummonFolder'),
            type: 'Actor',
            'flags.cat.summonFolder': true
        });
        this.#creatingRootFolder = createPromise;
        try {
            return await createPromise;
        } finally {
            this.#creatingRootFolder = null;
        }
    }
    async #getOwnerFolder(actor) {
        const rootFolder = await this.#getRootFolder();
        if (rootFolder.depth >= CONST.FOLDER_MAX_DEPTH) return rootFolder;
        let folder = game.folders.find(f => f.flags.cat?.summonOwner === actor.uuid && f.type === 'Actor');
        if (folder) return folder;
        if (this.#creatingOwnerFolders.has(actor.uuid)) return this.#creatingOwnerFolders.get(actor.uuid);
        const createPromise = folderUtils.createFolder({
            name: actor.name,
            type: 'Actor',
            folder: rootFolder.id,
            'flags.cat.summonOwner': actor.uuid
        });
        this.#creatingOwnerFolders.set(actor.uuid, createPromise);
        try {
            return await createPromise;
        } finally {
            this.#creatingOwnerFolders.delete(actor.uuid);
        }
    }
    async #pickTokenImage(sourceActor) {
        const images = game.user.hasPermission('FILES_BROWSE') ? await sourceActor.getTokenImages() : await queryUtils.query('getTokenImages', queryUtils.gmUser(), {uuid: sourceActor.uuid});
        return images?.length ? images[Math.floor(Math.random() * images.length)] : sourceActor.img;
    }
    async #prepareSidebarActor(summon, created = game.time.worldTime, {avatarImg, tokenImg, name, updates, animation, disposition, sourceDocument, sounds, items = [], size, scale, lockRotation, ring} = {}) {
        const sourceActor = await summon.getSourceActor();
        const actorData = sourceActor.toObject();
        if (actorData.prototypeToken.randomImg) {
            actorData.prototypeToken.randomImg = false;
            if (!tokenImg) actorData.prototypeToken.texture.src = await this.#pickTokenImage(sourceActor);
        }
        delete actorData._id;
        delete actorData.sort;
        updates ??= {};
        sounds ??= {};
        disposition ??= summon.ownerToken?.disposition ?? summon.owner.prototypeToken.disposition;
        genericUtils.setProperty(actorData, 'prototypeToken.disposition', disposition);
        if (items.length) {
            const injected = (await Promise.all(items.map(async itemInfo => this.#processItem(summon, itemInfo)))).filter(Boolean);
            const identifiers = new Set(injected.map(itemData => itemData.system?.identifier).filter(Boolean));
            updates.items = [...(updates.items ?? actorData.items).filter(itemData => !identifiers.has(itemData.system?.identifier)), ...injected];
        }
        if (size) {
            genericUtils.setProperty(actorData, 'system.traits.size', size);
            const sizeConfig = CONFIG.DND5E.actorSizes[size];
            genericUtils.setProperty(actorData, 'prototypeToken.width', sizeConfig.token ?? 1);
            genericUtils.setProperty(actorData, 'prototypeToken.height', sizeConfig.token ?? 1);
            genericUtils.setProperty(actorData, 'prototypeToken.texture.scaleX', sizeConfig.dynamicTokenScale ?? 1);
            genericUtils.setProperty(actorData, 'prototypeToken.texture.scaleY', sizeConfig.dynamicTokenScale ?? 1);
        }
        if (scale) {
            genericUtils.setProperty(actorData, 'prototypeToken.texture.scaleX', scale);
            genericUtils.setProperty(actorData, 'prototypeToken.texture.scaleY', scale);
        }
        if (lockRotation !== undefined) genericUtils.setProperty(actorData, 'prototypeToken.lockRotation', lockRotation);
        if (ring !== undefined) genericUtils.setProperty(actorData, 'prototypeToken.ring.enabled', ring);
        await summonEvents.preCreate(summon, updates);
        genericUtils.mergeObject(actorData, updates);
        if (avatarImg) actorData.img = avatarImg;
        tokenImg = animationUtils.resolveFile(tokenImg);
        if (tokenImg) genericUtils.setProperty(actorData, 'prototypeToken.texture.src', tokenImg);
        if (name) {
            actorData.name = name;
            genericUtils.setProperty(actorData, 'prototypeToken.name', name);
        }
        genericUtils.setProperty(actorData, 'prototypeToken.actorLink', true);
        actorData.ownership = summon.owner.toObject().ownership;
        actorData.folder = (await this.#getOwnerFolder(summon.owner)).id;
        genericUtils.setProperty(actorData, 'flags.cat.summon', {
            owner: summon.owner.uuid,
            sourceActor: sourceActor.uuid,
            created,
            duration: summon.duration,
            animation,
            parent: summon.parent?.uuid,
            sourceDocument: sourceDocument?.uuid,
            sounds,
            initiative: summon.initiative,
            dismissAtZero: summon.dismissAtZero,
            placeAlpha: summon.placeAlpha,
            identifier: summon.identifier,
            trackItems: true
        });
        const bagItemIds = await summonBag.addItems(summon, actorData);
        const actor = await actorUtils.createActor(actorData);
        if (actor && bagItemIds.length) await documentUtils.deleteEmbeddedDocuments(summon.owner, 'Item', bagItemIds);
        return actor;
    }
    #scaleItem(itemData, {damageNumber, damageDenomination, damageBonus, damageTypes, healingNumber, healingBonus, usesMax} = {}) {
        Object.values(itemData.system.activities ?? {}).forEach(activityData => {
            activityData.damage?.parts?.slice(0, 1).forEach(part => {
                if (damageNumber !== undefined) part.number = damageNumber;
                if (damageDenomination !== undefined) part.denomination = damageDenomination;
                if (damageBonus !== undefined) part.bonus = damageBonus;
                if (damageTypes) part.types = damageTypes;
            });
            if (activityData.healing) {
                if (healingNumber !== undefined) activityData.healing.number = healingNumber;
                if (healingBonus !== undefined) activityData.healing.bonus = healingBonus;
            }
        });
        if (usesMax === undefined) return;
        genericUtils.setProperty(itemData, 'system.uses.max', String(usesMax));
        genericUtils.setProperty(itemData, 'system.uses.spent', 0);
    }
    async #processItem(summon, itemInfo) {
        const {uuid, matchDC, matchAttack, description, equipped, attuned, method, prepared, usesMax, usesRecovery, usesRechargeFormula, name, scaling, identifier} = itemInfo;
        const itemData = uuid ? (await fromUuid(uuid))?.toObject() : genericUtils.duplicate(itemInfo);
        if (!itemData) return;
        delete itemData._id;
        if (name) itemData.name = name;
        if (identifier) genericUtils.setProperty(itemData, 'system.identifier', identifier);
        if (scaling) this.#scaleItem(itemData, scaling);
        if (description) itemData.system.description.value = description;
        if (Object.hasOwn(itemData.system, 'equipped') && equipped !== false) genericUtils.setProperty(itemData, 'system.equipped', true);
        if (attuned && itemData.system.attunement) genericUtils.setProperty(itemData, 'system.attuned', true);
        if (itemData.type === 'spell') {
            if (method) genericUtils.setProperty(itemData, 'system.method', method);
            genericUtils.setProperty(itemData, 'system.prepared', Number(prepared ?? 0));
        }
        if (usesMax) {
            genericUtils.setProperty(itemData, 'system.uses.max', String(usesMax));
            genericUtils.setProperty(itemData, 'system.uses.spent', 0);
            if (usesRecovery) genericUtils.setProperty(itemData, 'system.uses.recovery', [{period: usesRecovery, type: 'recoverAll', formula: usesRecovery === 'recharge' ? (usesRechargeFormula || '6') : ''}]);
        }
        const sourceItem = summon.sourceItem;
        const inherited = itemData.flags?.cat?.inheritConfig;
        if (inherited?.length && sourceItem) genericUtils.setProperty(itemData, 'flags.cat.config', {...itemData.flags.cat.config, ...automationUtils.getConfigValues(sourceItem, inherited)});
        if ((!matchDC && !matchAttack) || !sourceItem?.actor) return itemData;
        const spellcasting = itemUtils.getAdvancementSourceItem(sourceItem)?.system.spellcasting;
        const save = spellcasting ? spellcasting.save : itemUtils.getSaveDC(sourceItem);
        const attack = spellcasting ? spellcasting.attack - (sourceItem.actor.conditionRollReduction ?? 0) : itemUtils.getSpellAttackBonus(sourceItem);
        Object.values(itemData.system.activities).forEach(activityData => {
            if (matchDC && activityData.type === 'save') genericUtils.setProperty(activityData, 'save.dc', {
                calculation: '',
                formula: String(save),
                value: true
            });
            if (matchAttack && activityData.type === 'attack') {
                genericUtils.setProperty(activityData, 'attack.flat', true);
                genericUtils.setProperty(activityData, 'attack.bonus', String(attack));
            }
        });
        return itemData;
    }
    async ownerInitiative(actor) {
        const summons = this.getSummons(actor).filter(summon => ['follows', 'standard'].includes(summon.initiative) && summon.token);
        if (!summons.length) return;
        const ownerToken = actorUtils.getFirstToken(actor);
        if (!ownerToken?.combatant) return;
        const combat = ownerToken.combatant?.combat;
        if (!combat) return;
        const combatantsToCreate = [];
        const combatantsToUpdate = [];
        let followsCount = 1;
        const baseInitiative = ownerToken.combatant.initiative || 0;
        for (const summon of summons) {
            let calculatedInitiative;
            if (summon.initiative === 'follows') {
                calculatedInitiative = baseInitiative - (followsCount * 0.001);
                followsCount++;
            } else if (summon.initiative === 'standard') {
                const roll = await summon.actor.getInitiativeRoll().evaluate();
                await roll.toMessage({
                    speaker: ChatMessage.implementation.getSpeaker({token: summon.token})
                });
                calculatedInitiative = roll.total;
            }
            const existingCombatant = summon.token ? combat.getCombatantsByToken(summon.token)[0] : undefined;
            if (existingCombatant) {
                combatantsToUpdate.push({
                    _id: existingCombatant.id,
                    initiative: calculatedInitiative
                });
            } else {
                combatantsToCreate.push({
                    tokenId: summon.token.id,
                    sceneId: summon.token.scene.id,
                    actorId: summon.actor.id,
                    initiative: calculatedInitiative
                });
            }
        }
        if (combatantsToCreate.length) await documentUtils.createEmbeddedDocuments(combat, 'Combatant', combatantsToCreate);
        if (combatantsToUpdate.length) await documentUtils.updateEmbeddedDocuments(combat, 'Combatant', combatantsToUpdate);
        if (followsCount > 1) await documentUtils.update(ownerToken.combatant, {initiative: baseInitiative + (followsCount * 0.001)});
    }
    async #summonInitiative(summon, token) {
        if (!['follows', 'standard'].includes(summon.initiative)) return;
        const ownerToken = summon.ownerToken;
        const combat = ownerToken?.combatant?.combat;
        if (!combat?.started) return;
        const combatantData = {
            tokenId: token.id,
            sceneId: token.scene.id,
            actorId: summon.actor.id
        };
        if (summon.initiative === 'follows') {
            const ownerCombatant = ownerToken.combatant;
            if (ownerCombatant?.initiative !== null) {
                combatantData.initiative = ownerCombatant.initiative;
                await documentUtils.update(ownerCombatant, {initiative: ownerCombatant.initiative + 0.001});
            }
        } else if (summon.initiative === 'standard') {
            const roll = await summon.actor.getInitiativeRoll().evaluate();
            await roll.toMessage({
                speaker: ChatMessage.implementation.getSpeaker({token: token})
            });
            combatantData.initiative = roll.total;
        }
        await documentUtils.createEmbeddedDocuments(combat, 'Combatant', [combatantData]);
    }
    async createSummon(ownerActor, sourceActor, created = game.time.worldTime, options = {}) {
        const summon = new Summon(ownerActor, sourceActor, created, {...options, duration: options.duration ? options.duration + 6 : options.duration});
        summon.actor = await this.#prepareSidebarActor(summon, created, options);
        this.#summons.set(summon.actor.id, summon);
        if (summon.parent) await documentUtils.makeDependent(summon.parent, [summon.actor]);
        await summonEvents.create(summon);
        return summon;
    }
    async deleteSummon(summon, {preAnimation, postAnimation} = {}) {
        if (!summon.actor || this.#deletingActors.has(summon.actor.id)) return;
        const actorId = summon.actor.id;
        this.#deletingActors.add(actorId);
        try {
            await this.#deleteSummon(summon, actorId, {preAnimation, postAnimation});
        } finally {
            this.#deletingActors.delete(actorId);
        }
    }
    async #leaveDeletedRegions(scene, tokens) {
        const updates = tokens.filter(token => token._source._regions.some(id => !scene.regions.has(id)))
            .map(token => ({_id: token.id, _regions: token._source._regions.filter(id => scene.regions.has(id))}));
        if (updates.length) await documentUtils.updateEmbeddedDocuments(scene, 'Token', updates, {diff: false, noHook: true});
    }
    async #deleteSummon(summon, actorId, {preAnimation, postAnimation} = {}) {
        await summonEvents.preDelete(summon);
        await summonBag.returnItems(summon);
        const effects = [...summon.actor.effects, ...summon.actor.items.contents.flatMap(item => [...item.effects])];
        const orphans = new Set([
            ...effects.flatMap(effect => effect.getDependents()).filter(document => document instanceof foundry.abstract.Document && document.actor !== summon.actor),
            ...game.scenes.contents.flatMap(scene => scene.regions.filter(region => region.flags.dnd5e?.dependentOn && fromUuidSync(region.flags.dnd5e.dependentOn, {strict: false})?.actor?.id === actorId))
        ]);
        await Promise.all([...orphans].map(document => documentUtils.deleteDocument(document)));
        await Promise.all(game.scenes.map(async scene => {
            const summonTokens = scene.tokens.filter(token => token.actorId === actorId);
            if (!summonTokens.length) return;
            await this.#leaveDeletedRegions(scene, summonTokens);
            const tokenIds = summonTokens.map(token => token.id);
            if (scene === canvas?.scene) {
                const tokens = actorUtils.getTokens(summon.actor);
                return Promise.all(tokens.map(token => this.removeSummon(summon, {token, preAnimation, postAnimation})));
            } else {
                return documentUtils.deleteEmbeddedDocuments(scene, 'Token', tokenIds, {options: {cat: {summonRemove: true}}});
            }
        }));
        await documentUtils.deleteDocument(summon.actor, {options: {cat: {summonDelete: true}}});
        const ownerFolder = game.folders.find(folder => folder.flags?.cat?.summonOwner === summon.owner.uuid && folder.type === 'Actor');
        if (ownerFolder && !ownerFolder.contents.length) {
            if (this.#deletingFolders.has(ownerFolder.id)) {
                await this.#deletingFolders.get(ownerFolder.id);
            } else {
                const deletePromise = documentUtils.deleteDocument(ownerFolder, {forceGM: true});
                this.#deletingFolders.set(ownerFolder.id, deletePromise);
                try {
                    await deletePromise;
                } finally {
                    this.#deletingFolders.delete(ownerFolder.id);
                }
            }
        }
        await summonEvents.deleted(summon);
        this.#summons.delete(actorId);
    }
    async checkDurations(worldTime) {
        const expiredSummons = [];
        this.#summons.forEach(summon => {
            if (!summon.duration) return;
            if (summon.getTimeRemaining(worldTime) > 0) return;
            expiredSummons.push(summon);
        });
        if (!expiredSummons.length) return;
        await Promise.all(expiredSummons.map(summon => this.deleteSummon(summon)));
    }
    async placeSummon(summon, range, {token, preAnimation, postAnimation, alpha, userId} = {}) {
        token ??= summon.ownerToken;
        if (!token) return;
        if (summon.token) return;
        const summonImg = summon.actor.prototypeToken.randomImg ? (await summon.actor.getTokenImages())[0] ?? summon.actor.img : summon.actor.prototypeToken.texture.src;
        const summonWidth = summon.actor.prototypeToken.width;
        const crosshairsConfig = {
            icon: summonImg,
            size: distanceUtils.fromGridSpaces(token.scene, summonWidth) / 2,
            resolution: summonWidth % 2 ? 1 : -1
        };
        const result = await tokenUtils.aimDestinationAs(userId, token, {range, crosshairsConfig});
        if (!result || result.cancelled) return;
        return await this.spawnSummon(summon, token.scene, result, {elevation: result.elevation, level: result.level, preAnimation, postAnimation, alpha});
    }
    async moveSummon(summon, range, {token, action} = {}) {
        if (!summon.token) return await this.placeSummon(summon, range, {token});
        token ??= summon.token;
        action ??= summon.token.movementAction;
        await tokenUtils.displaceToken(summon.token, {sourceToken: token, range, action});
    }
    async spawnSummon(summon, scene, location, {elevation, level, preAnimation, postAnimation, alpha = summon.placeAlpha} = {}) {
        const preToken = await summon.actor.getTokenDocument({
            x: location.x,
            y: location.y,
            elevation: elevation ?? summon.ownerToken?.elevation,
            level: level ?? summon.ownerToken?.level
        }, {parent: scene});
        const maxHP = summon.actor.system.attributes?.hp?.max;
        if (!maxHP || maxHP >= 1000) preToken.updateSource({displayBars: CONST.TOKEN_DISPLAY_MODES.NONE});
        const animation = summon.animation ? animationUtils.getAnimation(summon.animation, {item: summon.sourceItem}) : undefined;
        if (animation?.macros?.prePlace) await animation.macros.prePlace(summon, location, preToken);
        if (alpha !== undefined) preToken.updateSource({alpha});
        if (preAnimation) await preAnimation(summon, location, preToken);
        const token = (await documentUtils.createEmbeddedDocuments(scene, 'Token', [preToken.toObject()], {cat: {summonCreate: true}}))?.[0];
        await this.#summonInitiative(summon, token);
        if (animation?.macros?.postPlace) await animation.macros.postPlace(summon, location, token);
        if (postAnimation) await postAnimation(summon, location, token);
        if (alpha !== undefined && token.alpha !== 1) await documentUtils.update(token, {alpha: 1}, {animation: {duration: 500}});
        return token;
    }
    async removeSummon(summon, {token, preAnimation, postAnimation} = {}) {
        token ??= summon.token;
        if (!token) return;
        await summonEvents.remove(summon);
        const animation = summon.animation ? animationUtils.getAnimation(summon.animation, {item: summon.sourceItem}) : undefined;
        if (animation?.macros?.preRemove) await animation.macros.preRemove(summon, token);
        if (preAnimation) await preAnimation(summon, token);
        const location = {x: token.x, y: token.y, elevation: token.elevation};
        await documentUtils.deleteDocument(token, {options: {cat: {summonRemove: true}}});
        if (animation?.macros?.postRemove) await animation.macros.postRemove(summon, location, token);
        if (postAnimation) await postAnimation(summon, location, token);
    }
    getSummons(actor) {
        return this.summons.filter(summon => summon.ownerUuid === actor.uuid);
    }
    getSummonData(actor) {
        return this.#summons.get(actor?.id);
    }
    getSummonsBySource(document) {
        if (!document) return [];
        return this.summons.filter(summon => summon.sourceDocumentUuid === document.uuid);
    }
    getSummonsByIdentifier(identifier, {actor} = {}) {
        if (actor) return this.getSummons(actor).filter(summon => summon.identifier === identifier);
        return this.summons.filter(summon => summon.identifier === identifier);
    }
    async placeSummons(summons, range, {token, userId} = {}) {
        if (!summons.length) return;
        const spawnedTokens = [];
        for (const summon of summons) {
            if (summon.token) continue;
            const resultToken = await this.placeSummon(summon, range, {token, userId});
            if (!resultToken) break;
            spawnedTokens.push(resultToken);
        }
        return spawnedTokens;
    }
    async zeroHP(summon) {
        const selection = await dialogUtils.confirm('CAT.Summon.DeadTitle', _loc('CAT.Summon.DeadContext', {name: summon.actor.name}), {userId: queryUtils.gmID()});
        if (!selection) return;
        await this.deleteSummon(summon);
    }
}
export class Summon {
    constructor(owner, sourceActor, created, {actor, duration, animation, parent, sourceDocument, sounds, initiative, dismissAtZero, identifier, workflowOptions, placeAlpha} = {}) {
        this.sourceActorUuid = sourceActor.uuid;
        this.ownerUuid = owner.uuid;
        this.actor = actor;
        this.created = created;
        this.duration = duration;
        this.animation = animation;
        this.parentUuid = parent?.uuid;
        this.sourceDocumentUuid = sourceDocument?.uuid;
        this.sounds = sounds ?? {};
        this.initiative = initiative;
        this.dismissAtZero = dismissAtZero ?? false;
        this.identifier = identifier ?? documentUtils.getIdentifier(sourceActor);
        this.workflowOptions = workflowOptions ?? {};
        this.placeAlpha = placeAlpha;
    }
    get token() {
        return actorUtils.getFirstToken(this.actor);
    }
    get folder() {
        return this.actor?.folder;
    }
    get sourceDocument() {
        return fromUuidSync(this.sourceDocumentUuid);
    }
    get sourceItem() {
        const sourceDocument = this.sourceDocument;
        return sourceDocument?.documentName === 'Activity' ? sourceDocument.item : sourceDocument;
    }
    get owner() {
        return fromUuidSync(this.ownerUuid);
    }
    get parent() {
        if (!this.parentUuid) return undefined;
        return fromUuidSync(this.parentUuid);
    }
    get ownerToken() {
        return actorUtils.getFirstToken(this.owner);
    }
    async getSourceActor() {
        return await fromUuid(this.sourceActorUuid);
    }
    getTimeRemaining(worldTime) {
        if (!this.duration) return Infinity;
        return this.created + this.duration - worldTime;
    }
    async place(range, {token} = {}) {
        return constants.summons.placeSummon(this, range, {token});
    }
    async recall() {
        return constants.summons.removeSummon(this);
    }
    async extendDuration(value) {
        this.duration += value;
        await documentUtils.setFlag(this.actor, 'cat', 'summon.duration', this.duration);
    }
    async move(range, {token, action} = {}) {
        return await constants.summons.moveSummon(this, range, {token, action});
    }
}
