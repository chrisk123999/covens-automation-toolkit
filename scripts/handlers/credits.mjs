const SUPPORT_LINKS = {
    kofi: {icon: 'fa-solid fa-mug-hot', label: 'CAT.Credits.Kofi'},
    patreon: {icon: 'fa-brands fa-patreon', label: 'CAT.Credits.Patreon'}
};
function creditedModules() {
    return game.modules.filter(module => module.active && module.authors.size && (module.id === 'cat' || [...module.relationships.requires].some(relationship => relationship.id === 'cat')));
}
async function renderCredits(module) {
    if (!module?.authors.size) return '';
    const authors = [...module.authors].map(author => ({
        name: author.name,
        url: author.url,
        links: Object.entries(SUPPORT_LINKS).filter(([key]) => author.flags?.cat?.[key]).map(([key, link]) => ({...link, url: author.flags.cat[key]}))
    }));
    return foundry.applications.handlebars.renderTemplate('modules/cat/templates/settings/credits.hbs', {authors});
}
async function renderSettingsConfig(app, element) {
    for (const module of creditedModules()) {
        const section = element.querySelector(`section[data-category="${module.id}"]`);
        if (!section || section.querySelector('.cat-credits')) continue;
        section.insertAdjacentHTML('beforeend', await renderCredits(module));
    }
}
export default {
    renderCredits,
    renderSettingsConfig
};
