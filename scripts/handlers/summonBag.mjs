import {constants} from '../lib/_module.mjs';
import {automationUtils, dialogUtils, documentUtils, genericUtils, queryUtils} from '../utilities/_module.mjs';
function isBag(item) {
    return item?.type === 'container' && !!item.flags.cat?.genericConfig?.cat?.summonEquipmentBag;
}
function getBag(summon) {
    const owner = summon.owner;
    const identifier = summon.sourceItem ? documentUtils.getIdentifier(summon.sourceItem) : undefined;
    return owner?.items.find(item => {
        if (!isBag(item)) return false;
        const identifiers = automationUtils.getGenericConfigValue(item, 'cat', 'summonEquipmentBag', 'identifiers') ?? [];
        return !identifiers.length || identifiers.includes(identifier);
    });
}
async function addItems(summon, actorData) {
    actorData.items.forEach(itemData => genericUtils.setProperty(itemData, 'flags.cat.summonItem', true));
    const bag = getBag(summon);
    if (!bag) return [];
    const created = await Item.implementation.createWithContents([...bag.system.contents], {keepId: true, transformFirst: item => {
        const itemData = item.toObject();
        const marks = item.flags.cat?.summonEquip ?? {};
        genericUtils.setProperty(itemData, 'flags.cat.summonBag', {bag: bag.id, equipped: itemData.system.equipped, attuned: itemData.system.attuned});
        if ('equipped' in itemData.system) itemData.system.equipped = !!marks.equipped;
        if ('attuned' in itemData.system) itemData.system.attuned = !!marks.attuned && !!itemData.system.attunement;
        return itemData;
    }});
    actorData.items.push(...created);
    return created.map(itemData => itemData._id);
}
async function moveToOwner(owner, items, container, {keepId = false} = {}) {
    if (!items.length) return;
    const itemData = await Item.implementation.createWithContents(items, {container, keepId, transformFirst: item => {
        const data = item.toObject();
        const origin = data.flags.cat?.summonBag;
        if (origin) {
            if ('equipped' in data.system) data.system.equipped = origin.equipped;
            if ('attuned' in data.system) data.system.attuned = origin.attuned;
        }
        delete data.flags.cat?.summonBag;
        delete data.flags.cat?.summonItem;
        return data;
    }});
    if (itemData?.length) await documentUtils.createEmbeddedDocuments(owner, 'Item', itemData, {keepId});
}
async function returnBagItems(summon, {remove = false} = {}) {
    const owner = summon.owner;
    const actor = summon.actor;
    if (!owner || !actor?.flags.cat?.summon?.trackItems) return;
    const bagItems = actor.items.filter(item => !item.system.container && item.flags.cat?.summonBag);
    for (const [bagId, items] of Map.groupBy(bagItems, item => item.flags.cat.summonBag.bag)) {
        const bag = owner.items.get(bagId);
        await moveToOwner(owner, items, isBag(bag) ? bag : undefined, {keepId: true});
    }
    if (remove && bagItems.length) await documentUtils.deleteEmbeddedDocuments(actor, 'Item', bagItems.map(item => item.id), {options: {deleteContents: true}});
}
async function returnItems(summon) {
    const owner = summon.owner;
    const actor = summon.actor;
    if (!owner || !actor?.flags.cat?.summon?.trackItems) return;
    await returnBagItems(summon);
    const loot = actor.items.filter(item => !item.system.container && !item.flags.cat?.summonBag && !item.flags.cat?.summonItem && 'quantity' in item.system);
    if (!loot.length) return;
    const content = _loc('CAT.Macros.SummonEquipmentBag.Loot', {summon: actor.name, owner: owner.name, items: loot.map(item => item.name).join(', ')});
    const selection = await dialogUtils.confirm(actor.name, content, {userId: queryUtils.firstOwner(owner, true)});
    if (selection) await moveToOwner(owner, loot, getBag(summon));
}
function toggleMark(item, key) {
    return documentUtils.update(item, {[`flags.cat.summonEquip.${key}`]: !item.flags.cat?.summonEquip?.[key]});
}
function contextOptions(item, entries) {
    if (!isBag(item.actor?.items.get(item.system.container))) return;
    const marks = item.flags.cat?.summonEquip ?? {};
    if ('equipped' in item.system) entries.push({
        label: _loc(marks.equipped ? 'CAT.Macros.SummonEquipmentBag.Unequip' : 'CAT.Macros.SummonEquipmentBag.Equip'),
        icon: marks.equipped ? 'fa-solid fa-shield-halved' : 'fa-regular fa-shield-halved',
        onClick: () => toggleMark(item, 'equipped')
    });
    if (item.system.attunement) entries.push({
        label: _loc(marks.attuned ? 'CAT.Macros.SummonEquipmentBag.Unattune' : 'CAT.Macros.SummonEquipmentBag.Attune'),
        icon: marks.attuned ? 'fa-solid fa-sun' : 'fa-regular fa-sun',
        onClick: () => toggleMark(item, 'attuned')
    });
}
function register() {
    constants.macros.registerFnMacro({
        source: 'cat',
        identifier: 'summonEquipmentBag',
        rules: 'all',
        generic: true,
        label: 'CAT.Macros.SummonEquipmentBag.Label',
        documents: ['item'],
        genericConfig: {
            identifiers: {
                default: [],
                type: 'selectIdentifiers',
                category: 'behavior',
                label: 'CAT.Macros.SummonEquipmentBag.Identifiers.Label',
                hint: 'CAT.Macros.SummonEquipmentBag.Identifiers.Hint'
            }
        }
    });
}
export default {
    addItems,
    contextOptions,
    register,
    returnBagItems,
    returnItems
};
