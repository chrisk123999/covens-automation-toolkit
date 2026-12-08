import {genericUtils, queryUtils} from '../utilities/_module.mjs';
import constants from './constants.mjs';
const logs = [];
const macroErrors = {};
const macroWarnings = {};
const embeddedMacroErrors = {};
const registrationErrors = {};
const attributeErrors = {};
const RECORDING_KEY = 'cat.troubleshooterRecording';
let recording = null;
let recordingHooks = null;
let loading = false;
const LEVELS = {
    DEBUG: 'DEBUG',
    ERROR: 'ERROR',
    INFO: 'INFO',
    WARNING: 'WARNING'
};
const COLORS = {
    DEFAULT: 'orange',
    DEBUG: 'orange',
    ERROR: 'red',
    GROUP: 'orange',
    INFO: 'cyan',
    WARNING: 'yellow'
};
function log(type, message, ...args) {
    const msg = type === 'GROUP' ?
        '%cCAT%c | ' + message :
        '%cCAT%c | ' + type + ' > ' + message;
    const params = [msg, `color: ${COLORS[type] ?? COLORS.DEFAULT}; font-weight: bold;`, 'color: inherit;', ...args];
    switch (type) {
        case 'ERROR': return console.error(...params);
        case 'WARNING': return console.warn(...params);
        case 'GROUP': return console.groupCollapsed(...params);
        case 'DEBUG':
        case 'INFO':
        default: return console.log(...params);
    }
}
function isVerbose(log) {
    return ['DEBUG', 'INFO'].includes(log.type);
}
let debugSettings = {};
function refreshDebugSettings() {
    debugSettings = {};
}
function debugSetting(key) {
    return debugSettings[key] ??= game.settings.get('cat', key);
}
function record(type, message) {
    if (!recording || recording.end || (loading && type === 'DEBUG')) return;
    recording.entries.push({time: Date.now(), type, message});
    Hooks.callAll('catRecordEntry', recording);
}
function recordUncaught(event) {
    const error = event.error ?? event.reason;
    record('ERROR', 'Uncaught: ' + (error?.stack ?? error?.message ?? event.message ?? String(error)));
}
function recordUse(activity) {
    const item = activity.item;
    if (!recording.items.includes(item.uuid)) recording.items.push(item.uuid);
    record('USE', (item.actor ? item.actor.name + ': ' : '') + item.name + ' > ' + activity.name + ' (' + item.uuid + ')');
}
function recordNotification(message, type = 'info', {localize, format} = {}) {
    record('NOTICE', type + ': ' + (localize ? game.i18n.format(message, format) : String(message)));
}
function persistRecording() {
    localStorage.setItem(RECORDING_KEY, JSON.stringify(recording));
}
function wrapNotifications() {
    recordingHooks.notify = libWrapper.register('cat', 'foundry.applications.ui.Notifications.prototype.notify', recordNotification, 'LISTENER');
}
function watchRecording() {
    window.addEventListener('error', recordUncaught);
    window.addEventListener('unhandledrejection', recordUncaught);
    window.addEventListener('pagehide', persistRecording);
    recordingHooks = {use: Hooks.on('dnd5e.preUseActivity', recordUse)};
}
function startRecording() {
    logs.length = 0;
    recording = {start: Date.now(), entries: [], items: []};
    persistRecording();
    watchRecording();
    wrapNotifications();
}
function resumeRecording() {
    const saved = localStorage.getItem(RECORDING_KEY);
    if (!saved) return;
    recording = JSON.parse(saved);
    loading = true;
    Hooks.once('catReady', async () => {
        await Promise.resolve();
        await Promise.allSettled(constants.automations.pending);
        loading = false;
    });
    watchRecording();
    Hooks.once('libWrapper.Ready', wrapNotifications);
    record('RELOAD', 'Reloaded');
}
function stopRecording() {
    if (!recording || recording.end) return recording;
    window.removeEventListener('error', recordUncaught);
    window.removeEventListener('unhandledrejection', recordUncaught);
    window.removeEventListener('pagehide', persistRecording);
    Hooks.off('dnd5e.preUseActivity', recordingHooks.use);
    if (recordingHooks.notify) libWrapper.unregister('cat', recordingHooks.notify);
    localStorage.removeItem(RECORDING_KEY);
    recording.end = Date.now();
    return recording;
}
function getRecording() {
    return recording;
}
function logError(message, detail, logged = detail) {
    record('ERROR', message + '\n' + detail);
    log('ERROR', message + '\n', logged);
}
resumeRecording();
function addEntry(type = 'DEBUG', message, {force = false} = {}) {
    record(type, message);
    const entry = {type, message};
    logs.push(entry);
    if (force || debugSetting('displayDebugLogs')) log(type, message);
    if (logs.length > 100) logs.splice(Math.max(logs.findIndex(isVerbose), 0), 1);
    if (!isVerbose(entry)) Hooks.callAll('catLogEntry', entry);
}
function logMacroException(trigger, error) {
    const key = trigger.macroClass.identifier + '-' + trigger.macroClass.source + '-' + trigger.macroClass.rules;
    macroErrors[key] ??= [];
    macroErrors[key].push({
        message: error.message,
        stack: error.stack,
        trigger,
        time: Date.now(),
        source: trigger.macroClass.source,
        identifier: trigger.macroClass.identifier,
        rules: trigger.macroClass.rules
    });
    if (macroErrors[key].length > 10) macroErrors[key].shift();
    logError('Execution error in macro: ' + key + ' on ' + trigger.document.name, error.stack ?? error.message, error);
}
function addMacroWarning(source, identifier, message, {notify, format, user} = {}) {
    message = _loc(message, format);
    const key = source + '-' + identifier;
    macroWarnings[key] ??= [];
    macroWarnings[key].push({
        message,
        source: source,
        identifier,
        user,
        time: Date.now()
    });
    addEntry('WARNING', key + ':\n' + message + (user ? ' (' + user + ')' : ''));
    if (notify && !user) genericUtils.notify(message, {type: notify === true ? 'warn' : notify, localize: false});
    const gm = game.users.activeGM && queryUtils.gmUser();
    if (!user && gm && !gm.isSelf) queryUtils.query('macroWarning', gm, {source, identifier, message, user: game.user.name}).catch(() => {});
}
function addEmbeddedMacroError(trigger, error) {
    const key = trigger.document.uuid;
    embeddedMacroErrors[key] ??= [];
    embeddedMacroErrors[key].push({
        message: error.message,
        stack: error.stack,
        code: trigger.macro,
        trigger,
        time: Date.now(),
        identifier: trigger.macroClass.identifier,
        source: trigger.macroClass.source,
        rules: trigger.macroClass.rules
    });
    if (embeddedMacroErrors[key].length > 10) embeddedMacroErrors[key].shift();
    logError('Execution error in embedded macro: ' + trigger.document.name + ' (' + key + ')', error.stack ?? error.message, error);
}
function convertValidationError(error) {
    const v = error instanceof foundry.data.validation.DataModelValidationError;
    if (!v) return error;
    error.message = error.toString();
    return error;
}
function addRegistrationError(data, type, error) {
    error = convertValidationError(error);
    registrationErrors[type] ??= [];
    registrationErrors[type].push({
        message: error.message,
        stack: error.stack,
        data: JSON.stringify(data),
        time: Date.now()
    });
    logError('Validation error for ' + type + ' registry:', error.message);
}
function addAttributeError(document, attribute, error) {
    error = convertValidationError(error);
    const key = document?.uuid ?? 'unparented';
    attributeErrors[key] ??= [];
    attributeErrors[key].push({
        message: error.message,
        stack: error.stack,
        document: JSON.stringify(document ?? 'unparented'),
        attribute: JSON.stringify(attribute),
        time: Date.now()
    });
    if (attributeErrors[key].length > 10) attributeErrors[key].shift();
    logError('Validation error on attribute from document: ' + key, error.message);
}
function group(label = 'Group', {force = false} = {}) {
    if (force || debugSetting('displayDebugLogs')) log('GROUP', label);
}
function groupEnd({force = false} = {}) {
    if (force || debugSetting('displayDebugLogs')) console.groupEnd();
}
export default {
    logs,
    macroErrors,
    attributeErrors,
    macroWarnings,
    registrationErrors,
    embeddedMacroErrors,
    addEntry,
    refreshDebugSettings,
    debugSetting,
    isVerbose,
    logMacroException,
    addAttributeError,
    addEmbeddedMacroError,
    addRegistrationError,
    group,
    groupEnd,
    addMacroWarning,
    startRecording,
    stopRecording,
    getRecording,
    log,
    ...LEVELS
};
