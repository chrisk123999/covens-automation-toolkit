import {Logging} from '../lib/_module.mjs';
/**
 * Fetch entries without indexing their uuid. Foundry clears an indexed uuid once its document is loaded.
 * @param {Function} wrapped        The system's fetch.
 * @param {Function} documentClass  Document class to fetch entries of.
 * @param {object} options          Fetch options.
 * @returns {Promise<object[]>}
 */
async function fetchEntries(wrapped, documentClass, options) {
    const {performCheck, uniqueKeys} = dnd5e.Filter;
    const uuidFilters = options.filters?.filter(filter => uniqueKeys([filter]).has('uuid')) ?? [];
    if (!uuidFilters.length) return await wrapped(documentClass, options);
    const indexFields = new Set([...(options.indexFields ?? []), ...uniqueKeys(uuidFilters)]);
    indexFields.delete('uuid');
    const filters = options.filters.filter(filter => !uuidFilters.includes(filter));
    const entries = await wrapped(documentClass, {...options, indexFields, filters});
    return entries.filter(entry => performCheck(entry, uuidFilters));
}
async function fetch(wrapped, documentClass, options = {}) {
    const isCatRequest = Array.isArray(options.filters) && options.filters.some(f =>
        Object.hasOwn(f, '_exceptionIdentifiers') ||
        Object.hasOwn(f, '_customPredicate') ||
        Object.hasOwn(f, '_exceptionUuids') ||
        Object.hasOwn(f, '_allowedPacks')
    );
    if (!isCatRequest) return await fetchEntries(wrapped, documentClass, options);
    let customPredicate = null;
    let allowedPacks = null;
    let exceptionUuids = null;
    let exceptionIdentifiers = null;
    options.filters = options.filters.filter(f => {
        if (Object.hasOwn(f, '_customPredicate')) {
            customPredicate = f._customPredicate;
            return false;
        }
        if (Object.hasOwn(f, '_allowedPacks')) {
            allowedPacks = f._allowedPacks;
            return false;
        }
        if (Object.hasOwn(f, '_exceptionUuids')) {
            exceptionUuids = f._exceptionUuids;
            return false;
        }
        if (Object.hasOwn(f, '_exceptionIdentifiers')) {
            exceptionIdentifiers = f._exceptionIdentifiers;
            return false;
        }
        return true;
    });
    const exceptionFilters = [];
    if (exceptionUuids?.length) exceptionFilters.push({k: 'uuid', o: 'in', v: exceptionUuids});
    if (exceptionIdentifiers?.length) exceptionFilters.push({k: 'system.identifier', o: 'in', v: exceptionIdentifiers});
    if (exceptionFilters.length) {
        if (options.filters.length)
            options.filters = [{o: 'OR', v: [{o: 'AND', v: options.filters}, ...exceptionFilters]}];
        else
            options.filters = exceptionFilters;
    }
    let results = await fetchEntries(wrapped, documentClass, options);
    if (allowedPacks?.length) {
        const allowed = new Set(allowedPacks);
        const uuid = exceptionUuids?.length ? new Set(exceptionUuids) : {has: () => false};
        const identifier = exceptionIdentifiers?.length ? new Set(exceptionIdentifiers) : {has: () => false};
        const exceptions = r => uuid.has(r.uuid) || identifier.has(r.system.identifier);
        results = results.filter(r => {
            if (!r.uuid) return false;
            const parts = r.uuid.split('.');
            return (parts.length >= 3 && allowed.has(parts[1] + '.' + parts[2])) || exceptions(r);
        });
    }
    if (customPredicate) results = results.filter(customPredicate);
    return results;
}
function patch(enabled) {
    if (enabled) {
        Logging.addEntry(Logging.DEBUG, 'Patching: dnd5e.applications.CompendiumBrowser.fetch');
        libWrapper.register('cat', 'dnd5e.applications.CompendiumBrowser.fetch', fetch, 'WRAPPER');
    } else {
        Logging.addEntry(Logging.DEBUG, 'Unpatching: dnd5e.applications.CompendiumBrowser.fetch');
        libWrapper.unregister('cat', 'dnd5e.applications.CompendiumBrowser.fetch');
    }
}
export default {
    patch
};