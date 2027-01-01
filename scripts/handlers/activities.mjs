function hiddenActivities({activities, item}) {
    if (!item.system.activities.some(activity => activity.flags.cat?.hidden)) return;
    const dialogIds = new Set(activities.map(i => i.id));
    const validIds = new Set(item.system.activities.filter(activity => dialogIds.has(activity.id) && !activity.flags.cat?.hidden).map(activity => activity.id));
    const filteredActivities = activities.filter(a => validIds.has(a.id));
    activities.length = 0;
    activities.push(...filteredActivities);
}
function isConcealed(kind) {
    return game.settings.get('cat', game.user.isGM ? 'hideAutomationRowsGM' : 'hideAutomationRowsPlayers').includes(kind);
}
function tidyActivitiesForPlay(item, data) {
    if (!isConcealed('activities')) return;
    data.activities = data.activities.filter(activity => !activity.flags.cat?.hidden);
}
const observedSheets = new WeakSet();
const isHiddenEffect = effect => effect?.flags.cat?.hidden && !effect.isAppliedEnchantment;
function tidyHideFromPlayers(document, app, context) {
    if (document.documentName !== 'Item') return;
    for (const key of ['activities', 'effects'].filter(kind => isConcealed(kind))) {
        context[key]?.forEach(section => {
            const visible = section[key].filter(({activity, effect}) => !activity?.flags.cat?.hidden && !isHiddenEffect(effect));
            if (visible.length === section[key].length) return;
            section[key] = visible;
            section.show = visible.length > 0;
        });
    }
}
function fixTidyEffectCount(document, element) {
    const badge = element.querySelector('[data-tab-id="effects"] .tab-title-count');
    if (!badge?.firstChild) return;
    const count = isConcealed('effects') ? document.effects.filter(effect => !isHiddenEffect(effect)).length : document.effects.size;
    if (badge.textContent !== String(count)) badge.firstChild.nodeValue = count;
    badge.toggleAttribute('data-cat-concealed', !count);
}
function concealTidyEffectPills(document, element) {
    const hide = isConcealed('effects');
    element.querySelectorAll('.inline-effects-list').forEach(list => {
        const item = document.documentName === 'Item' ? document : document.items?.get(list.dataset.itemId);
        if (!item?.effects.some(isHiddenEffect)) return;
        const categories = Object.values(dnd5e.applications.components.EffectsElement.prepareCategories(item.effects, {parent: item}));
        const effects = categories.filter(category => !category.isEnchantment && category.type !== 'passive').flatMap(category => category.effects);
        Array.from(list.children).forEach((pill, index) => pill.toggleAttribute('data-cat-concealed', !!(hide && isHiddenEffect(effects[index]))));
    });
}
function hiddenRowBadge(document, row) {
    if (row.dataset.effectId) return isHiddenEffect(document.effects.get(row.dataset.effectId)) && 'CAT.MEDKIT.Effect.Hidden.Badge';
    const item = document.documentName === 'Item' ? document : document.items?.get(row.closest('[data-item-id]')?.dataset.itemId);
    if (item?.system.activities?.get(row.dataset.activityId)?.flags.cat?.hidden) return 'CAT.MEDKIT.Activity.Hidden.Badge';
}
function markRows(document, element) {
    const hide = {activities: isConcealed('activities'), effects: isConcealed('effects')};
    let sizeSource;
    const icons = [];
    element.querySelectorAll(document.documentName === 'Item' ? '[data-activity-id], [data-effect-id]' : '[data-activity-id]').forEach(row => {
        const badge = hiddenRowBadge(document, row);
        if (!badge) return;
        const concealed = hide[row.dataset.effectId ? 'effects' : 'activities'];
        row.toggleAttribute('data-cat-concealed', concealed);
        row.classList.add('cat-hidden-row');
        if (concealed || row.querySelector('.cat-hidden-row-icon')) return;
        const image = row.querySelector('.activity-name .item-image, .effect-name .item-image, .tidy-table-row-use-button .item-image');
        if (!image) return;
        const tooltip = _loc(badge);
        sizeSource ??= image;
        image.insertAdjacentHTML('afterend', `<i class="fa-solid fa-shield-cat cat-hidden-row-icon" data-tooltip="${tooltip}"></i>`);
        icons.push(image.nextElementSibling);
        image.closest('.tidy-table-row-use-button')?.setAttribute('data-tooltip', tooltip);
    });
    if (!icons.length) return;
    requestAnimationFrame(() => setTimeout(() => {
        const size = getComputedStyle(sizeSource).width;
        icons.forEach(icon => icon.style.setProperty('--cat-icon-size', size));
    }));
}
function markHiddenActivities(app, element) {
    const document = app.document;
    if (!document) return;
    const isTidy = element.classList.contains('tidy5e-sheet');
    if (document.documentName === 'Item' && !observedSheets.has(element) && !document.effects.some(isHiddenEffect) && !document.system.activities?.some(activity => activity.flags.cat?.hidden)) return;
    const update = () => {
        markRows(document, element);
        if (!isTidy) return;
        concealTidyEffectPills(document, element);
        if (document.documentName === 'Item') fixTidyEffectCount(document, element);
    };
    update();
    if (!isTidy || observedSheets.has(element)) return;
    observedSheets.add(element);
    let queued = false;
    const observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            update();
            observer.takeRecords();
        });
    });
    observer.observe(element, {childList: true, characterData: true, subtree: true});
}
function setConsumedHitDice(activity, usageConfig, {message}) {
    const deltas = message?.system?.deltas ?? message?.data?.system?.deltas;
    const consumed = activity.createConsumedFlag(activity.actor, deltas);
    if (consumed) activity.item.updateSource({'flags.dnd5e.consumed': consumed});
}
export default {
    hiddenActivities,
    markHiddenActivities,
    tidyActivitiesForPlay,
    tidyHideFromPlayers,
    setConsumedHitDice
};
