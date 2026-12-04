import {genericUtils} from '../utilities/_module.mjs';
const CHECK_INTERVAL = 22 * 60 * 60 * 1000;
const TROUBLESHOOTER_INTERVAL = 60 * 60 * 1000;
function trackedModules() {
    return game.modules.filter(module => module.active && (module.id === 'cat' || [...module.relationships.requires].some(relationship => relationship.id === 'cat')))
        .map(module => ({module, repository: module.manifest?.match(/github\.com\/([^/]+\/[^/]+)\/releases\//)?.[1]}))
        .filter(({repository}) => repository);
}
async function latestRelease(repository) {
    try {
        const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`);
        if (!response.ok) return;
        const {tag_name: tag, html_url: url, body} = await response.json();
        return {version: tag.replace(/^v/, ''), url, body: body ?? ''};
    } catch {
        return;
    }
}
async function getUpdates(maxAge = CHECK_INTERVAL) {
    const cache = game.settings.get('cat', 'updateCache');
    const fresh = Date.now() - (cache.time ?? 0) >= maxAge;
    let releases = cache.releases ?? {};
    if (fresh) {
        const results = await Promise.all(trackedModules().map(async ({module, repository}) => [module.id, await latestRelease(repository)]));
        releases = Object.fromEntries(results.filter(([, release]) => release));
        await game.settings.set('cat', 'updateCache', {time: Date.now(), releases});
    }
    const updates = Object.entries(releases).map(([id, release]) => ({...release, module: game.modules.get(id)}))
        .filter(({module, version}) => module?.active && genericUtils.isNewerVersion(version, module.version));
    return {updates, fresh};
}
async function startup() {
    if (!game.settings.get('cat', 'checkForUpdates')) return;
    const {updates, fresh} = await getUpdates();
    if (!fresh) return;
    await ChatMessage.deleteDocuments(game.messages.filter(message => message.getFlag('cat', 'updates')).map(message => message.id));
    if (!updates.length) return;
    const converter = new globalThis.showdown.Converter();
    await ChatMessage.create({
        speaker: {alias: _loc('CAT.Updates.Title')},
        whisper: [game.user.id],
        content: await foundry.applications.handlebars.renderTemplate('modules/cat/templates/updates/card.hbs', {
            updates: updates.map(({module, version, url, body}) => ({
                title: module.title,
                current: module.version,
                version,
                url,
                notes: foundry.utils.cleanHTML(converter.makeHtml(body))
            }))
        }),
        flags: {cat: {updates: true}}
    });
}
const TROUBLESHOOTER_CHECK = {
    id: 'required.updates',
    section: 'required',
    group: 'CAT.Troubleshooter.Groups.Updates',
    run: async () => {
        if (!game.settings.get('cat', 'checkForUpdates')) return;
        const {updates} = await getUpdates(TROUBLESHOOTER_INTERVAL);
        return updates.map(({module, version}) => ({
            status: 'fail',
            label: module.title,
            detail: _loc('CAT.Updates.Available', {current: module.version, version})
        }));
    }
};
export default {
    startup,
    getUpdates,
    TROUBLESHOOTER_CHECK
};
