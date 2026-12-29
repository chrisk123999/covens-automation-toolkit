function hiddenActivities({activities, item}) {
    if (!item.system.activities.some(activity => activity.flags.cat?.hidden)) return;
    const dialogIds = new Set(activities.map(i => i.id));
    const validIds = new Set(item.system.activities.filter(activity => dialogIds.has(activity.id) && !activity.flags.cat?.hidden).map(activity => activity.id));
    const filteredActivities = activities.filter(a => validIds.has(a.id));
    activities.length = 0;
    activities.push(...filteredActivities);
}
function tidyActivitiesForPlay(item, data) {
    if (game.user.isGM) {
        if (!game.settings.get('cat', 'hideActivitiesOnActorSheet')) return;
    } else if (!game.settings.get('cat', 'hideActivitiesOnPlayerActorSheet')) return;
    data.activities = data.activities.filter(activity => !activity.flags.cat?.hidden);
}
const observedSheets = new WeakSet();
const isHiddenEffect = effect => effect?.flags.cat?.hidden && !effect.isAppliedEnchantment;
function tidyHideFromPlayers(document, app, context) {
    if (game.user.isGM || document.documentName !== 'Item') return;
    for (const key of ['activities', 'effects']) {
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
    const count = document.effects.filter(effect => !isHiddenEffect(effect)).length;
    if (badge.textContent !== String(count)) badge.firstChild.nodeValue = count;
    badge.toggleAttribute('data-cat-concealed', !count);
}
function hiddenRowBadge(document, row) {
    if (row.dataset.effectId) return isHiddenEffect(document.effects.get(row.dataset.effectId)) && 'CAT.MEDKIT.Effect.Hidden.Badge';
    const item = document.documentName === 'Item' ? document : document.items?.get(row.closest('[data-item-id]')?.dataset.itemId);
    if (item?.system.activities?.get(row.dataset.activityId)?.flags.cat?.hidden) return 'CAT.MEDKIT.Activity.Hidden.Badge';
}
function markRows(document, element, hide) {
    let sizeSource;
    const icons = [];
    element.querySelectorAll(document.documentName === 'Item' ? '[data-activity-id], [data-effect-id]' : '[data-activity-id]').forEach(row => {
        const badge = hiddenRowBadge(document, row);
        if (!badge) return;
        row.toggleAttribute('data-cat-concealed', hide);
        row.classList.add('cat-hidden-row');
        if (hide || row.querySelector('.cat-hidden-row-icon')) return;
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
        const hide = document.documentName === 'Actor' && game.settings.get('cat',
            game.user.isGM
                ? 'hideActivitiesOnActorSheet'
                : 'hideActivitiesOnPlayerActorSheet'
        );
        markRows(document, element, hide);
        if (isTidy && document.documentName === 'Item' && !game.user.isGM) fixTidyEffectCount(document, element);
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
export default {
    hiddenActivities,
    markHiddenActivities,
    tidyActivitiesForPlay,
    tidyHideFromPlayers
};
